import { createCache } from '@/api/cache';

import { sql } from './db';
import type { ConnectedPlayer } from './users';

/**
 * Stores the OSRS players connected to a user's account in the order
 * they were linked.
 */
export const connectedPlayersCache = createCache(
  { name: 'connected-players', ttlSec: 5 * 60 },
  (userId: number) => String(userId),
  async (userId: number): Promise<ConnectedPlayer[]> => {
    const players = await sql<
      { id: number; username: string; charted_id: string | null }[]
    >`
      SELECT
        p.id,
        p.username,
        (
          SELECT cs.public_id
          FROM charted_summaries cs
          WHERE cs.player_id = p.id
          ORDER BY cs.year DESC
          LIMIT 1
        ) AS charted_id
      FROM api_keys a
      JOIN players p ON a.player_id = p.id
      WHERE a.user_id = ${userId}
      ORDER BY a.id
    `;
    return players.map((p) => ({
      id: p.id,
      username: p.username,
      chartedId: p.charted_id,
    }));
  },
);
