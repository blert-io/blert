import {
  challengeForStage,
  ChallengeMode,
  Stage,
  stageName,
} from '@blert/common';

import { canonicalNpcForStage } from '@/utils/challenge';
import { npcImageUrl } from '@/utils/url';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { Count } from '../count';
import { PlayerYearSummary } from '../data';
import { RankedEntry, Ranking } from '../ranking';

import cardStyles from '../card.module.scss';
import styles from './deaths.module.scss';

const SUMMARY_FIELDS = [
  'totalDeaths',
  'deathsByStage',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type DeathsSummary = Pick<PlayerYearSummary, (typeof SUMMARY_FIELDS)[number]>;

function stageLabel(stage: Stage): string {
  const name = stageName(stage);
  if (stage >= Stage.COLOSSEUM_WAVE_1 && stage <= Stage.COLOSSEUM_WAVE_11) {
    return `Colosseum ${name}`;
  }
  if (stage >= Stage.INFERNO_WAVE_1 && stage <= Stage.INFERNO_WAVE_68) {
    return `Inferno ${name}`;
  }
  return name;
}

const MINIMUM_DEATHS = 20;
const RANKED_STAGE_LIMIT = 6;

const COUNT_START_TICK = 2;
const RANKING_ENTRANCE_TICK = 5;

function Deaths({ summary, tick }: CardProps<DeathsSummary>) {
  const entries = summary.deathsByStage
    .flatMap(({ stage, count }): RankedEntry[] => {
      const challengeType = challengeForStage(stage);
      if (challengeType === null) {
        return [];
      }
      const npcId = canonicalNpcForStage(stage);
      return [
        {
          name: stageLabel(stage),
          count,
          challengeType,
          challengeMode: ChallengeMode.NO_MODE,
          imageUrl: npcId === null ? undefined : npcImageUrl(npcId),
        },
      ];
    })
    .slice(0, RANKED_STAGE_LIMIT);

  return (
    <section className={`${cardStyles.card} ${styles.deaths}`}>
      <i
        className={`fas fa-skull ${cardStyles.backgroundIcon}`}
        aria-hidden="true"
      />
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        You died
      </p>
      <Count
        className={`${cardStyles.bigCount} ${styles.total} ${entranceClass(tick, COUNT_START_TICK)}`}
        total={summary.totalDeaths}
        tick={tick}
        startTick={COUNT_START_TICK}
      />
      <p
        className={`${cardStyles.countUnit} ${entranceClass(tick, COUNT_START_TICK)}`}
      >
        times this year
      </p>
      <Ranking
        entries={entries}
        tick={tick}
        entranceTick={RANKING_ENTRANCE_TICK}
      />
      <p className={`${cardStyles.chatMessage} ${entranceClass(tick, 8)}`}>
        Oh dear, you are dead!
      </p>
    </section>
  );
}

export const DEATHS_DEFINITION = {
  name: 'Deaths',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 9,
  durationTicks: 15,
  eligible: (summary) => {
    let topDeaths = 0;
    for (const { stage, count } of summary.deathsByStage) {
      if (challengeForStage(stage) !== null) {
        topDeaths = Math.max(topDeaths, count);
      }
    }
    return summary.totalDeaths >= MINIMUM_DEATHS && topDeaths >= 3;
  },
  glow: { color: 'var(--blert-red)' },
  Component: Deaths,
} satisfies CardDefinition<DeathsSummary>;
