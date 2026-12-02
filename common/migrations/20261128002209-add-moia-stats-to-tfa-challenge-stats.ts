import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    ALTER TABLE tfa_challenge_stats
      ADD COLUMN moia_binders_killed_pre_enrage SMALLINT,
      ADD COLUMN moia_binders_killed_post_enrage SMALLINT,
      ADD COLUMN moia_chant_count SMALLINT
  `;
}
