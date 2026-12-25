import {
  encodeTfaRoute,
  Stage,
  stageName,
  TFA_ROWS,
  TfaStage,
} from '@blert/common';
import Image from 'next/image';

import { canonicalNpcForStage } from '@/utils/challenge';
import { oxford } from '@/utils/copy';
import { npcImageUrl } from '@/utils/url';

import { CardDefinition, CardProps, entranceClass } from '../card';

import { Player2026Summary } from './data';

import cardStyles from '../card.module.scss';
import styles from './archive-route.module.scss';

const SUMMARY_FIELDS = [
  'archive',
] as const satisfies readonly (keyof Player2026Summary)[];

type ArchiveRouteSummary = Pick<
  Player2026Summary,
  (typeof SUMMARY_FIELDS)[number]
>;

type Bosses = NonNullable<ArchiveRouteSummary['archive']>['bosses'];

const CHOICE_ROWS = TFA_ROWS.filter((row) => row.length === 2) as [
  TfaStage,
  TfaStage,
][];

type BossChoice = {
  left: TfaStage;
  right: TfaStage;
  /** `null` if both bosses were fought equally often. */
  favorite: TfaStage | null;
  favoritePercent: number;
};

function choiceResults(bosses: Bosses): BossChoice[] {
  return CHOICE_ROWS.map(([left, right]) => {
    const leftAttempts = bosses[left]?.attempts ?? 0;
    const rightAttempts = bosses[right]?.attempts ?? 0;
    const favoriteAttempts = Math.max(leftAttempts, rightAttempts);

    let favorite: TfaStage | null = null;
    if (leftAttempts > rightAttempts) {
      favorite = left;
    } else if (rightAttempts > leftAttempts) {
      favorite = right;
    }

    return {
      left,
      right,
      favorite,
      favoritePercent: Math.floor(
        (favoriteAttempts * 100) / (leftAttempts + rightAttempts),
      ),
    };
  });
}

const MINIMUM_ATTEMPTS_FOR_WIPE_PERCENT = 10;

function BossImage({ stage }: { stage: Stage }) {
  return (
    <span className={styles.bossImage}>
      <Image
        src={npcImageUrl(canonicalNpcForStage(stage)!)}
        alt=""
        fill
        sizes="48px"
      />
    </span>
  );
}

function bossNameMidSentence(stage: TfaStage): string {
  return stageName(stage).replace(/^The /, 'the ');
}

function pronounForBoss(stage: TfaStage) {
  switch (stage) {
    case Stage.TFA_GUARDIAN:
      return 'it';
    case Stage.TFA_EZEKIEL:
    case Stage.TFA_BORK:
    case Stage.TFA_DREADNOTH:
    case Stage.TFA_XARTH:
    case Stage.TFA_OCELLUS:
      return 'him';
    case Stage.TFA_MOIA:
      return 'her';
    case Stage.TFA_DAGONHAI:
      return 'them';
  }

  const _exhaustive: never = stage;
  return 'it';
}

function wipePercent(boss: Bosses[TfaStage]): number | null {
  if (boss === null || boss.attempts < MINIMUM_ATTEMPTS_FOR_WIPE_PERCENT) {
    return null;
  }
  return Math.floor((boss.wipes * 100) / boss.attempts);
}

function BossLabel({ stage, boss }: { stage: Stage; boss: Bosses[TfaStage] }) {
  const percent = wipePercent(boss);

  return (
    <div className={styles.bossLabel}>
      <span className={styles.name}>{stageName(stage)}</span>
      {percent !== null && (
        <span className={styles.wipes}>{percent}% wiped</span>
      )}
    </div>
  );
}

function Door({
  side,
  choice,
  bosses,
}: {
  side: 'left' | 'right';
  choice: BossChoice;
  bosses: Bosses;
}) {
  const stage = choice[side];
  const favorite = stage === choice.favorite;
  const percent = `${favorite ? choice.favoritePercent : 100 - choice.favoritePercent}%`;

  return (
    <div
      className={`${styles.door} ${styles[side]} ${favorite ? styles.favorite : ''}`}
    >
      <BossImage stage={stage} />
      <strong
        className={styles.percent}
        style={{ '--characters': percent.length } as React.CSSProperties}
      >
        {percent}
      </strong>
      <BossLabel stage={stage} boss={bosses[stage]} />
    </div>
  );
}

const NO_PREFERENCE_PERCENT = 60;
const STRONG_PREFERENCE_PERCENT = 75;
const OVERWHELMING_PREFERENCE_PERCENT = 90;
const HIGH_WIPE_PERCENT = 33;

