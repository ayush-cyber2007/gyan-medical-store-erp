# LAN & Multi-Computer Setup Guide

## 1. Main Store Computer Setup
1. Install Node.js (v20+).
2. (Optional for external PostgreSQL) Install PostgreSQL and set `DATABASE_URL=postgres://user:pass@localhost:5432/gyan_erp`. If omitted, the server runs embedded PostgreSQL (PGlite) stored in `./data/pgdata`.
3. Run `npm install` and `npm run build`.
4. Set a static local IP or DHCP reservation for the Main Computer on your shop router (e.g., `192.168.1.50`).
5. Allow TCP port `4000` in Windows Defender Firewall for Private/LAN networks (do NOT expose port `4000` or PostgreSQL port `5432` to the public internet).
6. Double-click `START_GYAN_ERP.bat` to start the server.

## 2. Client Computers & Mobile Devices
- Connect to the same shop Wi-Fi/LAN.
- Open `http://<MAIN_COMPUTER_IP>:4000` in Chrome, Edge, or Safari.
- **Important Distinction**:
  - **Internet Offline + LAN On**: All billing, stock, purchases, printing, and backups continue working 100% normally.
  - **Main Server Offline**: Clients show a RED "Server Offline" indicator and save bill drafts locally (BLUE indicator) without finalizing stock deductions until the server is back online.
