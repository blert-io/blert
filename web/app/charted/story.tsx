'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

import Button from '@/components/button';
import { trackEvent } from '@/utils/analytics';
import { challengeSlug } from '@/utils/challenge';
import { isEditableTarget } from '@/utils/dom';
import { TICK_MS } from '@/utils/tick';

import { DeckCard, frameChallenge } from './card';
import {
  advanceTick,
  goToCard,
  move,
  NOT_STARTED,
  playedFraction,
} from './playback';

import styles from './story.module.scss';

const BACK_TAP_FRACTION = 0.3;

function TapHint({ children }: { children: string }) {
  return (
    <p className={styles.tapHint}>
      <span className={styles.touchHint}>Tap to {children}</span>
      <span className={styles.pointerHint}>Click or press → to {children}</span>
    </p>
  );
}

function Glow<Summary>({
  card,
  summary,
}: {
  card: DeckCard<Summary>;
  summary: Summary;
}) {
  const { glow } = card;
  if (glow !== undefined && 'color' in glow) {
    return (
      <div className={styles.glow} style={{ backgroundColor: glow.color }} />
    );
  }
  const challenge =
    glow !== undefined
      ? challengeSlug(glow.challenge)
      : frameChallenge(card, summary);
  return <div className={styles.glow} data-challenge={challenge} />;
}

export function Story<Summary>({
  summary,
  deck,
  year,
}: {
  summary: Summary;
  deck: DeckCard<Summary>[];
  year: number;
}) {
  const [playback, setPlayback] = useState(NOT_STARTED);
  const [paused, setPaused] = useState(false);
  const viewedCards = useRef(new Set<number>());
  const wasStarted = useRef(false);

  useEffect(() => {
    if (viewedCards.current.has(playback.cardIndex)) {
      return;
    }
    viewedCards.current.add(playback.cardIndex);
    trackEvent('charted_card_viewed', {
      card: deck[playback.cardIndex].name,
      position: playback.cardIndex + 1,
      deckSize: deck.length,
      year,
    });
  }, [playback.cardIndex, deck, year]);

  useEffect(() => {
    if (wasStarted.current && !playback.started) {
      trackEvent('charted_replayed', { year });
    }
    wasStarted.current = playback.started;
  }, [playback.started, year]);

  useEffect(() => {
    if (paused) {
      return;
    }
    const interval = setInterval(() => {
      if (!document.hidden) {
        setPlayback((current) => advanceTick(current, deck));
      }
    }, TICK_MS);
    return () => clearInterval(interval);
  }, [paused, deck]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      const target =
        e.target instanceof Element ? e.target : document.activeElement;
      if (isEditableTarget(target)) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setPlayback((current) => move(current, deck, -1, paused));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setPlayback((current) => move(current, deck, 1, paused));
      } else if (e.key === ' ') {
        if (
          target !== null &&
          target.closest('button, a, summary, [role="button"]') !== null
        ) {
          return;
        }
        e.preventDefault();
        setPaused((current) => !current);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deck, paused]);

  const handleTap = (e: React.MouseEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const direction = e.clientX - left < width * BACK_TAP_FRACTION ? -1 : 1;
    setPlayback((current) => move(current, deck, direction, paused));
  };

  const card = deck[playback.cardIndex];
  const lastCardIndex = deck.length - 1;
  const inFinalState = playback.tick >= card.finalStateTick;

  return (
    <div className={`${styles.story} ${paused ? styles.paused : ''}`}>
      <Glow card={card} summary={summary} />
      <div
        className={`${styles.cardFrame} ${playback.entrancesSkipped ? styles.entrancesSkipped : ''}`}
        data-challenge={frameChallenge(card, summary)}
      >
        <card.Component
          key={playback.cardIndex}
          summary={summary}
          tick={playback.tick}
        />
        {inFinalState && !playback.started && <TapHint>begin</TapHint>}
        {inFinalState &&
          playback.started &&
          playback.cardIndex === lastCardIndex && <TapHint>replay</TapHint>}
        <div className={styles.tapSurface} onClick={handleTap} />
        <header className={styles.header}>
          <div className={styles.progress}>
            {deck.map(({ name, durationTicks }, cardIndex) => (
              <button
                key={cardIndex}
                type="button"
                className={styles.progressSegment}
                aria-label={`Go to ${name}`}
                aria-current={cardIndex === playback.cardIndex}
                onClick={() => setPlayback(goToCard(cardIndex, deck, paused))}
              >
                <span
                  className={styles.progressFill}
                  style={{
                    transform: `scaleX(${playedFraction(playback, cardIndex, durationTicks)})`,
                  }}
                />
              </button>
            ))}
          </div>
          <div className={styles.titleBar}>
            <div className={styles.title}>
              <span className={styles.logo}>
                <Image
                  src="/images/blert-square.png"
                  alt=""
                  fill
                  sizes="32px"
                />
              </span>
              <strong>Blert Charted {year}</strong>
              {card.chapter !== undefined && (
                <span className={styles.chapter}>{card.chapter}</span>
              )}
            </div>
            <Button
              className={styles.pauseButton}
              icon
              subtle
              aria-pressed={paused}
              onClick={() => setPaused(!paused)}
            >
              <i
                className={paused ? 'fas fa-play' : 'fas fa-pause'}
                aria-hidden="true"
              />
              <span className="sr-only">Pause</span>
            </Button>
          </div>
        </header>
      </div>
    </div>
  );
}
