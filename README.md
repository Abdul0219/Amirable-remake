# Amirable Hotel Management

An offline-first hotel management system for Amirable Hotel & Hospitality. The same React codebase runs in a browser and as a packaged Windows desktop application; data is stored on the local machine, so day-to-day operation does not require an internet connection.

## What it covers

- **Front desk** — Whitney Board room-status grid, check-in and check-out, guest profiles, folios and balances, charges, payments, room transfers, reservations, dirty/unavailable rooms, company accounts and city ledger.
- **Accounting** — chart of accounts, journal entries and general ledger, sales/shift/occupancy reports, night audit, guest checks and statements.
- **Operations** — point of sale with menu items, stock and stock movements, employees and payroll.
- **Administration** — first-run setup wizard, users and a role-permission matrix for Admin / Manager / Front Desk / Accountant, system settings, themes, file maintenance, JSON backup and CSV export, a SQLite schema viewer, and `.ics` bill export to the system calendar.
- **Controls & assurance** — sequential receipt numbering with an auditable void/refund trail, explicit end-of-shift cash reconciliation with variance tracking, an Admin-only audit-trail viewer, debt-aging filters on the City Ledger, restore previews that show per-section differences before applying a backup, and a visible offline queue when the shared server is unreachable.

Folio balances are recalculated on demand from the length of stay: room charge is `rate_per_night × nights`. For active folios, nights run to the later of the booked departure date and today (so extra nights bill automatically); checked-out folios are capped at departure. `rebillFolio()` is the single source of truth for settlement balances. Night Audit records immutable `nightAuditRuns` (date, actor, rooms, daily revenue) with per-date idempotency and reversal support — it reconciles balances rather than posting duplicate `ROOM` charges.

City Ledger tracks corporate accounts **and guest accounts** as a derived view of folios and receipts (`src/lib/cityLedger.ts`). Folios can be linked to a company at check-in (Bill To: Company) or assigned later from City Ledger. Each company's outstanding balance is the sum of its unpaid checked-out folios minus any unallocated receipts held as on-account credit. Bulk corporate receipts are allocated oldest-folio-first (FIFO) through `planReceiptAllocation()`, surplus becomes on-account credit for future check-ins, and every touched folio balance is refreshed through `rebillFolio()`. Outstanding folios can also be multi-selected and cleared in one action via `planBulkClear()` — either by recording a batch payment or, for Administrators only, writing off bad debt (`WRITE_OFF`, excluded from Shift Collections).

Guest accounts work the same way but resolve identity by name: `normalizeGuestKey()` collapses casing/spacing so the same person stays one account even when booked into several rooms. `getGuestSummaries()` groups a guest's folios across every room they occupy, and `planGuestReceiptAllocation()` spreads a single payment across all of those folios (FIFO, with the folio the cashier clicked prioritised first) while holding any surplus as on-account credit for the next stay. Duplicate guest profiles are detected at check-in (`src/lib/guests.ts`) and can be merged from the guest directory, which remaps every linked folio.

## Tech stack

| Layer | Technology |
| --- | --- |
| UI | React 19, TypeScript, Vite 6, Tailwind CSS 4, lucide-react |
| State | Zustand 5 (`dataStore`, `authStore`, `uiStore`, `syncStore`, `dialogStore`) |
| Reports / IO | Recharts, Papa Parse, html2pdf.js |
| Desktop | Tauri 2, Rust, bundled SQLite via `rusqlite`, NSIS installer |
| Tests | Node's built-in test runner with TypeScript type stripping |

## Requirements

- Node.js 22 LTS (required by the built-in `node:sqlite` shared server and `npm test`)
- For the desktop build only: Rust stable-msvc, Visual Studio C++ Build Tools, and the WebView2 fixed runtime already present in `src-tauri/`
- For the Android APK: GitHub Actions `build-apk.yml` (JDK 17 + Android SDK preinstalled on the runner)

## Getting started

```bash
npm install
npm run dev          # http://localhost:3000 (local workstation mode)
```

In local mode the app starts with a first-run setup wizard. No API keys or cloud services are required.

Other commands:

```bash
npm run lint           # TypeScript check (src + server), no emit
npm test               # unit + server API tests
npm run build          # production web bundle in dist/
npm run build:server   # bundles server/index.ts -> server-dist/index.cjs
npm run server         # shared LAN/online server on 0.0.0.0:4321
npm run server:admin -- admin 'StrongPass123'   # create server Admin account
npm run cap:sync       # sync built web app into the Capacitor Android project
npm run tauri:dev      # desktop app in development
npm run tauri:build    # Windows NSIS installer
```

`tauri.conf.json` is configured for the embedded WebView2 fixed runtime (v109) so the installer works offline on Windows 7 and newer. Rebuilding the desktop app requires the `src-tauri/Microsoft.WebView2.FixedVersionRuntime...` directory, which is intentionally kept out of Git. Detailed Windows build notes are in `skill.md` one directory above this repository.

## Data and persistence

`App.tsx` subscribes to the Zustand stores and persists roughly 18 keys through `src/lib/storage.ts`:

