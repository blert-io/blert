import { ChallengeMode, ChallengeType } from '@blert/common';
import Image from 'next/image';

import { challengeSlug } from '@/utils/challenge';
import { getItemImageUrl } from '@/utils/item';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { PlayerYearSummary } from '../data';
import { recordedChallengeName } from '../format';

import cardStyles from '../card.module.scss';
import styles from './cover.module.scss';

const SCYTHE_OF_VITUR = 22325;
const SANGUINE_DUST = 25746;
const OBLIGATOR = 34715;
const DIZANAS_QUIVER = 28951;
const INFERNAL_CAPE = 21295;
const EYE_OF_AYAK = 31113;

function ribbonItemId(type: ChallengeType, mode: ChallengeMode): number | null {
  switch (type) {
    case ChallengeType.TOB:
      if (mode === ChallengeMode.TOB_REGULAR) {
        return SCYTHE_OF_VITUR;
      }
      return mode === ChallengeMode.TOB_HARD ? SANGUINE_DUST : null;
    case ChallengeType.TFA:
      return OBLIGATOR;
    case ChallengeType.COLOSSEUM:
      return DIZANAS_QUIVER;
    case ChallengeType.INFERNO:
      return INFERNAL_CAPE;
    case ChallengeType.MOKHAIOTL:
      return EYE_OF_AYAK;
    default:
      return null;
  }
}

const RIBBON_CAPACITY = 6;
const NAMES_PER_RIBBON = 12;

const SUMMARY_FIELDS = [
  'username',
  'year',
  'recordedChallenges',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type CoverSummary = Pick<PlayerYearSummary, (typeof SUMMARY_FIELDS)[number]>;

export const COVER_DEFINITION: Omit<
  CardDefinition<CoverSummary>,
  'Component'
> = {
  name: 'Cover',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: RIBBON_CAPACITY + 1,
  durationTicks: RIBBON_CAPACITY + 5,
};

export function Cover({
  summary,
  tick,
  YearArtwork,
}: CardProps<CoverSummary> & {
  YearArtwork: React.ComponentType<React.SVGProps<SVGElement>>;
}) {
  const ribbons = summary.recordedChallenges
    .flatMap(({ type, mode }) => {
      const itemId = ribbonItemId(type, mode);
      return itemId === null ? [] : [{ type, mode, itemId }];
    })
    .slice(0, RIBBON_CAPACITY);

  return (
    <section className={`${cardStyles.card} ${styles.cover}`}>
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        {summary.username}&apos;s year in PvM
      </p>
      <YearArtwork
        className={`${cardStyles.yearArtwork} ${styles.year} ${entranceClass(tick, 2)}`}
        role="img"
        aria-label={String(summary.year)}
      />
      <p className={`${styles.title} ${entranceClass(tick, 3)}`}>Charted</p>
      <div className={styles.ribbons} aria-hidden="true">
        {ribbons.map(({ type, mode, itemId }, index) => (
          <div
            key={`${type}-${mode}`}
            className={`${styles.ribbon} ${tick <= index ? styles.notEntered : ''}`}
            data-challenge={challengeSlug(type, mode)}
          >
            <div className={styles.ribbonNames}>
              {Array.from({ length: NAMES_PER_RIBBON }, (_, position) => (
                <span key={position}>
                  {recordedChallengeName(type, mode)}
                  <span className={styles.item}>
                    <Image
                      src={getItemImageUrl(itemId)}
                      alt=""
                      fill
                      sizes="36px"
                    />
                  </span>
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
