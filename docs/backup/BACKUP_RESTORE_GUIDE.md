# Backup & Disaster Recovery Guide

## Creating Backups
1. Log in as **Admin**.
2. Go to **Settings > Backup & Restore**.
3. Click **Create Backup Now** (or **Create Encrypted Backup** for AES-256-GCM encryption).
4. Backups are saved to `./backups/` with a SHA-256 integrity checksum.
5. Copy `./backups/` regularly to an external USB drive.

## Restoring a Backup
1. Go to **Settings > Backup & Restore**.
2. Click **Restore** next to the desired backup and confirm.
3. The system automatically:
   - Verifies the SHA-256 checksum before touching live data.
   - Creates a `pre-restore-safety-*.gmsbak.json` backup of current data first.
   - Restores all tables inside an atomic database transaction.
