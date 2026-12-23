# Amirable Hotel Management

An offline-first hotel management system for Amirable Hotel & Hospitality. The same React codebase runs in a browser and as a packaged Windows desktop application; data is stored on the local machine, so day-to-day operation does not require an internet connection.

## What it covers

- **Front desk** — Whitney Board room-status grid, check-in and check-out, guest profiles, folios and balances, charges, payments, room transfers, reservations, dirty/unavailable rooms, company accounts and city ledger.
- **Accounting** — chart of accounts, journal entries and general ledger, sales/shift/occupancy reports, night audit, guest checks and statements.
- **Operations** — point of sale with menu items, stock and stock movements, employees and payroll.
- **Administration** — first-run setup wizard, users and a role-permission matrix for Admin / Manager / Front Desk / Accountant, system settings, themes, file maintenance, JSON backup and CSV export, a SQLite schema viewer, and `.ics` bill export to the system calendar.

Folio balances are recalculated on demand from the length of stay: room charge is `rate_per_night × nights`, where nights run to the later of the booked departure date and today. Extra nights are therefore billed automatically, and ROOM-type charges posted by the night audit are excluded from the extra-charge total.

## Tech stack

| Layer | Technology |
| --- | --- |
| UI | React 19, TypeScript, Vite 6, Tailwind CSS 4, lucide-react |
| State | Zustand 5 (`dataStore`, `authStore`, `uiStore`, `syncStore`, `dialogStore`) |
| Reports / IO | Recharts, Papa Parse, html2pdf.js |
| Desktop | Tauri 2, Rust, bundled SQLite via `rusqlite`, NSIS installer |
| Tests | Node's built-in test runner with TypeScript type stripping |

## Requirements

- Node.js 20+ (Node 22 recommended for `npm test`)
- For the desktop build only: Rust stable-msvc, Visual Studio C++ Build Tools, and the WebView2 fixed runtime already present in `src-tauri/`

## Getting started

```bash
npm install
npm run dev          # http://localhost:3000
```

The app starts with a first-run setup wizard. No API keys or cloud services are required.

Other commands:

```bash
npm run lint         # TypeScript check, no emit
npm test             # billing calculation tests
npm run build        # production web bundle in dist/
npm run tauri:dev    # desktop app in development
npm run tauri:build  # Windows NSIS installer
```

`tauri.conf.json` is configured for the embedded WebView2 fixed runtime (v109) so the installer works offline on Windows 7 and newer. Rebuilding the desktop app requires the `src-tauri/Microsoft.WebView2.FixedVersionRuntime...` directory, which is intentionally kept out of Git. Detailed Windows build notes are in `skill.md` one directory above this repository.

## Data and persistence

`App.tsx` subscribes to the Zustand stores and persists roughly 18 keys through `src/lib/storage.ts`:

- **Browser mode** — values are written to prefixed browser local storage (`AmirableHM_`).
- **Desktop mode** — every save is also queued, batched and written to SQLite (`amirable.db` in the OS app-data directory) through Tauri commands `load_state`, `save_state` and `clear_state`. State is hydrated from SQLite on startup. `add_to_calendar` opens a generated `.ics` file in the system calendar app.

SQLite uses a single key/value table (`app_data`) plus an immutable `audit_log` table. The schema is versioned (`PRAGMA user_version`), writes use a transaction with `synchronous=FULL`, and startup refuses databases on network/mapped-drive paths. Backup and restore in the UI uses a versioned JSON envelope covering every state section, validates before applying, and creates an automatic pre-restore SQLite safety copy. The save indicator in the header reflects the sync store's last-saved timestamp or error.

## Deployment model

Single-workstation, offline, one property. One dedicated PC with a local database; `tauri-plugin-single-instance` prevents a second running copy, and network-shared database paths are blocked at startup. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for the decision rationale and [docs/ADMIN_RUNBOOK.md](docs/ADMIN_RUNBOOK.md) for installation, backup schedule, restore drill, offline updates, diagnostics, and the two-week parallel-run sign-off.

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
    crypto.ts, auth.ts    password hashing, policy, lockout, permissions
    backup.ts, backupIO.ts  versioned backup validation, migration, restore
    audit.ts, auditIO.ts  immutable change-audit diffing and persistence
    calendar.ts, dialogs.ts, useFocusTrap.ts, useModalA11y.ts, logger.ts
  components/ErrorBoundary.tsx  render-crash safety net + diagnostic log export
src-tauri/
  src/lib.rs              Tauri commands and plugins
  src/db/mod.rs           SQLite key/value store, migrations, backups, audit log
  tauri.conf.json         desktop bundle configuration
  icons/                  app icons
tests/                    unit tests (billing, auth, backup, audit, saveQueue)
docs/DEPLOYMENT.md        single-workstation deployment policy
docs/ADMIN_RUNBOOK.md     install, backup, restore, update, go-live checklist
e2e/hotel-flow.spec.ts    Playwright end-to-end flows
```

## Notes

- Passwords are salted PBKDF2-SHA256 hashes; sessions are memory-only with a 30-minute idle timeout. Legacy plaintext accounts are migrated on first load.
- `npm test` covers billing, auth, backup validation/migration, restore round-trip, audit diffing, and save-queue retry (36 cases); `npm run test:e2e` runs 4 Playwright browser flows covering setup/login, backup/restore, check-in→checkout, and night audit.
- `cargo` tests for the Rust layer run in GitHub Actions (`ci.yml`).
- A React error boundary, rotating local diagnostic log, and on-demand chunk loading (charts/PDF) protect uptime and keep the initial app shell small.
