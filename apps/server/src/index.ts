import { createDatabaseConnection, seedDatabase } from '@gyan/database';
import { buildApp } from './app.js';

async function main() {
  const conn = await createDatabaseConnection();
  await seedDatabase(conn.db);

  const { app } = await buildApp(conn.db, { logger: true });
  const port = Number(process.env.PORT || 4000);
  const host = process.env.HOST || '0.0.0.0';

  await app.listen({ port, host });
  console.log(`GYAN MEDICAL STORE ERP Server (${conn.mode}) listening on http://${host}:${port}`);

  const shutdown = async () => {
    await app.close();
    await conn.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
