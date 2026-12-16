import fs from 'node:fs';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import websocket from '@fastify/websocket';
import type { AppDatabase } from '@gyan/database';
import { RealtimeHub } from './lib/realtime.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerSettingsRoutes } from './routes/settings.js';
import { registerCatalogRoutes } from './routes/catalog.js';
import { registerCustomerRoutes } from './routes/customers.js';
import { registerPurchaseRoutes } from './routes/purchases.js';
import { registerSalesRoutes } from './routes/sales.js';
import { registerFinanceRoutes } from './routes/finance.js';
import { registerBackupRoutes } from './routes/backups.js';
import { registerV2Routes } from './routes/v2.js';
import { registerCustomerPortalRoutes } from './routes/customerPortal.js';
import { registerEcosystemRoutes } from './routes/ecosystem.js';
import { registerAiRoutes } from './routes/ai.js';
import { registerV7Routes } from './routes/v7.js';
import { registerV8Routes } from './routes/v8.js';

export async function buildApp(
  db: AppDatabase,
  options?: { webDistDir?: string; logger?: boolean },
): Promise<{ app: FastifyInstance; hub: RealtimeHub }> {
  const app = Fastify({ logger: options?.logger ?? false, bodyLimit: 5 * 1024 * 1024 });
  const hub = new RealtimeHub();

  await app.register(cors, {
    origin: true,
    credentials: true,
  });
  await app.register(cookie);
  await app.register(rateLimit, {
    max: 600,
    timeWindow: '1 minute',
  });
  await app.register(websocket);

  app.get('/api/health', async () => ({
    status: 'ok',
    store: 'GYAN MEDICAL STORE',
    location: 'Shop No. 51, Nanakmatta, Uttarakhand, India',
    timestamp: new Date().toISOString(),
    realtimeClients: hub.getConnectedCount(),
  }));

  app.get('/api/realtime/ws', { websocket: true }, (socket) => {
    hub.addWsClient(socket);
    socket.send(
      JSON.stringify({
        type: 'ping',
        timestamp: new Date().toISOString(),
        summary: 'Connected to GYAN MEDICAL STORE Server',
      }),
    );
    socket.on('close', () => {
      hub.removeWsClient(socket);
    });
  });

  app.get('/api/realtime/sse', async (req, reply) => {
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    reply.raw.write(`data: ${JSON.stringify({ type: 'ping', timestamp: new Date().toISOString() })}\n\n`);
    const remove = hub.addSseListener((event) => {
      reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    });
    const heartbeat = setInterval(() => {
      reply.raw.write(': keepalive\n\n');
    }, 25000);

    req.raw.on('close', () => {
      clearInterval(heartbeat);
      remove();
    });
    return reply;
  });

  await registerAuthRoutes(app, db);
  await registerSettingsRoutes(app, db, hub);
  await registerCatalogRoutes(app, db, hub);
  await registerCustomerRoutes(app, db, hub);
  await registerPurchaseRoutes(app, db, hub);
  await registerSalesRoutes(app, db, hub);
  await registerFinanceRoutes(app, db, hub);
  await registerBackupRoutes(app, db);
  await registerV2Routes(app, db);
  await registerCustomerPortalRoutes(app, db);
  await registerEcosystemRoutes(app, db);
  await registerAiRoutes(app, db);
  await registerV7Routes(app, db);
  await registerV8Routes(app, db);

  const candidateDistDirs = [
    options?.webDistDir,
    path.resolve(process.cwd(), 'apps', 'web', 'dist'),
    path.resolve(process.cwd(), '..', 'web', 'dist'),
  ].filter(Boolean) as string[];
  const webDistDir = candidateDistDirs.find((dir) => fs.existsSync(dir)) ?? candidateDistDirs[0];

  if (fs.existsSync(webDistDir)) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
    });

    app.setNotFoundHandler(async (req, reply) => {
      if (req.url.startsWith('/api/')) {
        return reply.status(404).send({ error: 'API route not found' });
      }
      return reply.sendFile('index.html');
    });
  }

  return { app, hub };
}
