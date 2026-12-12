/** Attack cycle derivation over BCF documents. */

import {
  BCFAction,
  BCFAttackAction,
  BCFPlayerState,
  BCFResolver,
  BCFTick,
  BlertChartFormat,
} from '@blert/bcf';
import { attackDefinitionsById } from '@blert/common';

import { bcfToPlayerAttack } from '@/components/attack-timeline';

import { SpecEnergy, SpecOverdraft, SpecSettings } from './spec-energy';

/** Returns the cooldown of the attack identified by `attackType`. */
export function attackCooldown(attackType: string): number {
  return (
    attackDefinitionsById.get(bcfToPlayerAttack(attackType))?.cooldown ?? 1
  );
}

/** An attack placed before its actor is off cooldown. */
export type CooldownConflict = {
  actorId: string;
  tick: number;
  offCooldownTick: number;
};

export type ChartWarnings = {
  cooldownConflicts: CooldownConflict[];
  specOverdrafts: SpecOverdraft[];
};

function isAttack(action: BCFAction): action is BCFAttackAction {
  return action.type === 'attack';
}

/** Tracks a player's cooldown in response to attacks. */
class PlayerCooldown {
  private tick = 0;
  private offCooldownTick = 0;

  public constructor(private readonly actorId: string) {}

  public get offCooldown(): boolean {
    return this.tick >= this.offCooldownTick;
  }

  public advance(tick: number, actions: BCFAction[]): CooldownConflict | null {
    this.tick = tick;

    const attack = actions.find(isAttack);
    if (attack === undefined) {
      return null;
    }

    const conflict = this.offCooldown
      ? null
      : { actorId: this.actorId, tick, offCooldownTick: this.offCooldownTick };
    this.offCooldownTick = Math.max(
      this.offCooldownTick,
      tick + attackCooldown(attack.attackType),
    );
    return conflict;
  }
}

function addCellState(
  ticks: Map<number, BCFTick>,
  tick: number,
  actorId: string,
  state: BCFPlayerState,
): void {
  let entry = ticks.get(tick);
  if (entry === undefined) {
    entry = { tick, cells: [] };
    ticks.set(tick, entry);
  }

  const cell = entry.cells.find((c) => c.actorId === actorId);
  if (cell === undefined) {
    entry.cells.push({ actorId, state });
  } else {
    cell.state = { ...cell.state, ...state };
  }
}

/** Adds `offCooldown` and `specEnergy` state to every player in `bcf`. */
export function deriveState(
  bcf: BlertChartFormat,
  specSettings: SpecSettings,
): ChartWarnings {
  const players = bcf.timeline.actors
    .filter((actor) => actor.type === 'player')
    .map((actor) => ({
      actorId: actor.id,
      cooldown: new PlayerCooldown(actor.id),
      specEnergy: new SpecEnergy(actor.id, specSettings),
    }));

  const ticks = new Map(bcf.timeline.ticks.map((entry) => [entry.tick, entry]));
  const warnings: ChartWarnings = { cooldownConflicts: [], specOverdrafts: [] };

  for (
    let tick = 0 - specSettings.startOffset;
    tick < bcf.config.totalTicks;
    tick++
  ) {
    const cells = ticks.get(tick)?.cells ?? [];
    for (const player of players) {
      const actions =
        cells.find((cell) => cell.actorId === player.actorId)?.actions ?? [];
      const previousEnergy = player.specEnergy.energy;

      const specWarning = player.specEnergy.advance(tick, actions);
      if (specWarning !== null) {
        warnings.specOverdrafts.push(specWarning);
      }
      if (tick < 0) {
        continue;
      }

      const cooldownWarning = player.cooldown.advance(tick, actions);
      if (cooldownWarning !== null) {
        warnings.cooldownConflicts.push(cooldownWarning);
      }

      const state: BCFPlayerState = {};
      if (player.cooldown.offCooldown) {
        state.offCooldown = true;
      }
      if (tick === 0 || player.specEnergy.energy !== previousEnergy) {
        state.specEnergy = player.specEnergy.energy;
      }
      if (state.offCooldown !== undefined || state.specEnergy !== undefined) {
        addCellState(ticks, tick, player.actorId, state);
      }
    }
  }

  bcf.timeline.ticks = ticks
    .values()
    .toArray()
    .sort((a, b) => a.tick - b.tick);
  return warnings;
}

/**
 * Returns the nearest tick after `tick` (or before it, going `backward`) at
 * which player `actorId` is off cooldown.
 * State must be present in the chart. See {@link deriveState}.
 */
export function findOffCooldownTick(
  resolver: BCFResolver,
  actorId: string,
  tick: number,
  direction: 'forward' | 'backward',
): number | null {
  const step = direction === 'forward' ? 1 : -1;
  for (let t = tick + step; ; t += step) {
    const state = resolver.getPlayerState(actorId, t);
    if (state === undefined) {
      return null;
    }
    if (state.offCooldown === true) {
      return t;
    }
  }
}

/**
 * Returns the ticks between `startTick` and `endTick`, inclusive, in either
 * direction, where `action` would be filled. When `respectCooldown` is set,
 * attacks are spaced by their cooldowns; everything else fills every tick.
 */
export function actionFillTicks(
  action: BCFAction,
  startTick: number,
  endTick: number,
  respectCooldown: boolean,
): number[] {
  const interval =
    respectCooldown && action.type === 'attack'
      ? attackCooldown(action.attackType)
      : 1;
  const step = endTick >= startTick ? interval : -interval;
  const length = Math.abs(endTick - startTick);

  const ticks: number[] = [];
  for (let t = startTick; Math.abs(t - startTick) <= length; t += step) {
    ticks.push(t);
  }
  return ticks;
}
