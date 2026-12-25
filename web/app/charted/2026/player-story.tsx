'use client';

import { useMemo } from 'react';

import { Story } from '../story';

import { Player2026Summary } from './data';
import { buildDeck } from './deck';

export function Player2026Story({ summary }: { summary: Player2026Summary }) {
  const deck = useMemo(() => buildDeck(summary), [summary]);
  return <Story summary={summary} deck={deck} year={summary.year} />;
}
