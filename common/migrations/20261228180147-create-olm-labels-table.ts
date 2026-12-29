import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    CREATE TABLE olm_labels (
      id INT PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
      challenge_id INT NOT NULL REFERENCES challenges (id) ON DELETE CASCADE,
      stage SMALLINT,
      question TEXT NOT NULL,
      orb SMALLINT,
      answer TEXT[],
      not_sure BOOLEAN NOT NULL DEFAULT FALSE,
      why TEXT,
      model TEXT,
      version TEXT,
      user_id INT REFERENCES users (id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE INDEX idx_olm_labels_challenge_id ON olm_labels (challenge_id)
  `;
}
