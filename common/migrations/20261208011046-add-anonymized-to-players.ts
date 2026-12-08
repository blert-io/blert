import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    ALTER TABLE players
    ADD COLUMN anonymized BOOLEAN NOT NULL DEFAULT FALSE
  `;

  await sql`
    CREATE INDEX idx_players_anonymized ON players (id) WHERE anonymized
  `;

  // Collect statistics on the new column so the planner uses the index.
  await sql`ANALYZE players`;
}
