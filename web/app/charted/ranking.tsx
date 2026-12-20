import type { ChallengeType, ChallengeMode } from '@blert/common';
import { challengeSlug } from '@/utils/challenge';

import { entranceClass } from './card';

import styles from './ranking.module.scss';

export type RankedEntry = {
  name: string;
  count: number;
  challengeType: ChallengeType;
  challengeMode: ChallengeMode;
  details?: string;
};

/** Lists `entries` in order with bars sized relative to largest count. */
export function Ranking({
  entries,
  tick,
  entranceTick,
}: {
  entries: RankedEntry[];
  tick: number;
  entranceTick: number;
}) {
  const largestCount = Math.max(...entries.map((entry) => entry.count));
  const detailed = entries.some((entry) => entry.details !== undefined);
  const entered = tick >= entranceTick;

  return (
    <ol className={`${styles.ranking} ${detailed ? styles.detailed : ''}`}>
      {entries.map(
        ({ name, count, challengeType, challengeMode, details }, rank) => (
          <li
            key={rank}
            className={`${styles.entry} ${entranceClass(tick, entranceTick)}`}
            data-challenge={challengeSlug(challengeType, challengeMode)}
            style={
              {
                '--rank': rank,
                '--share-of-top': count / largestCount,
              } as React.CSSProperties
            }
          >
            <span>{name}</span>
            <strong>{count.toLocaleString()}</strong>
            <span
              className={`${styles.bar} ${entered ? '' : styles.collapsed}`}
            />
            {details !== undefined && (
              <span className={styles.details}>{details}</span>
            )}
          </li>
        ),
      )}
    </ol>
  );
}
