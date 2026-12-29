import { TransactionSql } from 'postgres';

export async function migrate(sql: TransactionSql) {
  await sql`
    ALTER TABLE users
    ADD COLUMN role TEXT
  `;
}
