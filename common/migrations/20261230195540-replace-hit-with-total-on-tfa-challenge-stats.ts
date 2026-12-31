import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    ALTER TABLE tfa_challenge_stats
      ADD COLUMN ezekiel_swords_total SMALLINT,
      ADD COLUMN bork_cannonballs_total SMALLINT
  `;

  await sql`
    UPDATE tfa_challenge_stats
    SET ezekiel_swords_total = ezekiel_swords_hit + ezekiel_swords_missed,
        bork_cannonballs_total = bork_cannonballs_hit + bork_cannonballs_missed
  `;

  await sql`
    ALTER TABLE tfa_challenge_stats
      DROP COLUMN ezekiel_swords_hit,
      DROP COLUMN bork_cannonballs_hit
  `;
}
