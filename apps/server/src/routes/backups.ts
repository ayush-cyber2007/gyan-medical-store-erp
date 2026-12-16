import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import {
  backups,
  batches,
  categories,
  customerLedger,
  customers,
  expenses,
  financialTransactions,
  googleBusinessSettings,
  invoiceSequences,
  manufacturers,
  products,
  purchaseItems,
  purchasePayments,
  purchases,
  saleItems,
  salePayments,
  sales,
  stockAdjustments,
  stockMovements,
  storeSettings,
  supplierLedger,
  suppliers,
  type AppDatabase,
} from '@gyan/database';
import { decryptText, encryptText } from '../lib/crypto.js';
import { recordAuditLog, requirePermission } from '../lib/auth.js';

function getBackupDir(): string {
  const dir = process.env.BACKUP_DIR || path.resolve(process.cwd(), 'backups');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

async function createSnapshotPayload(db: AppDatabase) {
  const data = {
    version: '1.0',
    createdAt: new Date().toISOString(),
    storeSettings: await db.select().from(storeSettings),
    googleBusinessSettings: await db.select().from(googleBusinessSettings),
    invoiceSequences: await db.select().from(invoiceSequences),
    categories: await db.select().from(categories),
    manufacturers: await db.select().from(manufacturers),
    products: await db.select().from(products),
    suppliers: await db.select().from(suppliers),
    customers: await db.select().from(customers),
    purchases: await db.select().from(purchases),
    batches: await db.select().from(batches),
    purchaseItems: await db.select().from(purchaseItems),
    purchasePayments: await db.select().from(purchasePayments),
    supplierLedger: await db.select().from(supplierLedger),
    sales: await db.select().from(sales),
    saleItems: await db.select().from(saleItems),
    salePayments: await db.select().from(salePayments),
    customerLedger: await db.select().from(customerLedger),
    stockMovements: await db.select().from(stockMovements),
    stockAdjustments: await db.select().from(stockAdjustments),
    expenses: await db.select().from(expenses),
    financialTransactions: await db.select().from(financialTransactions),
  };
  return JSON.stringify(data, null, 2);
}

export async function registerBackupRoutes(app: FastifyInstance, db: AppDatabase): Promise<void> {
  app.get(
    '/api/backups',
    { preHandler: requirePermission(db, 'backup:manage') },
    async () => {
      const list = await db.select().from(backups).orderBy(desc(backups.createdAt)).limit(50);
      return { backups: list };
    },
  );

  app.post(
    '/api/backups',
    { preHandler: requirePermission(db, 'backup:manage') },
    async (req, reply) => {
      const body = (req.body as { encrypted?: boolean; backupType?: string }) ?? {};
      const encrypted = Boolean(body.encrypted);
      const backupType = body.backupType || 'MANUAL';

      const jsonPayload = await createSnapshotPayload(db);
      const checksum = crypto.createHash('sha256').update(jsonPayload).digest('hex');
      const fileContent = encrypted ? encryptText(jsonPayload) : jsonPayload;

      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const ext = encrypted ? 'gmsbak.enc' : 'gmsbak.json';
      const filename = `gyan-medical-backup-${stamp}.${ext}`;
      const filePath = path.join(getBackupDir(), filename);
      fs.writeFileSync(filePath, fileContent, 'utf8');
      const stats = fs.statSync(filePath);

      const [record] = await db
        .insert(backups)
        .values({
          filename,
          filePath,
          backupType,
          sizeBytes: stats.size,
          checksum,
          encrypted,
          verified: true,
          createdBy: req.authUser?.id,
        })
        .returning();

      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'BACKUP_CREATED',
        entityType: 'backup',
        entityId: record.id,
        details: { filename, sizeBytes: stats.size, encrypted },
        ipAddress: req.ip,
      });

      return reply.status(201).send({ backup: record });
    },
  );

  app.post(
    '/api/backups/:id/verify',
    { preHandler: requirePermission(db, 'backup:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const rows = await db.select().from(backups).where(eq(backups.id, id)).limit(1);
      const rec = rows[0];
      if (!rec) return reply.status(404).send({ error: 'Backup record not found' });
      if (!fs.existsSync(rec.filePath)) {
        return reply.status(404).send({ error: 'Backup file missing on disk' });
      }
      const raw = fs.readFileSync(rec.filePath, 'utf8');
      const plain = rec.encrypted ? decryptText(raw) : raw;
      const actualChecksum = crypto.createHash('sha256').update(plain).digest('hex');
      const valid = actualChecksum === rec.checksum;
      return { valid, checksum: actualChecksum };
    },
  );

  app.post(
    '/api/backups/:id/restore',
    { preHandler: requirePermission(db, 'backup:manage') },
    async (req, reply) => {
      const { id } = req.params as { id: string };
      const confirm = (req.body as { confirm?: boolean })?.confirm;
      if (!confirm) {
        return reply.status(400).send({ error: 'Explicit admin confirmation is required to restore' });
      }

      const rows = await db.select().from(backups).where(eq(backups.id, id)).limit(1);
      const rec = rows[0];
      if (!rec || !fs.existsSync(rec.filePath)) {
        return reply.status(404).send({ error: 'Backup file not found' });
      }

      const raw = fs.readFileSync(rec.filePath, 'utf8');
      const plain = rec.encrypted ? decryptText(raw) : raw;
      const actualChecksum = crypto.createHash('sha256').update(plain).digest('hex');
      if (actualChecksum !== rec.checksum) {
        return reply.status(400).send({ error: 'Backup integrity check failed (checksum mismatch)' });
      }

      // Step 2 of safe restore: Create a pre-restore safety backup first
      const preRestorePayload = await createSnapshotPayload(db);
      const preRestorePath = path.join(
        getBackupDir(),
        `pre-restore-safety-${Date.now()}.gmsbak.json`,
      );
      fs.writeFileSync(preRestorePath, preRestorePayload, 'utf8');

      const snapshot = JSON.parse(plain) as Record<string, unknown[]>;

      await db.transaction(async (tx) => {
        await tx.delete(financialTransactions);
        await tx.delete(expenses);
        await tx.delete(stockAdjustments);
        await tx.delete(stockMovements);
        await tx.delete(customerLedger);
        await tx.delete(salePayments);
        await tx.delete(saleItems);
        await tx.delete(sales);
        await tx.delete(supplierLedger);
        await tx.delete(purchasePayments);
        await tx.delete(purchaseItems);
        await tx.delete(batches);
        await tx.delete(purchases);
        await tx.delete(customers);
        await tx.delete(suppliers);
        await tx.delete(products);
        await tx.delete(manufacturers);
        await tx.delete(categories);
        await tx.delete(invoiceSequences);
        await tx.delete(googleBusinessSettings);
        await tx.delete(storeSettings);

        const restoreTable = async (table: unknown, rowsData: unknown[] | undefined) => {
          if (rowsData && rowsData.length > 0) {
            await tx.insert(table as never).values(rowsData as never);
          }
        };

        await restoreTable(storeSettings, snapshot.storeSettings);
        await restoreTable(googleBusinessSettings, snapshot.googleBusinessSettings);
        await restoreTable(invoiceSequences, snapshot.invoiceSequences);
        await restoreTable(categories, snapshot.categories);
        await restoreTable(manufacturers, snapshot.manufacturers);
        await restoreTable(products, snapshot.products);
        await restoreTable(suppliers, snapshot.suppliers);
        await restoreTable(customers, snapshot.customers);
        await restoreTable(purchases, snapshot.purchases);
        await restoreTable(batches, snapshot.batches);
        await restoreTable(purchaseItems, snapshot.purchaseItems);
        await restoreTable(purchasePayments, snapshot.purchasePayments);
        await restoreTable(supplierLedger, snapshot.supplierLedger);
        await restoreTable(sales, snapshot.sales);
        await restoreTable(saleItems, snapshot.saleItems);
        await restoreTable(salePayments, snapshot.salePayments);
        await restoreTable(customerLedger, snapshot.customerLedger);
        await restoreTable(stockMovements, snapshot.stockMovements);
        await restoreTable(stockAdjustments, snapshot.stockAdjustments);
        await restoreTable(expenses, snapshot.expenses);
        await restoreTable(financialTransactions, snapshot.financialTransactions);
      });

      await recordAuditLog(db, {
        userId: req.authUser?.id,
        username: req.authUser?.username,
        action: 'BACKUP_RESTORED',
        entityType: 'backup',
        entityId: id,
        details: { restoredFrom: rec.filename, preRestoreSafetyFile: preRestorePath },
        ipAddress: req.ip,
      });

      return { ok: true, restoredFrom: rec.filename, preRestoreSafetyFile: preRestorePath };
    },
  );
}
