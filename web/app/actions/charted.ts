import { cache } from 'react';

import { Player2026Summary } from '@/charted/2026/data';

import { sql } from './db';

export const loadChartedSummary = cache(
  async (publicId: string): Promise<Player2026Summary | null> => {
    const [row] = await sql<{ summary: Player2026Summary }[]>`
      SELECT summary
      FROM charted_summaries
      WHERE public_id = ${publicId}
    `;
    return row?.summary ?? null;
  },
);
