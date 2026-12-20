'use client';

import { ChallengeMode, ChallengeType } from '@blert/common';
import { useState } from 'react';

import Checkbox from '@/components/checkbox';
import Select from '@/components/select';
import { challengeSlug } from '@/utils/challenge';

import { CardDefinition, frameChallenge } from '../card';

import styles from './style.module.scss';

const FILL_CHALLENGES = [
  challengeSlug(ChallengeType.TOB, ChallengeMode.TOB_REGULAR),
  challengeSlug(ChallengeType.TOB, ChallengeMode.TOB_HARD),
  challengeSlug(ChallengeType.TFA),
  challengeSlug(ChallengeType.COLOSSEUM),
  challengeSlug(ChallengeType.INFERNO),
  challengeSlug(ChallengeType.MOKHAIOTL),
];

function summaryFieldsToJson<Summary>(
  summary: Summary,
  fields: readonly (keyof Summary)[],
): string {
  const entries = fields.map((field) => [field, summary[field]]);
  return JSON.stringify(Object.fromEntries(entries), null, 2);
}

function jsonToSummaryFields<Summary>(json: string): Partial<Summary> | null {
  try {
    const fields: unknown = JSON.parse(json);
    if (typeof fields !== 'object' || fields === null) {
      return null;
    }
    return fields;
  } catch {
    return null;
  }
}

export function CardPreview<Summary extends object>({
  sample,
  cards,
}: {
  sample: Summary;
  cards: CardDefinition<Summary>[];
}) {
  const [cardIndex, setCardIndex] = useState(0);
  const [tick, setTick] = useState(cards[0].finalStateTick);
  const [summary, setSummary] = useState(sample);
  const [fieldsJson, setFieldsJson] = useState(() =>
    summaryFieldsToJson(sample, cards[0].summaryFields),
  );
  const [onEveryFill, setOnEveryFill] = useState(false);

  const card = cards[cardIndex];
  const fieldsValid = jsonToSummaryFields<Summary>(fieldsJson) !== null;
  const frameChallenges = onEveryFill
    ? FILL_CHALLENGES
    : [frameChallenge(card, summary)];

  const selectCard = (index: number) => {
    setCardIndex(index);
    setTick(cards[index].finalStateTick);
    setFieldsJson(summaryFieldsToJson(summary, cards[index].summaryFields));
  };

  const editFields = (json: string) => {
    setFieldsJson(json);
    const fields = jsonToSummaryFields<Summary>(json);
    if (fields !== null) {
      setSummary({ ...summary, ...fields });
    }
  };

  return (
    <div className={styles.cardPreview}>
      <div className={styles.cardControls}>
        <Select
          aria-label="Card"
          value={cardIndex}
          onChange={(e) => selectCard(Number(e.target.value))}
        >
          {cards.map(({ name }, index) => (
            <option key={name} value={index}>
              {name}
            </option>
          ))}
        </Select>
        <label className={styles.tick}>
          <span>Tick {tick}</span>
          <input
            type="range"
            min={0}
            max={card.durationTicks}
            value={tick}
            onChange={(e) => setTick(Number(e.target.value))}
          />
        </label>
        <Checkbox
          simple
          label="On every challenge color"
          checked={onEveryFill}
          onChange={setOnEveryFill}
        />
        <textarea
          className={`${styles.summaryFields} ${fieldsValid ? '' : styles.invalid}`}
          aria-label="Summary fields"
          aria-invalid={!fieldsValid}
          spellCheck={false}
          value={fieldsJson}
          onChange={(e) => editFields(e.target.value)}
        />
      </div>
      <div
        className={`${styles.cardFrames} ${onEveryFill ? styles.everyFill : ''}`}
      >
        {frameChallenges.map((challenge) => (
          <div
            key={challenge ?? ''}
            className={styles.cardFrame}
            data-challenge={challenge}
          >
            <card.Component summary={summary} tick={tick} />
          </div>
        ))}
      </div>
    </div>
  );
}
