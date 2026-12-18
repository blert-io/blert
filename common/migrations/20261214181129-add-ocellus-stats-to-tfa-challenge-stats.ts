import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    ALTER TABLE tfa_challenge_stats
      ADD COLUMN ocellus_p3_start_hp_percent REAL,
      ADD COLUMN ocellus_p3_untether_count SMALLINT,
      ADD COLUMN ocellus_p4_melee_phases SMALLINT
  `;
}
