import { ChallengeType, maxPartySize } from '@blert/common';
import Image from 'next/image';

import { challengeSlug, scaleNameAndColor } from '@/utils/challenge';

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

const DOMINANT_SHARE = 0.7;

const CLOSE_RUNNER_UP_RATIO = 0.75;
const LEADING_PAIR_SHARE = 0.7;

const VARIED_CHALLENGE_COUNT = 4;
const MAJORITY_TOP_SHARE = 0.5;

const STICKER_TICK = 5;

function shareLine(
  challenges: RankedChallenge[],
  top: RankedChallenge,
  year: number,
  tick: number,
): React.ReactNode {
  if (year === 2026 && top.type === ChallengeType.TFA) {
    if (top.share > DOMINANT_SHARE && top.stats.count >= 100) {
      return 'One raid every four years, and you made it count.';
    }
    if (top.share > MAJORITY_TOP_SHARE && top.stats.count >= 25) {
      return 'Everything else is old news now.';
    }
  }

  const runnerUp = challenges.at(1);
  if (runnerUp === undefined && top.stats.count >= 200) {
    return 'Jagex writes game updates, but not for you.';
  }

  if (top.share >= DOMINANT_SHARE && top.stats.count >= 100) {
    return 'Other content exists, as you are aware.';
  }

  if (
    challenges.every((c) => c.countByScale.every(({ scale }) => scale === 1))
  ) {
    return "Unfortunately, you can't blame anyone else.";
  }

  if (runnerUp === undefined) {
    return null;
  }

  if (
    runnerUp.share / top.share >= CLOSE_RUNNER_UP_RATIO &&
    top.share + runnerUp.share >= LEADING_PAIR_SHARE
  ) {
    const runnerUpName = recordedChallengeName(runnerUp.type, runnerUp.mode);
    return `${runnerUpName} was right behind it. Commitment issues?`;
  }

  if (
    challenges.filter(({ stats }) => stats.count >= 50).length >=
      VARIED_CHALLENGE_COUNT &&
    top.share <= MAJORITY_TOP_SHARE
  ) {
    return (
      <span className={styles.stickerLine}>
        Thanks for being an unofficial Blert QA tester. Here&apos;s a sticker:
        <Image
          className={`${styles.sticker} ${tick < STICKER_TICK ? styles.notStuck : ''}`}
          src="/images/seasonal/christmas-rat-right.png"
          alt="Rat in a Santa hat"
          width={100}
          height={100}
        />
      </span>
    );
  }

  return `was ${Math.round(top.share * 100)}% of everything you recorded.`;
}

const RANKING_ENTRANCE_TICK = 4;

const DETAILED_RANKING_LIMIT = 3;

const RAID_SCALES_ENTRANCE_TICK = 7;

type ScaleCount = RankedChallenge['countByScale'][number];

function raidsByScale(challenges: RankedChallenge[]): ScaleCount[] {
  const counts = new Map<number, number>();
  for (const { type, countByScale } of challenges) {
    if (maxPartySize(type) === 1) {
      continue;
    }
    for (const { scale, count } of countByScale) {
      counts.set(scale, (counts.get(scale) ?? 0) + count);
    }
  }
  return Array.from(counts, ([scale, count]) => ({ scale, count })).sort(
    (a, b) => a.scale - b.scale,
  );
}

function RaidScales({
  challenges,
  tick,
}: {
  challenges: RankedChallenge[];
  tick: number;
}) {
  const scales = raidsByScale(challenges);
  if (scales.length === 0) {
    return null;
  }

  const favorite = scales.reduce((mostPlayed, scale) =>
    scale.count > mostPlayed.count ? scale : mostPlayed,
  );
  const [favoriteName] = scaleNameAndColor(favorite.scale);
  const raidCount = scales.reduce((total, { count }) => total + count, 0);
  const favoritePercent = Math.floor((favorite.count * 100) / raidCount);

  return (
    <div
      className={`${styles.raidScales} ${entranceClass(tick, RAID_SCALES_ENTRANCE_TICK)}`}
    >
      <p className={cardStyles.leadIn}>
        Favorite scale: {favoriteName} ({favoritePercent}%)
      </p>
      <div className={styles.scaleBar}>
        {scales.map(({ scale, count }) => (
          <span
            key={scale}
            className={styles.scale}
            data-scale={scale}
            style={{ flexGrow: count }}
          />
        ))}
      </div>
      <div className={styles.scaleLegend}>
        {scales.map(({ scale }) => (
          <span key={scale} data-scale={scale}>
            <i />
            {scaleNameAndColor(scale)[0]}
          </span>
        ))}
      </div>
    </div>
  );
}

function Challenges({ summary, tick }: CardProps<ChallengesSummary>) {
  const total = summary.challengeTotals.count;
  const challenges: RankedChallenge[] = summary.recordedChallenges.map(
    (challenge) => ({ ...challenge, share: challenge.stats.count / total }),
  );
  const top = challenges.at(0);
  if (top === undefined) {
    return null;
  }

  const line = shareLine(challenges, top, summary.year, tick);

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
      {line !== null && (
        <p className={`${styles.shareLine} ${entranceClass(tick, 3)}`}>
          {line}
        </p>
      )}
      <Ranking
        entries={entries}
        tick={tick}
        entranceTick={RANKING_ENTRANCE_TICK}
      />
      <RaidScales challenges={challenges} tick={tick} />
    </section>
  );
}

export const CHALLENGES_DEFINITION: CardDefinition<ChallengesSummary> = {
  name: 'Challenges',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 8,
  durationTicks: 14,
  Component: Challenges,
};
