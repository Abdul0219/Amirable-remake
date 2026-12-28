# Amirable HM — Shared Network & Online Setup

This guide sets up **one authoritative server** that desktop PCs, Android devices, and (optionally) remote/online clients all share. There is no database sync or merge: every client reads and writes the same server database.

```
   Hotel LAN / Wi-Fi                            Optional internet (encrypted)
   ┌──────────────────────────────┐             ┌─────────────────────────────┐
   │ Reception PC (Tauri desktop) │──┐          │ Tailscale / Cloudflare      │
   │ Front desk PC / laptop       │──┼─────────▶│ Tunnel / HTTPS proxy        │
   │ Android phone / tablet (APK) │──┘          └──────────────┬──────────────┘
   └──────────────────────────────┘                            │
                    ▲                                         │
                    └──────────────┬──────────────────────────┘
                                   ▼
                  ┌─────────────────────────────────────────┐
                  │ Amirable HM Server (Node 22 + SQLite)   │
                  │  REST API, PBKDF2 auth, audit_log,       │
                  │  rolling backups, static web app         │
                  │  <data-dir>/amirable.db                  │
                  └─────────────────────────────────────────┘
```

## 0. Quick start: one-tick server on the server PC (Windows desktop installer)

The Windows desktop installer bundles the shared server (`server-src/index.cjs`) and a portable Node 22 runtime (`server-src/node.exe`), so **no separate Node.js installation or manual server configuration is needed**:

1. Install the desktop app on the ONE PC that will hold the hotel's records and keep it powered on.
2. Run the app for the first time and complete the 3-step setup wizard (Admin credentials → Hotel profile → Seed data).
3. On Step 3, tick **"This device is the server machine"** and click **Finish & Initialize System**.

What happens automatically:
- The app starts the bundled server as a detached background process listening on `0.0.0.0:4321`, with its database at `<app-data>/server-data/amirable.db` (typically `%APPDATA%\com.amirable.hotelmanagement\server-data\amirable.db`).
- The wizard's Admin account, hotel settings and optional seed data are bootstrapped into the server database once (`/api/bootstrap`, loopback-only, disabled as soon as any user exists).
- This PC signs in against `http://127.0.0.1:4321` immediately and shows the **LAN URL** (e.g. `http://192.168.1.10:4321`) in a toast. Give that URL to other PCs, tablets and phones on the hotel network (see §2).
- The installer adds an inbound firewall rule for TCP 4321 on the **Private** profile. If your IT policy blocks that, add it manually as in §2.
- **Do not tick the box on client computers** — on those PCs, leave it unticked and enter the server PC's LAN URL on the sign-in screen instead.

> **Upgrading an existing installation?** The wizard only runs on a fresh setup, so after installing the new release over an older one, click **"This device is the server machine"** in the **Shared Server Connection** box on the sign-in screen instead. It starts the same bundled server and copies this PC's existing users, settings and hotel data into the server database — no data loss, no manual Node.js setup. Then sign in with your existing username/password and give the displayed LAN URL to other devices.
>
> The server keeps running after you close the app window, but it does not register as a Windows service. If the server PC reboots, open the desktop app once to restart the server (or configure Task Scheduler with the bundled `node.exe` and `index.cjs` as in §1 for automatic boot start). For a dedicated always-on server PC without the desktop app, follow §1 below.

## 1. Prepare the server PC (always-on Windows machine)

