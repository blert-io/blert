import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    CREATE TABLE charted_summaries (
      id INT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      public_id VARCHAR(64) NOT NULL UNIQUE,
      player_id INT REFERENCES players (id) ON DELETE SET NULL,
      year SMALLINT NOT NULL,
      summary JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (player_id, year)
    )
  `;
}
