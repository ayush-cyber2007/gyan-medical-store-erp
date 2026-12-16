<div align="center">

# 🏥 GYAN MEDICAL STORE ERP
### Offline-First, Multi-Device, AI-Powered Pharmacy Operating System

**Shop No. 51, Gurudwara Road, Nanakmatta, Uttarakhand, India**

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Fastify](https://img.shields.io/badge/Fastify-5-000000?style=for-the-badge&logo=fastify&logoColor=white)](https://fastify.dev/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle%20ORM-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://orm.drizzle.team/)
[![TailwindCSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![PWA](https://img.shields.io/badge/PWA-Installable-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white)](https://web.dev/progressive-web-apps/)

</div>

---

## 📸 Real Application Screenshots

| Command Center Dashboard | High-Speed POS Billing (FEFO & GST) |
| :---: | :---: |
| ![Dashboard](docs/images/dashboard.png) | ![POS Billing](docs/images/pos-billing.png) |

| Owner & Staff Sign-In | Customer Super App & Digital Catalogue |
| :---: | :---: |
| ![Login](docs/images/login.png) | ![Customer Portal](docs/images/customer-portal.png) |

---

## ✨ Key Capabilities

### 1. Owner-Friendly Simple Mode & Universal Multi-Device UI
- **Simple Mode (हिंदी + English)** toggle designed so non-technical store owners can operate daily billing, stock, and Udhar effortlessly.
- **Desktop, Laptop, Tablet & Mobile** responsive layouts with bottom navigation on mobile and keyboard shortcuts (`F1` Billing, `F2` Stock) on desktop.
- **Installable PWA** + one-click Windows launcher (`START_GYAN_ERP.bat`) + Tauri v2 desktop scaffold.
- **Real-Time LAN Sync** via WebSockets & SSE with 4-state connection health indicator (Connected / Reconnecting / Offline / Draft Saved).

### 2. Core Pharmacy ERP & Financial Integrity
- **Batch-Wise FEFO Inventory**: Automatic earliest-expiry batch allocation, strict expired-batch sale blocking, and `SELECT ... FOR UPDATE` row-level locking to prevent overselling across simultaneous counters.
- **GST & Non-GST Billing**: Separate invoice sequences, CGST/SGST/IGST extraction, split payments (Cash / UPI / Card / Credit Udhar), Hold/Resume bills, idempotency keys (zero duplicate bills), and Sales/Purchase returns.
- **Thermal & A4 Printing + WhatsApp**: A4, 80mm, and 58mm receipts with real generated **UPI Payment QR** & **Google Review QR**, plus `wa.me` WhatsApp bill & Udhar reminder sharing.
- **Accounting & Audit Center**: Cashbook, daily Cash Register (Opening/Closing/Discrepancy), Expenses, Profit & Tax reports, and automated Stock/Ledger integrity checks.
- **SHA-256 Verified Backups**: Manual & AES-256-GCM encrypted backups with pre-restore safety snapshots.

### 3. Medicine Auto-Fill, Camera OCR & Voice Control
- **Medicine Reference Auto-Fill**: Offline + optional NIH RxTerms lookup covering **Allopathic, Generic, Ethical, Ayurvedic, Homeopathic, OTC, and P&G Healthcare** medicines—auto-filling Salt Composition, Generic Name, Brand, Manufacturer, Category, Pack Size, and GST %.
- **Universal AI Camera Scanner**: Live webcam/mobile Barcode & QR decoding (`@zxing/library`) + local offline OCR (`tesseract.js`) for medicine boxes, strips, and supplier invoices.
- **Hindi / Hinglish / English Voice Assistant**: Voice navigation, voice medicine/customer/supplier search, voice billing, and Hands-Free Shopkeeper Mode.

### 4. Customer Super App & Wholesale Trade Network
- **Customer Portal (`/portal`)**: Isolated customer accounts, Digital Membership Card with opaque QR, online order/reservation requests with mandatory Rx review, Loyalty Points ledger, Support Tickets, and Feedback.
- **Google Business Profile Integration**: Connects to the existing **GYAN MEDICAL STORE** Google listing with Maps, Directions, Review URL, QR generator, and optional OAuth 2.0 insights.
- **Pharmaceutical Trade Network**: Verified Wholesale Marketplace, Multi-Wholesaler Total Landed Cost Comparison, Purchase Orders, Salesman Field Force check-in/out, Multi-Branch readiness, and Global Search.

---

## 🛠️ Tech Stack & Monorepo Structure

```text
apps/
  server/          Fastify 5 REST API, RBAC, WebSocket/SSE sync, Backup/Restore
  web/             React 19 + Vite + Tailwind CSS v4 + PWA + Tesseract OCR + ZXing
  desktop/         Tauri v2 Windows desktop wrapper
packages/
  shared/          Shared types, RBAC permissions, Nanakmatta store identity
  validation/      Zod schemas
  database/        PostgreSQL Drizzle ORM schema, migrations, PGlite/pg adapter, reference catalog
  business-logic/  Pure FEFO, GST/Non-GST math, landed cost & expiry logic (unit tested)
docs/
  architecture/    System architecture & database schema
  installation/    LAN & PWA setup guides
  backup/          Backup & disaster recovery guide
  user-manual/     Simple Hindi/English user manual
```

---

## 🚀 Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Build all packages, server & web frontend
npm run build

# 3. Run typechecks & automated unit + integration tests
npm run typecheck
npm test

# 4. Start the central server (runs embedded PostgreSQL/PGlite automatically, or set DATABASE_URL)
npm start
```

- **Staff / Owner ERP**: `http://localhost:4000` (Default Admin: `admin` / `Gyan@2026`)
- **Customer Portal**: `http://localhost:4000/portal`
- **One-Click Windows Launcher**: Double-click `START_GYAN_ERP.bat`

---

<div align="center">
Built with ❤️ for <strong>GYAN MEDICAL STORE</strong> — Shop No. 51, Gurudwara Road, Nanakmatta, Uttarakhand, India
</div>
