# PWA Installation Guide (Android, iOS & Windows)

1. **HTTPS Note for LAN Service Workers**: Modern browsers require HTTPS (or `localhost`) for full Service Worker offline caching. For LAN devices (`http://192.168.x.x:4000`), either:
   - Configure a locally trusted HTTPS certificate (e.g., `mkcert` + reverse proxy like Caddy/Nginx), OR
   - On Chrome/Edge desktop/Android, use "Create Shortcut / Install App" or Edge `--app=http://<IP>:4000`.
2. **Android (Chrome)**: Open the store URL -> Menu (`⋮`) -> **Add to Home screen / Install app**.
3. **iPhone / iPad (Safari)**: Open the store URL -> **Share** icon -> **Add to Home Screen**.
4. **Windows (Edge / Chrome)**: Click the **Install** icon in the address bar, or run `START_GYAN_ERP.bat`.
