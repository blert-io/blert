import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    ALTER TABLE tfa_challenge_stats
      ADD COLUMN ezekiel_swords_hit SMALLINT,
      ADD COLUMN ezekiel_swords_missed SMALLINT
  `;
}
