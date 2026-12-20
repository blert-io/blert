'use client';

import { useMemo, useState } from 'react';

import RadioInput from '@/components/radio-input';

import { buildDeck, CARDS } from '../2026/deck';
import { Story } from '../story';
import { CardPreview } from './card-preview';
import { SAMPLE_SUMMARIES } from './sample-summaries';

import styles from './style.module.scss';

const enum View {
  STORY,
  CARD,
}

export function Preview() {
  const [sampleIndex, setSampleIndex] = useState(0);
  const [view, setView] = useState(View.STORY);
  const summary = SAMPLE_SUMMARIES[sampleIndex];
  const deck = useMemo(() => buildDeck(summary), [summary]);

  return (
    <div className={styles.preview}>
      <div className={styles.toolbar}>
        <RadioInput.Group
          name="charted-preview-sample"
          compact
          joined
          onChange={(value) => setSampleIndex(Number(value))}
        >
          {SAMPLE_SUMMARIES.map(({ username }, index) => (
            <RadioInput.Option
              key={username}
              id={`charted-preview-sample-${index}`}
              value={index}
              label={username}
              checked={index === sampleIndex}
            />
          ))}
        </RadioInput.Group>
        <RadioInput.Group
          name="charted-preview-view"
          compact
          joined
          onChange={(value) => setView(value as View)}
        >
          <RadioInput.Option
            id="charted-preview-view-story"
            value={View.STORY}
            label="Story"
            checked={view === View.STORY}
          />
          <RadioInput.Option
            id="charted-preview-view-card"
            value={View.CARD}
            label="Card"
            checked={view === View.CARD}
          />
        </RadioInput.Group>
      </div>
      {view === View.STORY ? (
        <Story
          key={sampleIndex}
          summary={summary}
          deck={deck}
          year={summary.year}
        />
      ) : (
        <CardPreview key={sampleIndex} sample={summary} cards={CARDS} />
      )}
    </div>
  );
}
