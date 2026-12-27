import logger from '../log';
import {
  observeDispatch,
  observePoll,
  recordPollError,
  setOldestOutstandingEventAge,
} from '../metrics';
import { IntervalTask } from '../task';
import { Dispatcher } from './dispatch';
import { EffectStore, OutstandingWork, Subscription } from './store';

/** Repeatedly polls the effect store and dispatches events to subscriptions. */
export class Poller {
  private readonly store: EffectStore;
  private readonly dispatcher: Dispatcher;
  private readonly subscriptions: Subscription[];
  private readonly activeDispatches: Map<string, Promise<void>>;
  private readonly task: IntervalTask;

  /**
   * @param store Store to poll.
   * @param dispatcher Dispatcher for the polled events.
   * @param subscriptions Subscriptions whose work the poller queries.
   * @param intervalMs Delay between the end of one tick and the next.
   */
  public constructor(
    store: EffectStore,
    dispatcher: Dispatcher,
    subscriptions: Subscription[],
    intervalMs: number,
  ) {
    this.store = store;
    this.dispatcher = dispatcher;
    this.subscriptions = subscriptions;
    this.activeDispatches = new Map();
    this.task = new IntervalTask(() => this.tick(), {
      intervalMs,
      onError: (e) => this.onError(e, null),
    });
  }

  /** Starts polling. The first tick runs after one interval. */
  public start(): void {
    this.task.start();
  }

  /** Stops polling, waiting for an in-flight tick to complete. */
  public async stop(): Promise<void> {
    await this.task.stop();
    await Promise.all(this.activeDispatches.values());
    try {
      await this.store.completeEvents(this.subscriptions);
    } catch (e) {
      this.onError(e, null);
    }
  }

  private async tick(): Promise<void> {
    const start = Date.now();

    const idleSubscriptions = this.subscriptions.filter(
      ({ handler }) => !this.activeDispatches.has(handler),
    );
    const outstandingWork = await this.store.pollReadyEvents(idleSubscriptions);

    const workByHandler = new Map<string, OutstandingWork[]>();
    for (const { event, handlers } of outstandingWork) {
      for (const handler of handlers) {
        workByHandler
          .getOrInsertComputed(handler, () => [])
          .push({ event, handlers: [handler] });
      }
    }
    for (const [handler, work] of workByHandler.entries()) {
      this.activeDispatches.set(handler, this.dispatch(handler, work));
    }

    await this.store.completeEvents(this.subscriptions);

    const oldest = await this.store.oldestOutstanding(this.subscriptions);
    setOldestOutstandingEventAge(
      oldest === null ? 0 : Date.now() - oldest.getTime(),
    );
    observePoll(Date.now() - start);
  }

  private async dispatch(
    handler: string,
    work: OutstandingWork[],
  ): Promise<void> {
    const start = Date.now();
    try {
      await this.dispatcher.dispatchBatch(work);
    } catch (e) {
      this.onError(e, handler);
    }
    this.activeDispatches.delete(handler);
    observeDispatch(handler, Date.now() - start);
  }

  private onError(error: unknown, handler: string | null): void {
    logger.error('poll_error', {
      handler,
      error: error instanceof Error ? error.message : String(error),
    });
    recordPollError();
  }
}