function routeHeadline(choices: BossChoice[], bosses: Bosses): React.ReactNode {
  const allLopsided = choices.every(
    ({ favoritePercent }) => favoritePercent >= STRONG_PREFERENCE_PERCENT,
  );

  if (allLopsided) {
    switch (encodeTfaRoute(choices.map(({ favorite }) => favorite!))) {
      case 0b000:
        return (
          <>
            You were a <strong>left side enjoyer</strong>
          </>
        );
      case 0b101:
        return (
          <>
            You were a certified <strong>meta slave</strong>
          </>
        );
      case 0b111:
        return (
          <>
            You were a <strong>right side enjoyer</strong>
          </>
        );
      default:
        return (
          <>
            You had a type.
            <br />
            <strong>Three of them</strong>, actually.
          </>
        );
    }
  }

  const avoidedBosses = choices
    .filter(
      ({ favoritePercent }) =>
        favoritePercent >= OVERWHELMING_PREFERENCE_PERCENT,
    )
    .map(({ left, right, favorite }) => (favorite === left ? right : left));
  // Few people choose Dagon'hai, so it isn't notable.
  if (avoidedBosses.some((boss) => boss !== Stage.TFA_DAGONHAI)) {
    return (
      <>
        In your world, {oxford(avoidedBosses.map(bossNameMidSentence))}{' '}
        {avoidedBosses.length > 1 ? 'are' : 'is'} <strong>non-canon</strong>
      </>
    );
  }

  if (
    choices.every(
      ({ favoritePercent }) => favoritePercent <= NO_PREFERENCE_PERCENT,
    )
  ) {
    return "You're indecisive. You can't decide.";
  }

  if (choices[2].favorite === Stage.TFA_XARTH) {
    const dagonhaiPercent = 100 - choices[2].favoritePercent;
    if (dagonhaiPercent >= 10 && dagonhaiPercent <= 30) {
      return (
        <>
          You&apos;re <strong>Dagon&apos;hai-curious</strong>
        </>
      );
    }
  }

  const [deadliestFavorite] = choices
    .filter(
      ({ favorite, favoritePercent }) =>
        favoritePercent >= STRONG_PREFERENCE_PERCENT &&
        bosses[favorite!]!.attempts > 25,
    )
    .map(({ favorite }) => ({
      stage: favorite!,
      percent: wipePercent(bosses[favorite!])!,
    }))
    .filter(({ percent }) => percent >= HIGH_WIPE_PERCENT)
    .sort((a, b) => b.percent - a.percent);
  if (deadliestFavorite !== undefined) {
    return (
      <>
        You liked picking{' '}
        <strong>{bossNameMidSentence(deadliestFavorite.stage)}</strong>.
        <br />
        Sometimes, you even defeated {pronounForBoss(deadliestFavorite.stage)}.
      </>
    );
  }

  return (
    <>
      Your path to <strong>Ocellus</strong>
    </>
  );
}

const CHOICE_ROW_STYLES = [
  styles.firstChoice,
  styles.secondChoice,
  styles.thirdChoice,
];

const HUB_ENTRANCE_TICK = 2;
const GUARDIAN_ENTRANCE_TICK = 3;
const CHOICES_ENTRANCE_TICK = 4;
const OCELLUS_ENTRANCE_TICK = 7;

function ArchiveRoute({ summary, tick }: CardProps<ArchiveRouteSummary>) {
  const { archive } = summary;
  if (archive === null) {
    return null;
  }

  const { bosses } = archive;
  const choices = choiceResults(bosses);

  return (
    <section className={`${cardStyles.card} ${styles.archiveRoute}`}>
      <p className={`${styles.headline} ${entranceClass(tick, 1)}`}>
        {routeHeadline(choices, bosses)}
      </p>
      <div
        className={`${styles.hub} ${entranceClass(tick, HUB_ENTRANCE_TICK)}`}
      >
        <Image
          className={styles.room}
          src="/images/tfa/hub.webp"
          alt=""
          fill
          sizes="500px"
        />
        <div
          className={`${styles.guardian} ${entranceClass(tick, GUARDIAN_ENTRANCE_TICK)}`}
        >
          <BossImage stage={Stage.TFA_GUARDIAN} />
          <BossLabel
            stage={Stage.TFA_GUARDIAN}
            boss={bosses[Stage.TFA_GUARDIAN]}
          />
        </div>
        {choices.map((choice, row) => (
          <div
            key={row}
            className={`${styles.choice} ${CHOICE_ROW_STYLES[row]} ${entranceClass(tick, CHOICES_ENTRANCE_TICK + row)}`}
          >
            <Door side="left" choice={choice} bosses={bosses} />
            <Door side="right" choice={choice} bosses={bosses} />
          </div>
        ))}
        <div
          className={`${styles.ocellus} ${entranceClass(tick, OCELLUS_ENTRANCE_TICK)}`}
        >
          <BossLabel
            stage={Stage.TFA_OCELLUS}
            boss={bosses[Stage.TFA_OCELLUS]}
          />
          <BossImage stage={Stage.TFA_OCELLUS} />
        </div>
      </div>
      <p
        className={`${styles.legend} ${entranceClass(tick, HUB_ENTRANCE_TICK)}`}
      >
        <span className={styles.legendDoor}>
          <i />
          Raids through the door
        </span>
        <span className={styles.legendWipes}>
          <i />
          Raids that ended there
        </span>
      </p>
    </section>
  );
}

const MINIMUM_RAIDS_IN_EACH_ROW = 10;

export const ARCHIVE_ROUTE_DEFINITION = {
  name: 'Archive route',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 8,
  durationTicks: 14,
  eligible: ({ archive }) =>
    archive !== null &&
    CHOICE_ROWS.every(([left, right]) => {
      const leftAttempts = archive.bosses[left]?.attempts ?? 0;
      const rightAttempts = archive.bosses[right]?.attempts ?? 0;
      return leftAttempts + rightAttempts >= MINIMUM_RAIDS_IN_EACH_ROW;
    }),
  Component: ArchiveRoute,
} satisfies CardDefinition<ArchiveRouteSummary>;
