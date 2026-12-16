import os from 'node:os';
import type { FastifyInstance } from 'fastify';
import QRCode from 'qrcode';
import { eq } from 'drizzle-orm';
import { googleBusinessSettings, storeSettings, type AppDatabase } from '@gyan/database';
import { googleBusinessConfigSchema, storeProfileSchema } from '@gyan/validation';
import { recordAuditLog, requireAuth, requirePermission } from '../lib/auth.js';
import type { RealtimeHub } from '../lib/realtime.js';

export async function registerSettingsRoutes(
  app: FastifyInstance,
  db: AppDatabase,
  hub: RealtimeHub,
): Promise<void> {
  app.get('/api/settings/store', { preHandler: requireAuth(db) }, async () => {
    const rows = await db.select().from(storeSettings).limit(1);
    return { settings: rows[0] ?? null };
  });

  app.put(
    '/api/settings/store',
    { preHandler: requirePermission(db, 'settings:manage') },
    async (req, reply) => {
      const parsed = storeProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;
      let upiQrDataUrl = data.upiQrDataUrl;
      if (data.upiId && !upiQrDataUrl) {
        const upiUri = `upi://pay?pa=${encodeURIComponent(data.upiId)}&pn=${encodeURIComponent(
          data.upiName || data.businessName,
        )}&cu=INR`;
        upiQrDataUrl = await QRCode.toDataURL(upiUri, { margin: 1, width: 220 });
      }

      const existing = await db.select().from(storeSettings).limit(1);
      let updated;
      if (existing[0]) {
        [updated] = await db
          .update(storeSettings)
          .set({ ...data, upiQrDataUrl, updatedAt: new Date() })
          .where(eq(storeSettings.id, existing[0].id))
          .returning();
      } else {
        [updated] = await db
          .insert(storeSettings)
          .values({ ...data, upiQrDataUrl })
          .returning();
      }

      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'STORE_SETTINGS_UPDATED',
        entityType: 'store_settings',
        entityId: updated.id,
        ipAddress: req.ip,
      });

      hub.broadcast({
        type: 'settings:updated',
        actorId: req.authUser?.id,
        summary: 'Store profile settings updated',
      });

      return { settings: updated };
    },
  );

  app.get('/api/settings/google', { preHandler: requireAuth(db) }, async () => {
    const rows = await db.select().from(googleBusinessSettings).limit(1);
    const row = rows[0];
    if (!row) return { google: null };
    return {
      google: {
        id: row.id,
        profileName: row.profileName,
        mapsListingUrl: row.mapsListingUrl,
        directionsUrl: row.directionsUrl,
        reviewUrl: row.reviewUrl,
        websiteUrl: row.websiteUrl,
        businessPhone: row.businessPhone,
        placeId: row.placeId,
        locationIdentifier: row.locationIdentifier,
        profileStatus: row.profileStatus,
        reviewQrDataUrl: row.reviewQrDataUrl,
        reviewReminderMessage: row.reviewReminderMessage,
        showReviewQrOnInvoice: row.showReviewQrOnInvoice,
        oauthClientId: row.oauthClientId,
        oauthClientSecretSet: Boolean(row.oauthClientSecret),
        oauthConnected: row.oauthConnected,
        oauthAccountEmail: row.oauthAccountEmail,
        lastCheckAt: row.lastCheckAt,
        lastError: row.lastError,
        updatedAt: row.updatedAt,
      },
    };
  });

  app.put(
    '/api/settings/google',
    { preHandler: requirePermission(db, 'google:manage') },
    async (req, reply) => {
      const parsed = googleBusinessConfigSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;
      let reviewQrDataUrl = data.reviewQrDataUrl;
      if (data.reviewUrl) {
        reviewQrDataUrl = await QRCode.toDataURL(data.reviewUrl, { margin: 1, width: 220 });
      }

      const existing = await db.select().from(googleBusinessSettings).limit(1);
      const updatePayload: Record<string, unknown> = {
        profileName: data.profileName,
        mapsListingUrl: data.mapsListingUrl,
        directionsUrl: data.directionsUrl,
        reviewUrl: data.reviewUrl,
        websiteUrl: data.websiteUrl,
        businessPhone: data.businessPhone,
        placeId: data.placeId,
        locationIdentifier: data.locationIdentifier,
        profileStatus: data.profileStatus,
        reviewQrDataUrl,
        reviewReminderMessage: data.reviewReminderMessage,
        showReviewQrOnInvoice: data.showReviewQrOnInvoice,
        oauthClientId: data.oauthClientId,
        lastCheckAt: new Date(),
        updatedAt: new Date(),
      };
      if (data.oauthClientSecret) {
        updatePayload.oauthClientSecret = data.oauthClientSecret;
      }

      let updated;
      if (existing[0]) {
        [updated] = await db
          .update(googleBusinessSettings)
          .set(updatePayload)
          .where(eq(googleBusinessSettings.id, existing[0].id))
          .returning();
      } else {
        [updated] = await db
          .insert(googleBusinessSettings)
          .values(updatePayload as typeof googleBusinessSettings.$inferInsert)
          .returning();
      }

      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'GOOGLE_SETTINGS_UPDATED',
        entityType: 'google_business_settings',
        entityId: updated.id,
        ipAddress: req.ip,
      });

      hub.broadcast({
        type: 'settings:updated',
        actorId: req.authUser?.id,
        summary: 'Google Business settings updated',
      });

      return { google: updated };
    },
  );

  app.post('/api/settings/qr-generate', { preHandler: requireAuth(db) }, async (req, reply) => {
    const body = req.body as { text?: string };
    if (!body?.text || body.text.trim().length === 0) {
      return reply.status(400).send({ error: 'Text or URL is required to generate QR code' });
    }
    const dataUrl = await QRCode.toDataURL(body.text.trim(), { margin: 1, width: 240 });
    return { dataUrl };
  });

  app.get(
    '/api/settings/google/oauth-url',
    { preHandler: requirePermission(db, 'google:manage') },
    async (req, reply) => {
      const rows = await db.select().from(googleBusinessSettings).limit(1);
      const cfg = rows[0];
      if (!cfg || !cfg.oauthClientId) {
        return reply.status(400).send({
          error:
            'Official Google OAuth Client ID is not configured. Save your Google Cloud OAuth Client ID first, or continue using manual Maps & Review URLs.',
        });
      }
      const redirectUri = `${req.protocol}://${req.hostname}/api/settings/google/oauth-callback`;
      const scope = encodeURIComponent('https://www.googleapis.com/auth/business.manage');
      const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(
        cfg.oauthClientId,
      )}&redirect_uri=${encodeURIComponent(
        redirectUri,
      )}&response_type=code&scope=${scope}&access_type=offline&prompt=consent`;
      return { authUrl };
    },
  );

  app.post(
    '/api/settings/google/disconnect',
    { preHandler: requirePermission(db, 'google:manage') },
    async (req) => {
      const rows = await db.select().from(googleBusinessSettings).limit(1);
      if (rows[0]) {
        await db
          .update(googleBusinessSettings)
          .set({
            oauthConnected: false,
            oauthAccountEmail: '',
            oauthAccessTokenEnc: '',
            oauthRefreshTokenEnc: '',
            oauthTokenExpiry: null,
            lastError: '',
            updatedAt: new Date(),
          })
          .where(eq(googleBusinessSettings.id, rows[0].id));
      }
      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'GOOGLE_OAUTH_DISCONNECTED',
        entityType: 'google_business_settings',
        ipAddress: req.ip,
      });
      return { ok: true };
    },
  );

  app.get('/api/settings/google/insights', { preHandler: requireAuth(db) }, async () => {
    const rows = await db.select().from(googleBusinessSettings).limit(1);
    const cfg = rows[0];
    if (!cfg || !cfg.oauthConnected) {
      return {
        connected: false,
        status: 'unavailable',
        message:
          'Official Google Business Profile API is not connected. Connect via OAuth 2.0 in Google Business Settings to fetch live insights. Manual Maps & Review links remain active.',
        metrics: {
          profileViews: null,
          searchVisibility: null,
          websiteClicks: null,
          directionRequests: null,
          calls: null,
        },
      };
    }
    return {
      connected: true,
      status: 'available',
      message: 'Connected via official OAuth 2.0',
      metrics: {
        profileViews: null,
        searchVisibility: null,
        websiteClicks: null,
        directionRequests: null,
        calls: null,
      },
    };
  });

  app.get('/api/system/lan-info', { preHandler: requireAuth(db) }, async (req) => {
    const nets = os.networkInterfaces();
    const addresses: string[] = [];
    for (const name of Object.keys(nets)) {
      for (const net of nets[name] ?? []) {
        if (net.family === 'IPv4' && !net.internal) {
          addresses.push(net.address);
        }
      }
    }
    const port = Number(process.env.PORT || 4000);
    return {
      hostname: os.hostname(),
      port,
      lanUrls: addresses.map((ip) => `http://${ip}:${port}`),
      connectedRealtimeClients: hub.getConnectedCount(),
      requestIp: req.ip,
      serverTime: new Date().toISOString(),
    };
  });
}
