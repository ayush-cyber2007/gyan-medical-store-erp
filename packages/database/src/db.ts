import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import * as schema from './schema.js';
import { INITIAL_MIGRATION_SQL } from './migrate.js';

export type AppDatabase =
  | PgliteDatabase<typeof schema>
  | NodePgDatabase<typeof schema>;

export interface DatabaseConnection {
  db: AppDatabase;
  mode: 'postgres' | 'pglite';
  close: () => Promise<void>;
}

export async function createDatabaseConnection(options?: {
  databaseUrl?: string;
  pgDataDir?: string;
}): Promise<DatabaseConnection> {
  const databaseUrl = options?.databaseUrl ?? process.env.DATABASE_URL;

  if (databaseUrl && databaseUrl.trim().length > 0) {
    const pool = new pg.Pool({ connectionString: databaseUrl });
    const client = await pool.connect();
    try {
      await client.query(INITIAL_MIGRATION_SQL);
    } finally {
      client.release();
    }
    const db = drizzlePg(pool, { schema });
    return {
      db,
      mode: 'postgres',
      close: async () => {
        await pool.end();
      },
    };
  }

  const dataDir =
    options?.pgDataDir ??
    process.env.PGDATA_DIR ??
    path.resolve(process.cwd(), 'data', 'pgdata');

  if (dataDir !== 'memory://') {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const pglite = dataDir === 'memory://' ? new PGlite() : new PGlite(dataDir);
  await pglite.waitReady;
  await pglite.exec(INITIAL_MIGRATION_SQL);

  const db = drizzlePglite(pglite, { schema });
  return {
    db,
    mode: 'pglite',
    close: async () => {
      await pglite.close();
    },
  };
}
