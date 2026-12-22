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

SQLite uses a single key/value table (`app_data`). Backup and restore in the UI operates on the JSON state, so it works in both modes. The save indicator in the header reflects the sync store's last-saved timestamp or error.

## Project layout

```
src/
  App.tsx                 orchestration, navigation, persistence
  types.ts                domain models
  components/             screens, modals, boards
  store/                  Zustand stores
  lib/
    storage.ts            persistence, lookup lists, permissions
    billing.ts            pure folio/night/currency calculations
    calendar.ts, dialogs.ts, useFocusTrap.ts, useModalA11y.ts
src-tauri/
  src/lib.rs              Tauri commands and plugins
  src/db/mod.rs           SQLite key/value store
  tauri.conf.json         desktop bundle configuration
  icons/                  app icons
tests/billing.test.ts     billing unit tests
```

## Notes

- Passwords are stored in local state, not hashed — treat this as a single-machine operational tool, not a multi-user server application.
- There is no automated UI test suite; the billing calculations are covered by `npm test`.
