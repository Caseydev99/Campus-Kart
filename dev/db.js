// LOCAL TESTING ONLY. Real Postgres running inside Node, with the same setup.sql the live site uses.
import { readFileSync, existsSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const sql = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

export async function openDb({ dir, samples = true } = {}) {
  const isNew = !dir || !existsSync(dir);
  const db = await PGlite.create({ dataDir: dir, extensions: { pg_trgm } });
  if (isNew) {
    await db.exec(sql('./supabase-stand-in.sql'));
    await db.exec(sql('../supabase/1-setup.sql'));
    if (samples) await db.exec(sql('../supabase/2-sample-data.sql'));
  }
  return db;
}

// Runs a query exactly as the live site would: as a logged-in user (or a visitor), with row security on.
export const runAs = (db, uid, text, params) => db.transaction(async (tx) => {
  await tx.query(`select set_config('request.uid', $1, true)`, [uid || '']);
  await tx.exec(`set local role ${uid ? 'authenticated' : 'anon'}`);
  return tx.query(text, params);
});
