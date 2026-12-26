'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import Input from '@/components/input';
import RadioInput from '@/components/radio-input';
import { useHistoryState } from '@/hooks/history-state';

import { Player2026Summary } from '../2026/data';
import { buildDeck, CARDS } from '../2026/deck';
import { Story } from '../story';
import { CardPreview } from './card-preview';
import { SAMPLE_SUMMARIES } from './sample-summaries';

import styles from './style.module.scss';

const enum View {
  STORY,
  CARD,
}

type Selection = {
  username: string;
  view: View;
  cardName: string;
};

function validateSelection(raw: unknown): Selection | null {
  if (typeof raw !== 'object' || raw === null) {
    return null;
  }
  const { username, view, cardName } = raw as Partial<Selection>;
  const valid =
    SAMPLE_SUMMARIES.some((sample) => sample.username === username) &&
    (view === View.STORY || view === View.CARD) &&
    CARDS.some((card) => card.name === cardName);
  return valid ? (raw as Selection) : null;
}

const PREVIEW_PATH = '/charted/preview';

function PlayerInput({
  initialUsername,
  notFound,
}: {
  initialUsername: string;
  notFound: boolean;
}) {
  const router = useRouter();
  const [username, setUsername] = useState(initialUsername);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        router.push(
          `${PREVIEW_PATH}?${new URLSearchParams({ player: username })}`,
        );
      }}
    >
      <Input
        id="charted-preview-player"
        label="Player"
        errorMessage="No file for this player"
        invalid={notFound && username === initialUsername}
        onChange={(e) => setUsername(e.target.value)}
        required
        value={username}
      />
    </form>
  );
}

type PreviewProps = {
  canLoadPlayers: boolean;
  /** Player requested in the URL. `summary` is `null` if they have no file. */
  player: { username: string; summary: Player2026Summary | null } | null;
};

export function Preview({ canLoadPlayers, player }: PreviewProps) {
  const router = useRouter();
  const [sampleIndex, setSampleIndex] = useState(0);
  const [view, setView] = useState(View.STORY);
  const [cardIndex, setCardIndex] = useState(0);

  const playerSummary = player?.summary ?? null;
  const summary = playerSummary ?? SAMPLE_SUMMARIES[sampleIndex];
  const deck = useMemo(() => buildDeck(summary), [summary]);

  const selectSample = (index: number) => {
    setSampleIndex(index);
    if (player !== null) {
      router.replace(PREVIEW_PATH);
    }
  };

  useHistoryState<Selection>({
    scope: 'charted-preview',
    state: {
      username: SAMPLE_SUMMARIES[sampleIndex].username,
      view,
      cardName: CARDS[cardIndex].name,
    },
    validate: validateSelection,
    onRestore: ({ username, view, cardName }) => {
      setSampleIndex(
        SAMPLE_SUMMARIES.findIndex((sample) => sample.username === username),
      );
      setView(view);
      setCardIndex(CARDS.findIndex((card) => card.name === cardName));
    },
  });

  return (
    <div className={styles.preview}>
      <div className={styles.toolbar}>
        <RadioInput.Group
          name="charted-preview-sample"
          compact
          joined
          onChange={(value) => selectSample(Number(value))}
        >
          {SAMPLE_SUMMARIES.map(({ username }, index) => (
            <RadioInput.Option
              key={username}
              id={`charted-preview-sample-${index}`}
              value={index}
              label={username}
              checked={playerSummary === null && index === sampleIndex}
            />
          ))}
        </RadioInput.Group>
        {canLoadPlayers && (
          <PlayerInput
            key={player?.username}
            initialUsername={player?.username ?? ''}
            notFound={player !== null && player.summary === null}
          />
        )}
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
          key={summary.username}
          summary={summary}
          deck={deck}
          year={summary.year}
        />
      ) : (
        <CardPreview
          key={summary.username}
          sample={summary}
          cards={CARDS}
          cardIndex={cardIndex}
          onCardChange={setCardIndex}
        />
      )}
    </div>
  );
}
