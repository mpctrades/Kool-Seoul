import pg from 'pg';

// Shopify product and variant ids fit in a JS number (< 2^53).
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
// Lists of them too (bigint[], type 1016): left as text, a known variant never equals the shop's number, and every
// product update looked like "new versions".
const parseTextArray = pg.types.getTypeParser(1009 as never) as (value: string) => string[];
pg.types.setTypeParser(1016 as never, (value: string) => parseTextArray(value).map(Number));

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// An idle connection dropped (database restart, network): without a listener the process would crash.
pool.on('error', (err) => console.error('Idle database connection lost:', err.message));

export async function transaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch((rollbackErr: Error) => { broken = rollbackErr; });
    throw err;
  } finally {
    // A connection that cannot even roll back is discarded instead of going back to the pool.
    client.release(broken);
  }
}

/** Advisory lock keys: one job of each kind at a time, across processes (server, npm scripts). */
export const LOCKS = { sendPending: 1001, kpopSync: 1002 } as const;

/** Runs fn only if no other process holds the lock; returns undefined when it was skipped. */
export async function withLock<T>(key: number, fn: () => Promise<T>): Promise<T | undefined> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    const { rows } = await client.query('SELECT pg_try_advisory_lock($1) AS ok', [key]);
    if (!rows[0].ok) return undefined;
    try {
      return await fn();
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [key]).catch((err: Error) => { broken = err; });
    }
  } finally {
    client.release(broken);
  }
}
