import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { ROLE_DEFAULT_PERMISSIONS, type Permission, type UserRole } from '@gyan/shared';
import { auditLogs, userSessions, users, type AppDatabase } from '@gyan/database';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  permissions: Permission[];
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
    sessionId?: string;
  }
}

export function hashSessionToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function resolvePermissions(role: UserRole, customPermissions: string[] | null): Permission[] {
  if (customPermissions && Array.isArray(customPermissions)) {
    return customPermissions as Permission[];
  }
  return ROLE_DEFAULT_PERMISSIONS[role] ?? [];
}

export async function authenticateRequest(
  db: AppDatabase,
  req: FastifyRequest,
): Promise<AuthUser | null> {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : undefined;
  const cookieToken = req.cookies?.gms_session;
  const rawToken = bearer || cookieToken;
  if (!rawToken) return null;

  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const rows = await db
    .select({
      sessionId: userSessions.id,
      userId: users.id,
      username: users.username,
      fullName: users.fullName,
      role: users.role,
      customPermissions: users.customPermissions,
      isActive: users.isActive,
    })
    .from(userSessions)
    .innerJoin(users, eq(userSessions.userId, users.id))
    .where(
      and(
        eq(userSessions.tokenHash, tokenHash),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, now),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row || !row.isActive) return null;

  const role = row.role as UserRole;
  const authUser: AuthUser = {
    id: row.userId,
    username: row.username,
    fullName: row.fullName,
    role,
    permissions: resolvePermissions(role, row.customPermissions),
  };
  req.authUser = authUser;
  req.sessionId = row.sessionId;
  return authUser;
}

export function requireAuth(db: AppDatabase) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const user = await authenticateRequest(db, req);
    if (!user) {
      return reply.status(401).send({ error: 'Authentication required' });
    }
  };
}

export function requirePermission(db: AppDatabase, permission: Permission) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const user = req.authUser ?? (await authenticateRequest(db, req));
    if (!user) {
      return reply.status(401).send({ error: 'Authentication required' });
    }
    if (user.role !== 'ADMIN' && !user.permissions.includes(permission)) {
      return reply.status(403).send({
        error: `Permission denied: ${permission} is required`,
      });
    }
  };
}

export async function recordAuditLog(
  db: AppDatabase,
  params: {
    userId?: string | null;
    username?: string;
    action: string;
    entityType: string;
    entityId?: string;
    details?: Record<string, unknown>;
    ipAddress?: string;
  },
): Promise<void> {
  await db.insert(auditLogs).values({
    userId: params.userId ?? null,
    username: params.username ?? 'system',
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId ?? '',
    details: params.details ?? {},
    ipAddress: params.ipAddress ?? '',
  });
}
