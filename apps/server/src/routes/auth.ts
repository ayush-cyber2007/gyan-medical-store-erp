import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import {
  auditLogs,
  devices,
  hashPassword,
  userSessions,
  users,
  verifyPassword,
  type AppDatabase,
} from '@gyan/database';
import { createUserSchema, loginSchema, updateUserSchema } from '@gyan/validation';
import {
  hashSessionToken,
  recordAuditLog,
  requireAuth,
  requirePermission,
  resolvePermissions,
} from '../lib/auth.js';
import type { UserRole } from '@gyan/shared';

export async function registerAuthRoutes(app: FastifyInstance, db: AppDatabase): Promise<void> {
  app.post('/api/auth/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
    }

    const { username, password, deviceName, deviceType } = parsed.data;
    const rows = await db.select().from(users).where(eq(users.username, username)).limit(1);
    const user = rows[0];

    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      await recordAuditLog(db, {
        username,
        action: 'LOGIN_FAILED',
        entityType: 'auth',
        ipAddress: req.ip,
      });
      return reply.status(401).send({ error: 'Invalid username or password' });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(rawToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await db.insert(userSessions).values({
      userId: user.id,
      tokenHash,
      deviceName: deviceName || 'Web Browser',
      deviceType: deviceType || 'unknown',
      ipAddress: req.ip,
      expiresAt,
    });

    await db
      .update(users)
      .set({ lastLoginAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await db.insert(devices).values({
      deviceName: deviceName || 'Web Browser',
      deviceType: deviceType || 'unknown',
      lastIp: req.ip,
      lastUserId: user.id,
    });

    await recordAuditLog(db, {
      userId: user.id,
      username: user.username,
      action: 'LOGIN_SUCCESS',
      entityType: 'auth',
      entityId: user.id,
      details: { deviceName: deviceName || 'Web Browser', deviceType: deviceType || 'unknown' },
      ipAddress: req.ip,
    });

    reply.setCookie('gms_session', rawToken, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      expires: expiresAt,
    });

    const role = user.role as UserRole;
    return {
      token: rawToken,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        role,
        permissions: resolvePermissions(role, user.customPermissions),
      },
    };
  });

  app.post('/api/auth/logout', { preHandler: requireAuth(db) }, async (req, reply) => {
    if (req.sessionId) {
      await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(eq(userSessions.id, req.sessionId));
    }
    reply.clearCookie('gms_session', { path: '/' });
    return { ok: true };
  });

  app.get('/api/auth/me', { preHandler: requireAuth(db) }, async (req) => {
    return { user: req.authUser };
  });

  app.post('/api/auth/change-password', { preHandler: requireAuth(db) }, async (req, reply) => {
    const body = req.body as { currentPassword?: string; newPassword?: string };
    if (!body?.currentPassword || !body?.newPassword || body.newPassword.length < 6) {
      return reply
        .status(400)
        .send({ error: 'Current password and new password (min 6 chars) are required' });
    }
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.id, req.authUser!.id))
      .limit(1);
    const u = rows[0];
    if (!u || !verifyPassword(body.currentPassword, u.passwordHash)) {
      return reply.status(401).send({ error: 'Current password is incorrect' });
    }
    await db
      .update(users)
      .set({ passwordHash: hashPassword(body.newPassword), updatedAt: new Date() })
      .where(eq(users.id, u.id));
    await recordAuditLog(db, {
      userId: u.id,
      username: u.username,
      action: 'PASSWORD_CHANGED',
      entityType: 'auth',
      entityId: u.id,
      ipAddress: req.ip,
    });
    return { ok: true };
  });

  app.get(
    '/api/sessions',
    { preHandler: requirePermission(db, 'users:manage') },
    async () => {
      const list = await db
        .select({
          id: userSessions.id,
          userId: userSessions.userId,
          username: users.username,
          fullName: users.fullName,
          role: users.role,
          deviceName: userSessions.deviceName,
          deviceType: userSessions.deviceType,
          ipAddress: userSessions.ipAddress,
          expiresAt: userSessions.expiresAt,
          revokedAt: userSessions.revokedAt,
          createdAt: userSessions.createdAt,
        })
        .from(userSessions)
        .innerJoin(users, eq(userSessions.userId, users.id))
        .orderBy(desc(userSessions.createdAt))
        .limit(100);
      return { sessions: list };
    },
  );

  app.post(
    '/api/sessions/:id/revoke',
    { preHandler: requirePermission(db, 'users:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const [updated] = await db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(eq(userSessions.id, id))
        .returning();
      if (!updated) return reply.status(404).send({ error: 'Session not found' });
      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'SESSION_REVOKED',
        entityType: 'session',
        entityId: id,
        ipAddress: req.ip,
      });
      return { ok: true };
    },
  );

  app.get(
    '/api/users',
    { preHandler: requirePermission(db, 'users:manage') },
    async () => {
      const list = await db
        .select({
          id: users.id,
          username: users.username,
          fullName: users.fullName,
          role: users.role,
          customPermissions: users.customPermissions,
          phone: users.phone,
          isActive: users.isActive,
          lastLoginAt: users.lastLoginAt,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt));
      return { users: list };
    },
  );

  app.post(
    '/api/users',
    { preHandler: requirePermission(db, 'users:manage') },
    async (req, reply) => {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.username, data.username))
        .limit(1);
      if (existing[0]) {
        return reply.status(409).send({ error: 'Username already exists' });
      }

      const [createdRow] = await db
        .insert(users)
        .values({
          username: data.username,
          fullName: data.fullName,
          passwordHash: hashPassword(data.password),
          role: data.role,
          phone: data.phone,
          customPermissions: data.permissions ?? null,
        })
        .returning();
      const created = {
        id: createdRow.id,
        username: createdRow.username,
        fullName: createdRow.fullName,
        role: createdRow.role,
        isActive: createdRow.isActive,
      };

      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'USER_CREATED',
        entityType: 'user',
        entityId: created.id,
        details: { username: created.username, role: created.role },
        ipAddress: req.ip,
      });

      return reply.status(201).send({ user: created });
    },
  );

  app.put(
    '/api/users/:id',
    { preHandler: requirePermission(db, 'users:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const parsed = updateUserSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.issues[0]?.message ?? 'Invalid input' });
      }
      const data = parsed.data;
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (data.fullName !== undefined) updates.fullName = data.fullName;
      if (data.role !== undefined) updates.role = data.role;
      if (data.phone !== undefined) updates.phone = data.phone;
      if (data.isActive !== undefined) updates.isActive = data.isActive;
      if (data.permissions !== undefined) updates.customPermissions = data.permissions;
      if (data.password) updates.passwordHash = hashPassword(data.password);

      const [updatedRow] = await db
        .update(users)
        .set(updates)
        .where(eq(users.id, id))
        .returning();
      const updated = updatedRow
        ? {
            id: updatedRow.id,
            username: updatedRow.username,
            fullName: updatedRow.fullName,
            role: updatedRow.role,
            isActive: updatedRow.isActive,
          }
        : undefined;

      if (!updated) return reply.status(404).send({ error: 'User not found' });

      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'USER_UPDATED',
        entityType: 'user',
        entityId: id,
        ipAddress: req.ip,
      });

      return { user: updated };
    },
  );

  app.get(
    '/api/audit-logs',
    { preHandler: requirePermission(db, 'users:manage') },
    async () => {
      const logs = await db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(200);
      return { logs };
    },
  );
}
