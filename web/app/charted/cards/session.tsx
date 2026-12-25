import { ChallengeStatus, maxPartySize } from '@blert/common';

import { challengeTerm, scaleNameAndColor } from '@/utils/challenge';
import { oxford } from '@/utils/copy';
import { formatLongMonthDay } from '@/utils/time';

import { CardDefinition, CardProps, entranceClass } from '../card';
import { PlayerYearSummary } from '../data';
import { recordedChallengeName } from '../format';

import cardStyles from '../card.module.scss';
import styles from './session.module.scss';

const SUMMARY_FIELDS = [
  'longestSession',
] as const satisfies readonly (keyof PlayerYearSummary)[];

type SessionSummary = Pick<PlayerYearSummary, (typeof SUMMARY_FIELDS)[number]>;
type LongestSession = NonNullable<SessionSummary['longestSession']>;

function sessionDescription(session: LongestSession): string {
  const { type, mode, scale, partners } = session;
  let description = recordedChallengeName(type, mode);
  if (maxPartySize(type) > 1) {
    description += ` ${scaleNameAndColor(scale)[0]}`;
  }
  if (partners.length > 0) {
    description += ` with ${oxford(partners)}`;
  }
  return description;
}

const OUTCOMES = [
  { status: ChallengeStatus.COMPLETED, name: 'completed', icon: 'fa-check' },
  { status: ChallengeStatus.WIPED, name: 'wiped', icon: 'fa-skull' },
  { status: ChallengeStatus.RESET, name: 'reset', icon: 'fa-rotate-left' },
];

const MINIMUM_COLUMNS = 7;

/** Chooses enough columns for every marker to fit in a roughly square grid. */
function markerColumns(count: number): number {
  return Math.max(MINIMUM_COLUMNS, Math.ceil(Math.sqrt(count * 1.3)));
}

const MARKERS_ENTRANCE_TICK = 4;
const MARKERS_ENTRANCE_SECONDS = 1.8;

function OutcomeMarkers({
  outcomes,
  tick,
}: {
  outcomes: LongestSession['outcomes'];
  tick: number;
}) {
  return (
    <ol
      className={styles.markers}
      style={
        { '--columns': markerColumns(outcomes.length) } as React.CSSProperties
      }
    >
      {outcomes.map((outcome, index) => {
        const { name, icon } = OUTCOMES.find((o) => o.status === outcome)!;
        const delay = (index / outcomes.length) * MARKERS_ENTRANCE_SECONDS;
        return (
          <li
            key={index}
            className={`${styles[name]} ${entranceClass(tick, MARKERS_ENTRANCE_TICK)}`}
            style={{ transitionDelay: `${delay}s` }}
          >
            <i className={`fas ${icon}`} aria-hidden="true" />
            <span className="sr-only">{name}</span>
          </li>
        );
      })}
    </ol>
  );
}

function Session({ summary, tick }: CardProps<SessionSummary>) {
  const session = summary.longestSession;
  if (session === null) {
    return null;
  }
  const { durationMinutes, outcomes } = session;

  return (
    <section className={cardStyles.card}>
      <p className={`${cardStyles.leadIn} ${entranceClass(tick, 1)}`}>
        Your longest session
      </p>
      <p className={`${styles.duration} ${entranceClass(tick, 2)}`}>
        {Math.floor(durationMinutes / 60)}
        <small>h</small> {durationMinutes % 60}
        <small>m</small>
      </p>
      <p className={`${styles.challengeCount} ${entranceClass(tick, 3)}`}>
        {outcomes.length} {challengeTerm(session.type, true).toLowerCase()} on{' '}
        {formatLongMonthDay(new Date(session.startedAt))}
      </p>
      <p className={`${styles.description} ${entranceClass(tick, 3)}`}>
        {sessionDescription(session)}
      </p>
      <OutcomeMarkers outcomes={outcomes} tick={tick} />
      <ul className={`${styles.legend} ${entranceClass(tick, 8)}`}>
        {OUTCOMES.map(({ status, name, icon }) => (
          <li key={name}>
            <i className={`fas ${icon}`} aria-hidden="true" />
            <strong>
              {outcomes.filter((outcome) => outcome === status).length}
            </strong>{' '}
            {name}
          </li>
        ))}
      </ul>
    </section>
  );
}

export const SESSION_DEFINITION = {
  name: 'Session',
  summaryFields: SUMMARY_FIELDS,
  finalStateTick: 9,
  durationTicks: 15,
  eligible: ({ longestSession }) => longestSession !== null,
  challengeFill: ({ longestSession }) => longestSession,
  Component: Session,
} satisfies CardDefinition<SessionSummary>;
