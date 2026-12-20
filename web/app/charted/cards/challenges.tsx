import { ChallengeType, maxPartySize } from '@blert/common';

import { challengeSlug } from '@/utils/challenge';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { PlayerYearSummary } from '../data';
import { recordedChallengeName, ticksAsTime } from '../format';
import { RankedEntry, Ranking } from '../ranking';

import cardStyles from '../card.module.scss';
import styles from './challenges.module.scss';

const SUMMARY_FIELDS = [
  'year',
  'recordedChallenges',
  'challengeTotals',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type ChallengesSummary = Pick<
  PlayerYearSummary,
  (typeof SUMMARY_FIELDS)[number]
>;

type RankedChallenge = ChallengesSummary['recordedChallenges'][number] & {
  share: number;
};

const DOMINANT_SHARE = 0.8;

const CLOSE_RUNNER_UP_RATIO = 0.75;
const LEADING_PAIR_SHARE = 0.7;

const VARIED_CHALLENGE_COUNT = 5;
const MAJORITY_TOP_SHARE = 0.5;

function shareLine(
  challenges: RankedChallenge[],
  top: RankedChallenge,
  year: number,
): string {
  if (year === 2026 && top.type === ChallengeType.TFA) {
    if (top.share > DOMINANT_SHARE && top.stats.count >= 100) {
      return 'One raid every four years, and you made it count.';
    }
    if (top.share > MAJORITY_TOP_SHARE) {
      return 'Everything else is old news now.';
    }
  }

  const runnerUp = challenges.at(1);
  if (runnerUp === undefined) {
    if (top.stats.count >= 250) {
      return 'Jagex writes game updates, but not for you.';
    }
    return 'One challenge. Zero distractions.';
  }

  if (top.share >= DOMINANT_SHARE && top.stats.count >= 100) {
    return 'Other content exists, as you are aware.';
  }

  // TODO(frolv): Also check if they only soloed raids
  if (challenges.every((c) => maxPartySize(c.type) === 1)) {
    return "Unfortunately, you can't blame anyone else.";
  }

  if (
    runnerUp.share / top.share >= CLOSE_RUNNER_UP_RATIO &&
    top.share + runnerUp.share >= LEADING_PAIR_SHARE
  ) {
    const runnerUpName = recordedChallengeName(runnerUp.type, runnerUp.mode);
    return `${runnerUpName} was right behind it. Pick a side.`;
  }

  if (
    challenges.length >= VARIED_CHALLENGE_COUNT &&
    top.share < MAJORITY_TOP_SHARE
  ) {
    return "You'll run anything that can kill you.";
  }

  return `${Math.round(top.share * 100)}% of everything you recorded.`;
}

const RANKING_ENTRANCE_TICK = 4;

const DETAILED_RANKING_LIMIT = 3;

function Challenges({ summary, tick }: CardProps<ChallengesSummary>) {
  const total = summary.challengeTotals.count;
  const challenges: RankedChallenge[] = summary.recordedChallenges.map(
    (challenge) => ({ ...challenge, share: challenge.stats.count / total }),
  );
  const top = challenges.at(0);
  if (top === undefined) {
    return null;
  }

  const detailed = challenges.length <= DETAILED_RANKING_LIMIT;
  const entries = challenges.map(({ type, mode, stats }): RankedEntry => {
    const entry = {
      name: recordedChallengeName(type, mode),
      count: stats.count,
      challengeType: type,
      challengeMode: mode,
    };
    if (!detailed) {
      return entry;
    }

    const time = ticksAsTime(stats.totalChallengeTicks);
    const completionPercent = Math.round(
      (stats.outcomes.completions / stats.count) * 100,
    );
    return {
      ...entry,
      details: `${completionPercent}% completed · ${time.amount.toLocaleString()} ${time.unit} played`,
    };
  });

  return (
    <section className={cardStyles.card}>
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        Your most played
      </p>
      <p
        className={`${styles.topChallenge} ${entranceClass(tick, 2)}`}
        data-challenge={challengeSlug(top.type, top.mode)}
      >
        {recordedChallengeName(top.type, top.mode)}
      </p>
      <p className={`${styles.shareLine} ${entranceClass(tick, 3)}`}>
        {shareLine(challenges, top, summary.year)}
      </p>
      <Ranking
        entries={entries}
        tick={tick}
        entranceTick={RANKING_ENTRANCE_TICK}
      />
    </section>
  );
}

export const CHALLENGES_DEFINITION: CardDefinition<ChallengesSummary> = {
  name: 'Challenges',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 7,
  durationTicks: 13,
  Component: Challenges,
};
