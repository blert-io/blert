import {
  ChallengeMode,
  ChallengeType,
  Stage,
  stageName,
  TobStage,
} from '@blert/common';
import { Comic_Neue } from 'next/font/google';
import Image from 'next/image';

import {
  canonicalNpcForStage,
  challengeSlug,
  scaleNameAndColor,
} from '@/utils/challenge';
import { ticksToFormattedSeconds } from '@/utils/tick';
import { npcImageUrl } from '@/utils/url';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { Count } from '../count';
import { PlayerYearSummary } from '../data';

import cardStyles from '../card.module.scss';
import styles from './tob-speedruns.module.scss';

const comicNeue = Comic_Neue({ subsets: ['latin'], weight: '700' });

const SUMMARY_FIELDS = [
  'tobSpeedruns',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type TobSpeedrunsSummary = Pick<
  PlayerYearSummary,
  (typeof SUMMARY_FIELDS)[number]
>;

type TobSpeedruns = NonNullable<TobSpeedrunsSummary['tobSpeedruns']>;

const ROOMS = [
  Stage.TOB_MAIDEN,
  Stage.TOB_BLOAT,
  Stage.TOB_NYLOCAS,
  Stage.TOB_SOTETSEG,
  Stage.TOB_XARPUS,
  Stage.TOB_VERZIK,
] as TobStage[];

function raidCount({ completions, failuresByStage }: TobSpeedruns): number {
  return Object.values(failuresByStage).reduce(
    (sum, { wipes, resets }) => sum + wipes + resets,
    completions,
  );
}

type RoomOutcomes = {
  stage: TobStage;
  name: string;
  attempts: number;
  wipes: number;
  resets: number;
  clears: number;
};

function countOutcomes(speedruns: TobSpeedruns): RoomOutcomes[] {
  let attempts = raidCount(speedruns);
  return ROOMS.map((stage) => {
    const { wipes, resets } = speedruns.failuresByStage[stage];
    const clears = attempts - wipes - resets;
    const room = {
      stage,
      name: stageName(stage),
      attempts,
      wipes,
      resets,
      clears,
    };
    attempts = clears;
    return room;
  });
}

const ROOMS_ENTRANCE_TICK = 3;
const ROOM_STAGGER_SECONDS = 0.3;

function Funnel({
  speedruns,
  tick,
}: {
  speedruns: TobSpeedruns;
  tick: number;
}) {
  const total = raidCount(speedruns);

  return (
    <ol className={styles.funnel}>
      {countOutcomes(speedruns).map(
        ({ stage, name, attempts, wipes, resets, clears }, index) => {
          const top = 50 * (attempts / total);
          const bottom = 50 * (clears / total);
          return (
            <li
              key={stage}
              className={entranceClass(tick, ROOMS_ENTRANCE_TICK)}
              style={{ transitionDelay: `${index * ROOM_STAGGER_SECONDS}s` }}
            >
              <span className={styles.boss}>
                <Image
                  src={npcImageUrl(canonicalNpcForStage(stage)!)}
                  alt=""
                  fill
                  sizes="80px"
                />
              </span>
              <span className={styles.room}>
                <strong>{name}</strong>
                {attempts.toLocaleString()}
              </span>
              <span
                className={styles.section}
                style={{
                  clipPath: `polygon(${50 - top}% 0, ${50 + top}% 0, ${50 + bottom}% 100%, ${50 - bottom}% 100%)`,
                }}
              />
              <span className={styles.failures}>
                <span>
                  <i
                    className={`fas fa-skull ${styles.wipeIcon}`}
                    aria-hidden="true"
                  />
                  {wipes.toLocaleString()} wipe{wipes === 1 ? '' : 's'}
                </span>
                <span>
                  <i className="fas fa-rotate-left" aria-hidden="true" />
                  {resets.toLocaleString()} reset{resets === 1 ? '' : 's'}
                </span>
              </span>
            </li>
          );
        },
      )}
    </ol>
  );
}

const MINIMUM_SPEEDRUNS = 100;

const FINISHED_START_TICK = 6;
const STICKER_TICK = 9;

function TobSpeedrunsCard({ summary, tick }: CardProps<TobSpeedrunsSummary>) {
  if (summary.tobSpeedruns === null) {
    return null;
  }
  const { mode, scale, completions, bestTicks } = summary.tobSpeedruns;

  return (
    <section
      className={`${cardStyles.card} ${styles.tobSpeedruns}`}
      data-challenge={challengeSlug(ChallengeType.TOB, mode)}
    >
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        Your reset scale was{' '}
        {mode === ChallengeMode.TOB_REGULAR ? 'ToB' : 'HMT'}{' '}
        {scaleNameAndColor(scale)[0]}
      </p>
      <p className={`${cardStyles.countUnit} ${entranceClass(tick, 2)}`}>
        {raidCount(summary.tobSpeedruns).toLocaleString()} attempts
      </p>
      <Funnel speedruns={summary.tobSpeedruns} tick={tick} />
      <div className={styles.finished}>
        <p className={entranceClass(tick, FINISHED_START_TICK)}>
          <strong>
            <Count
              total={completions}
              tick={tick}
              startTick={FINISHED_START_TICK}
            />
          </strong>
          completions
          {bestTicks !== null && (
            <span className={styles.best}>
              best {ticksToFormattedSeconds(bestTicks)}
            </span>
          )}
        </p>
        <div
          className={`${styles.sticker} ${tick < STICKER_TICK ? styles.notStuck : ''}`}
        >
          <i className="fas fa-star" aria-hidden="true" />
          <span className={comicNeue.className}>
            good
            <br />
            job!
          </span>
        </div>
      </div>
    </section>
  );
}

export const TOB_SPEEDRUNS_DEFINITION = {
  name: 'ToB speedruns',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 10,
  durationTicks: 17,
  eligible: ({ tobSpeedruns }) =>
    tobSpeedruns !== null && raidCount(tobSpeedruns) >= MINIMUM_SPEEDRUNS,
  glow: { challenge: ChallengeType.TOB },
  Component: TobSpeedrunsCard,
} satisfies CardDefinition<TobSpeedrunsSummary>;