- **Browser mode** — values are written to prefixed browser local storage (`AmirableHM_`).
- **Desktop mode** — every save is also queued, batched and written to SQLite (`amirable.db` in the OS app-data directory) through Tauri commands `load_state`, `save_state` and `clear_state`. State is hydrated from SQLite on startup. `add_to_calendar` opens a generated `.ics` file in the system calendar app.
- **Shared server mode** — when a server URL is entered on the sign-in screen (or preset with `VITE_SERVER_URL` / `?server=`), `src/lib/transport.ts` routes hydration, saves, audit, backups, and restores to `server/` REST endpoints. All desktop PCs and Android devices use the same SQLite database. Saves carry a monotonic revision and stale writes return HTTP 409 instead of silently overwriting another device's work.

SQLite uses a single key/value table (`app_data`) plus an immutable `audit_log` table. The schema is versioned (`PRAGMA user_version`), writes use a transaction with `synchronous=FULL`, and startup refuses databases on network/mapped-drive paths. Backup and restore in the UI uses a versioned JSON envelope covering every state section, validates before applying, and creates an automatic pre-restore SQLite safety copy. The save indicator in the header reflects the sync store's last-saved timestamp or error.

## Deployment model

Two supported modes:

1. **Offline single-workstation** — one dedicated PC with a local SQLite database; `tauri-plugin-single-instance` prevents a second running copy, and network-shared database paths are blocked at startup. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) and [docs/ADMIN_RUNBOOK.md](docs/ADMIN_RUNBOOK.md).
2. **Shared network / online** — one always-on PC runs `server-dist/index.cjs` as the single source of truth. Desktop Tauri clients and the Capacitor Android APK connect over the hotel LAN; online access is provisioned with Tailscale, a Cloudflare Tunnel, or an HTTPS reverse proxy. Clients require the server (no offline write queue or merge). See [docs/NETWORK_SETUP.md](docs/NETWORK_SETUP.md) for the full setup guide.

## Project layout

```
src/
  App.tsx                 orchestration, navigation, persistence
  types.ts                domain models
  components/             screens, modals, boards
  store/                  Zustand stores
  lib/
    storage.ts            persistence, lookup lists, permissions
    saveQueue.ts          debounced atomic saves with retry backoff
    billing.ts            pure folio/night/currency calculations
    cityLedger.ts         guest & corporate balances, FIFO receipts, bulk clearance
    crypto.ts, auth.ts    password hashing, policy, lockout, permissions
    backup.ts, backupIO.ts  versioned backup validation, migration, restore
    audit.ts, auditIO.ts  immutable change-audit diffing and persistence
    transport.ts          shared-server REST client, URL/session config
    serverHydration.ts    applies authoritative server state to client stores
    calendar.ts, dialogs.ts, useFocusTrap.ts, useModalA11y.ts, logger.ts
  components/ErrorBoundary.tsx  render-crash safety net + diagnostic log export
server/
  index.ts                CLI entry point, admin bootstrap
  db.ts                   node:sqlite store, revision guard, backups, audit
  app.ts                  REST API + static frontend host
  auth.ts                 PBKDF2 login, HMAC sessions, lockout, legacy migration
src-tauri/
  src/lib.rs              Tauri commands and plugins
  src/db/mod.rs           SQLite key/value store, migrations, backups, audit log
  tauri.conf.json         desktop bundle configuration
  icons/                  app icons
android/                  Capacitor Android project (APK built in CI)
capacitor.config.ts       mobile app id, web assets, LAN cleartext allowance
tests/                    unit + server API tests
docs/DEPLOYMENT.md        single-workstation deployment policy
docs/ADMIN_RUNBOOK.md     install, backup, restore, update, go-live checklist
docs/NETWORK_SETUP.md     LAN server, online tunnel, APK distribution
e2e/hotel-flow.spec.ts    Playwright end-to-end flows (offline mode)
e2e/server-mode.spec.ts   Playwright two-device shared-server flow
```

## Notes

- Passwords are salted PBKDF2-SHA256 hashes; sessions are memory-only with a 30-minute idle timeout. Legacy plaintext accounts are migrated on first load.
- `npm test` covers billing, guest & corporate city ledger allocation/bulk clearance, guest duplicate detection & merge, receipt numbering/void/refund, shift reconciliation, offline pending-action queue, restore preview, auth, backup validation/migration, restore round-trip, audit diffing, save-queue retry, IDs, night audit runs, permission gating, and the shared-server REST API (95 cases); `npm run test:e2e` runs 15 Playwright browser flows covering setup/login, backup export/restore-preview round-trip, check-in→checkout, partial settlement, company and multi-room guest FIFO receipts, bulk clearance/write-off, night audit run/reversal, shortcuts, forms, theming, and two-device shared-server synchronization.
- `cargo` tests for the Rust layer run in GitHub Actions (`ci.yml`).
- A React error boundary, rotating local diagnostic log, and on-demand chunk loading (charts/PDF) protect uptime and keep the initial app shell small.