1. Install **Node.js 22 LTS** (https://nodejs.org) on the PC that will stay powered on.
2. Copy the `dist/` (built web app) and `server-dist/` (bundled server) folders to e.g. `C:\AmirableServer\`.
3. Create the first Administrator account **once** (must be at least 8 characters with a letter and a number):

   ```bat
   cd C:\AmirableServer
   node server-dist\index.cjs --create-admin admin "StrongPass123"
   ```

4. Start the server:

   ```bat
   node server-dist\index.cjs --host 0.0.0.0 --port 4321 --data-dir C:\AmirableServer\data
   ```

   Options (or environment variables): `--port` / `AMIRABLE_PORT`, `--host` / `AMIRABLE_HOST`, `--data-dir` / `AMIRABLE_DATA_DIR`, `AMIRABLE_CORS_ORIGIN`.

5. To start it automatically at boot, create a Windows Task Scheduler task at logon running the command above with "Run whether user is logged on or not", or use a service wrapper such as NSSM. Keep the server PC awake (disable sleep).

> The database **must** live on a local NTFS drive. Do not point `--data-dir` at a UNC path, mapped network drive, OneDrive, Dropbox, or Google Drive folder — the server refuses network paths for the same data-loss reason as the desktop app.

## 2. Connect devices on the LAN

1. Find the server PC's LAN IP: `ipconfig` → **IPv4 Address** (e.g. `192.168.1.10`). Set a DHCP reservation or static IP for it so the address never changes.
2. Allow **TCP 4321 inbound** in Windows Firewall on the server PC, scoped to the **Private** network profile only.
3. On each desktop app / browser / Android APK:
   - Open **Shared Server Connection** on the sign-in screen.
   - Enter `http://192.168.1.10:4321` and tap **Connect**.
   - Sign in with a server user account (the Admin account created above, or accounts created under *Utilities → User Management*).
4. Alternative ways to preset the URL for kiosk/reception PCs:
   - Build with `VITE_SERVER_URL=http://192.168.1.10:4321 npm run build`, or
   - Open the app with `?server=http://192.168.1.10:4321` in the URL.

**First-time server setup is done on the server PC**, not in the client wizard. Client setups that run with a server URL configured skip the local first-run wizard.

## 3. Move existing data from the old single-PC install

1. On the old PC (local/offline mode): **Utilities → Backup, Restore & Data Export → Export Complete Backup (JSON)**. Copy `AmirableHM_Backup_YYYY-MM-DD.json`.
2. Start the server and create the Admin account as in step 1.
3. Connect a client in server mode, sign in as Admin, then **Import JSON Backup File** and choose that JSON. The server creates an automatic safety SQLite copy first, replaces all state atomically, and invalidates active sessions.
4. Sign in again. Legacy plaintext passwords (e.g. old `A.adam` accounts) are converted to salted PBKDF2 hashes on first server sign-in and the user is prompted to set a new password.
5. Spot-check rooms, folios, payments, company credit, permissions, and the immutable audit log (Admin only).

> A restore **replaces** server data. Always export a JSON backup of the current server first.

## 4. Provision online / remote access

Do **not** port-forward plain HTTP 4321 to the internet. Pick one encrypted option:

### Option A — Tailscale (simplest, recommended for a small hotel)
1. Install Tailscale on the server PC and on each remote device; sign in with the same tailnet.
2. Remote devices connect to `http://<server-tailscale-IP>:4321` — Tailscale's WireGuard mesh encrypts the traffic end to end, so no public port is opened and no TLS certificate is needed.
3. For tighter access, use Tailscale ACLs to restrict who can reach port 4321.

### Option B — Cloudflare Tunnel (gives an HTTPS URL, no open firewall ports)
1. Install `cloudflared` on the server PC and create a tunnel (quick tunnel for testing, or a named tunnel on your domain).
2. Point the tunnel at `http://127.0.0.1:4321` (e.g. `cloudflared tunnel --url http://127.0.0.1:4321`).
3. Enable **Cloudflare Access** (email/PIN or SSO) in front of the hostname so only staff can reach the sign-in screen.
4. Reconfigure the server with `--host 127.0.0.1` so it is only reachable through the tunnel, then enter the `https://...` URL in clients.

### Option C — Caddy / Nginx reverse proxy on a VPS or the hotel PC
1. Point a DNS record at the host and forward ports 80/443.
2. Example Caddyfile (automatic Let's Encrypt HTTPS):

   ```caddyfile
   hotel.example.com {
       reverse_proxy 127.0.0.1:4321
   }
   ```

3. Run the server with `--host 127.0.0.1` and set `AMIRABLE_CORS_ORIGIN=https://hotel.example.com`.
4. Change the default Admin password immediately and enforce strong passwords for all staff.

## 5. Android APK

The same React frontend is packaged with **Capacitor** into an installable Android APK. The APK does **not** contain a local database — it connects to the server URL entered on the sign-in screen (or a preset `VITE_SERVER_URL` build).

- Build the APK in GitHub Actions: run the **Build Android APK** workflow (`build-apk.yml`) and download the `Amirable-HM-Mobile-APK` artifact (`app-debug.apk`).
- Enable "Install unknown apps" on the Android device, install the APK, join the hotel Wi-Fi, connect to `http://<server-ip>:4321`, and sign in.
- The APK sets `usesCleartextTraffic="true"` so plain HTTP works on the private LAN. When connecting over the internet, always use an `https://` tunnel URL.
- The CI artifact is **debug-signed** and suitable for internal deployment. For public Play distribution, add a release keystore and sign a release build.

## 6. Backups, recovery & audit on the server

- **Automatic safety copies**: every JSON restore and every *Create Native SQLite Safety Copy* writes a consistent `VACUUM INTO` file to `<data-dir>/backups/amirable_pre_restore_*.db`, keeping the last 5.
- **Daily JSON backup** (Admin): *Utilities → Backup, Restore & Data Export → Export Complete Backup (JSON)*, or `GET /api/backup/download` with an Admin Bearer token. Copy it to a USB drive / off-site storage (7 daily + 4 weekly + monthly).
- **SQLite rollback**: stop the server, copy the newest `amirable_pre_restore_*.db` over `<data-dir>/amirable.db`, then restart. This also preserves the immutable `audit_log` (JSON backups contain application state only).
- **Audit trail**: append-only SQLite table with triggers blocking UPDATE/DELETE; Admin can read it through `/api/audit?limit=200`. Sign-ins, saves, backups, and restores are recorded.

## 7. Operating rules & troubleshooting

| Rule / symptom | Guidance |
|---|---|
| Server offline | Clients require the server (single source of truth); operations pause until it is back. Do not switch back to local mode and keep entering data — you would split the hotel's records. |
| "Another device saved newer data" (HTTP 409) | Another user/device saved first. Reload the page to pick up their changes, then re-apply your edit. Never force-overwrite. |
| Session expires after 30 minutes idle | Sign in again. Tokens slide on activity and are invalidated on server restore. |
| "Cannot reach server" | Check the server process, LAN IP, firewall rule TCP 4321, and that both devices are on the same network/VPN. |
| Wrong URL after DHCP change | Set a static IP/DHCP reservation on the server PC; update the connection URL on clients. |
| Too many failed logins | 5 failures lock that username for 15 minutes; an Admin can reset the password via *Utilities → User Management*. |
| Database schema error on startup | Server refuses databases created by a newer app version. Update the server build before starting. |
