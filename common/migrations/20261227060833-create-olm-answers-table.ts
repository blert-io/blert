import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    CREATE TABLE olm_answers (
      id INT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      challenge_id INT NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
      model TEXT NOT NULL,
      version TEXT NOT NULL,
      hash TEXT NOT NULL,
      stage SMALLINT,
      question TEXT NOT NULL,
      orb SMALLINT,
      answer TEXT[],
      likelihood JSONB,
      reason TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE NULLS NOT DISTINCT
        (challenge_id, model, version, stage, question, orb)
    )
  `;
}
