import crypto from 'node:crypto';
import {
  DEFAULT_STORE_IDENTITY,
  EXPENSE_CATEGORIES,
  MEDICINE_CATEGORIES,
  PERMISSIONS,
  ROLE_DEFAULT_PERMISSIONS,
  USER_ROLES,
} from '@gyan/shared';
import {
  categories,
  expenseCategories,
  googleBusinessSettings,
  invoiceSequences,
  permissions,
  roles,
  storeSettings,
  users,
} from './schema.js';
import type { AppDatabase } from './db.js';
import { count } from 'drizzle-orm';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export async function seedDatabase(db: AppDatabase): Promise<void> {
  for (const code of PERMISSIONS) {
    await db
      .insert(permissions)
      .values({ code, description: code })
      .onConflictDoNothing();
  }

  for (const roleName of USER_ROLES) {
    await db
      .insert(roles)
      .values({
        name: roleName,
        description: `${roleName} role`,
        defaultPermissions: ROLE_DEFAULT_PERMISSIONS[roleName],
      })
      .onConflictDoNothing();
  }

  for (const name of MEDICINE_CATEGORIES) {
    await db.insert(categories).values({ name }).onConflictDoNothing();
  }

  for (const name of EXPENSE_CATEGORIES) {
    await db.insert(expenseCategories).values({ name }).onConflictDoNothing();
  }

  const sequences = [
    { code: 'GST', prefix: 'GMS-GST-', lastNumber: 0 },
    { code: 'NON_GST', prefix: 'GMS-', lastNumber: 0 },
    { code: 'PURCHASE', prefix: 'PUR-', lastNumber: 0 },
    { code: 'SALE_RETURN', prefix: 'SR-', lastNumber: 0 },
    { code: 'PURCHASE_RETURN', prefix: 'PR-', lastNumber: 0 },
  ];
  for (const seq of sequences) {
    await db.insert(invoiceSequences).values(seq).onConflictDoNothing();
  }

  const [{ value: storeCount }] = await db.select({ value: count() }).from(storeSettings);
  if (Number(storeCount) === 0) {
    await db.insert(storeSettings).values({
      businessName: DEFAULT_STORE_IDENTITY.businessName,
      shopNumber: DEFAULT_STORE_IDENTITY.shopNumber,
      locality: DEFAULT_STORE_IDENTITY.locality,
      city: DEFAULT_STORE_IDENTITY.city,
      district: DEFAULT_STORE_IDENTITY.district,
      state: DEFAULT_STORE_IDENTITY.state,
      country: DEFAULT_STORE_IDENTITY.country,
      postalCode: DEFAULT_STORE_IDENTITY.postalCode,
      phone: DEFAULT_STORE_IDENTITY.phone,
      whatsapp: DEFAULT_STORE_IDENTITY.whatsapp,
      email: DEFAULT_STORE_IDENTITY.email,
      gstin: DEFAULT_STORE_IDENTITY.gstin,
      drugLicence: DEFAULT_STORE_IDENTITY.drugLicence,
      openingHours: DEFAULT_STORE_IDENTITY.openingHours,
      upiId: DEFAULT_STORE_IDENTITY.upiId,
      upiName: DEFAULT_STORE_IDENTITY.upiName,
      invoiceFooterMessage: DEFAULT_STORE_IDENTITY.invoiceFooterMessage,
    });
  }

  const [{ value: googleCount }] = await db
    .select({ value: count() })
    .from(googleBusinessSettings);
  if (Number(googleCount) === 0) {
    await db.insert(googleBusinessSettings).values({
      profileName: DEFAULT_STORE_IDENTITY.businessName,
      reviewReminderMessage: DEFAULT_STORE_IDENTITY.reviewReminderMessage,
      profileStatus: 'ACTIVE',
    });
  }

  const [{ value: userCount }] = await db.select({ value: count() }).from(users);
  if (Number(userCount) === 0) {
    await db.insert(users).values({
      username: 'admin',
      fullName: 'Store Owner (Admin)',
      passwordHash: hashPassword('Gyan@2026'),
      role: 'ADMIN',
      isActive: true,
    });
  }
}
