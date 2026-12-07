// Postgres access. A new client per request: Workers can't share sockets across requests.
import postgres from 'postgres';
import { getEnv } from './env';

export type Sql = postgres.Sql;

export class DbConfigError extends Error {}

export async function withDb<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
  const urlStr = getEnv('DATABASE_URL');
  if (!urlStr) throw new DbConfigError('DATABASE_URL is not set');
  const sql = postgres(urlStr, { max: 1, fetch_types: false, onnotice: () => {} });
  try {
    return await fn(sql);
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {});
  }
}
