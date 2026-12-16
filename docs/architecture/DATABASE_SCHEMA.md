# GYAN MEDICAL STORE ERP — Database Schema

PostgreSQL relational schema managed via Drizzle ORM (`packages/database/src/schema.ts`).

## Core Table Groups
1. **Identity & Access**: `users`, `roles`, `permissions`, `user_sessions`, `devices`, `audit_logs`
2. **Store & Google Business**: `store_settings`, `google_business_settings`, `application_settings`
3. **Catalog**: `categories`, `manufacturers`, `product_tax_profiles`, `products`
4. **Inventory & Batches**: `batches`, `stock_movements`, `stock_adjustments`
5. **Purchase & Suppliers**: `suppliers`, `purchases`, `purchase_items`, `purchase_payments`, `supplier_ledger`, `purchase_returns`, `purchase_return_items`
6. **Sales, Billing & Customers**: `customers`, `invoice_sequences`, `sales`, `sale_items`, `sale_payments`, `customer_ledger`, `sales_returns`, `sales_return_items`
7. **Accounting & Expenses**: `expense_categories`, `expenses`, `financial_transactions`
8. **Backups & Offline Sync**: `backups`, `offline_outbox`, `sync_conflicts`

## Integrity Rules
- **Row-level locking**: Sales deduct stock inside a PostgreSQL transaction using `SELECT ... FOR UPDATE` on `batches`.
- **FEFO**: Eligible batches (`available_quantity > 0 AND expiry_date > CURRENT_DATE`) are ordered by `expiry_date ASC, created_at ASC`.
- **Idempotency**: `sales.idempotency_key` has a `UNIQUE` constraint to prevent duplicate bills on retry/reconnection.
- **No Financial Deletion**: Invoices, purchases, and ledger entries are never deleted; cancellations and returns create explicit reversal entries.
