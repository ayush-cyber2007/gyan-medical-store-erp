# GYAN MEDICAL STORE ERP — System Architecture

## 1. Business Identity & Location
- **Business Name**: GYAN MEDICAL STORE
- **Address**: Shop No. 51, Gurudwara Road, Nanakmatta, Uttarakhand, India
- **Primary Identity**: Existing Google Business Profile (configured via Admin Settings; never duplicated or fabricated).
- **Missing Details Policy**: Phone, WhatsApp, Email, GSTIN, Drug Licence, Postal Code, GPS Coordinates, Google Maps URL, and Review URL are left blank/unconfigured by default and managed through Admin Settings.

## 2. Deployment & Multi-Computer LAN Topology
- **Main Store Computer (Server)**:
  - Runs the Node.js + Fastify backend (`apps/server`) on LAN (default port `4000`).
  - Hosts the central PostgreSQL database (connects via `DATABASE_URL` to PostgreSQL, or uses embedded PGlite persisted to `./data/pgdata` for zero-config single-click startup).
  - Serves the compiled React PWA (`apps/web`) and handles WebSocket/SSE real-time sync.
  - Runs automated/manual PostgreSQL-compatible backups.
- **Client Devices**:
  - Windows Desktops & Laptops: Tauri desktop app (`apps/desktop`) or Chrome/Edge PWA.
  - Android Phones, iPhones, Android Tablets, iPads: Mobile-first responsive browser & installable PWA.
  - All devices communicate exclusively with the central Fastify API over LAN (no direct database port exposure).

## 3. Monorepo Structure
```
apps/
  server/          Fastify REST API, RBAC, WebSocket/SSE sync, Backup/Restore, Static PWA host
  web/             React + Vite + Tailwind CSS universal responsive UI + PWA
  desktop/         Tauri v2 Windows desktop wrapper & Windows launcher scripts
packages/
  shared/          Shared TypeScript types, constants, Nanakmatta default store identity
  validation/      Zod schemas for all API requests, GST/Non-GST rules, Google Business config
  database/        Drizzle ORM PostgreSQL schema, migrations, seeders, pg/pglite adapter
  business-logic/  Pure domain services: FEFO batch allocation, GST/Non-GST tax math, profit math
docs/
  architecture/    System architecture & database schema docs
  installation/    LAN setup, Windows server setup, & PWA installation guides
  backup/          Backup & disaster recovery manual
  user-manual/     Simple step-by-step manual for store owners & staff
```

## 4. Offline-First & Concurrency Guarantees
- **LAN vs Internet**: When internet is down but LAN is up, 100% of billing, purchase, inventory, reports, printing, and backup continue normally.
- **Client Disconnection**: Clients display a 4-state indicator:
  - **GREEN**: Connected to store server
  - **YELLOW**: Reconnecting
  - **RED**: Server unavailable
  - **BLUE**: Offline draft available
- **No Unvalidated Offline Financial Finalization**: Draft bills are preserved locally with idempotency keys, but stock deduction and invoice finalization occur exclusively inside a central PostgreSQL ACID transaction with row-level locking (`SELECT ... FOR UPDATE`) on batches.
- **Duplicate Prevention**: Every bill submission carries a client-generated `idempotencyKey` enforced by a unique database constraint on `sales.idempotency_key`.

## 5. Google Business Integration
- **Manual Configuration Fallback (Always Available)**: Google Business Profile Name, Maps URL, Directions URL, Review URL, Place ID, Location ID.
- **QR Code Generation**: Real scannable QR codes generated locally for UPI Payment and Google Review URLs, embedded on A4, 80mm, and 58mm invoices.
- **Official Google Business Profile API (Optional)**: OAuth 2.0 authorization code flow with secure token storage, disconnect, quota/error handling, and clear distinction between Google-sourced metrics and manually configured fields.
