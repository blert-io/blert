import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    CREATE TABLE olm_queue (
      id INT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      challenge_id INT NOT NULL UNIQUE REFERENCES challenges (id) ON DELETE CASCADE,
      random BOOLEAN NOT NULL,
      stages SMALLINT[] NOT NULL,
      user_id INT REFERENCES users (id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    ALTER TABLE olm_labels
    ADD COLUMN queue_id INT REFERENCES olm_queue (id)
  `;
}
