import { normalizeRsn } from '@blert/common';
import { glob, readFile } from 'fs/promises';
import { notFound } from 'next/navigation';
import path from 'path';

import { Player2026Summary } from '../2026/data';
import { Preview } from './preview';

async function loadCollectedSummary(
  directory: string,
  username: string,
): Promise<Player2026Summary | null> {
  for await (const file of glob('*.json', { cwd: directory })) {
    const contents = await readFile(path.join(directory, file), 'utf8');
    const summary = JSON.parse(contents) as Player2026Summary;
    if (normalizeRsn(summary.username) === normalizeRsn(username)) {
      return summary;
    }
  }
  return null;
}

export default async function ChartedPreviewPage({
  searchParams,
}: {
  searchParams: Promise<{ player?: string }>;
}) {
  if (process.env.NODE_ENV !== 'development') {
    notFound();
  }

  const { player: username } = await searchParams;
  const directory = process.env.BLERT_CHARTED_SUMMARIES;

  let player = null;
  if (directory !== undefined && username !== undefined) {
    const summary = await loadCollectedSummary(directory, username);
    player = { username, summary };
  }

  return <Preview canLoadPlayers={directory !== undefined} player={player} />;
}
