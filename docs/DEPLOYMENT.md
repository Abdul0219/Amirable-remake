# Amirable HM — Deployment Policy (Phase 3 Decision)

> For the step-by-step install, backup, restore, update and go-live checklist, see [ADMIN_RUNBOOK.md](ADMIN_RUNBOOK.md).

## Decision: single-workstation, offline, one property

Amirable HM is deployed as a **single-workstation desktop application** on **one dedicated front-desk PC**, used by trusted staff of one property, with all data stored locally. This is an explicit architectural decision, not an accident of implementation.

### Why this model

- All application state lives in a single SQLite `app_data` key/value table (`amirable.db`), written through one debounced save queue. There is no server, no per-operation transaction boundary, and no merge/conflict resolution.
- Two installations pointed at the same database would silently overwrite each other (last writer wins), corrupting folios, charges, and payments.
- The app is designed for offline operation on Windows 7–11 with a bundled WebView2 runtime — no network dependency at the hotel.
- The target is a small single-property hotel with a single reception terminal.

### Hard rules (enforced or mandatory)

1. **One PC only.** Do not install on a second machine and restore the same backup to "share" data. Only one copy of the database is authoritative.
2. **Local drive only.** The database must reside on the PC's internal local disk. `Database::new` rejects UNC paths (`\\server\share`) and mapped network drives (checked via Win32 `GetDriveTypeW`) at startup.
3. **No network shares or cloud-sync folders.** Do not place `amirable.db` or the app-data folder on a shared drive, OneDrive, Dropbox, Google Drive, or any folder synced between machines — sync engines copy partial writes and cause divergence.
4. **One running instance.** `tauri-plugin-single-instance` allows only one process; launching a second copy focuses the existing window rather than opening a competing instance.
5. **Dedicated workstation.** Keep the PC accessed by authorised staff only. Sessions are memory-only and auto-sign-out after 30 minutes idle; lock the Windows desktop when unattended.

### What Phase 3 enforces in code

| Control | Location |
|---|---|
| Single running instance | `src-tauri/src/lib.rs` (`tauri_plugin_single_instance::init`) |
| Reject UNC & mapped network drive paths | `src-tauri/src/db/mod.rs` (`validate_local_path`, called in `Database::new`) |
| Atomic writes with rollback & durability | `src-tauri/src/db/mod.rs` (`PRAGMA synchronous=FULL`, `conn.transaction()`) |
| Automatic pre-restore safety backups | `src-tauri/src/db/mod.rs` (`backup_db_auto`, last 5 copies) |
| Immutable audit trail | `src-tauri/src/db/mod.rs` (`audit_log` table + triggers) |

## Operating procedure

### Backup schedule
- Export a **versioned JSON backup** (`Backup, Restore & Data Export → EXPORT COMPLETE BACKUP`) daily at close of business, and copy the file to an **external USB drive** kept off the PC.
- Desktop builds can also create a **native SQLite safety copy** from the same screen. Automatic pre-restore backups are written to `<app_data>/backups/` (rolling last 5).
- Keep at least 7 daily + 4 weekly backups on the external drive; rotate off-site periodically.

### Restore drill (do this before go-live, then quarterly)
1. Export a current backup.
2. Make a deliberate small change (e.g. add a test guest), then restore the backup.
3. Confirm the test change disappears and all 19 state sections (rooms, folios, charges, payments, inventory, payroll, GL, permissions, users, settings) are intact.
4. Confirm the automatic safety backup appears in `<app_data>/backups/` and that you are signed out (restored user list invalidates the session).

### Upgrading / reinstalling
- Always export a JSON backup before uninstalling or overwriting the app.
- Install the new build on the same local PC, sign in as Admin, and restore the backup if data was not preserved.
- Backups carry a `schemaVersion`; a backup from a newer build is rejected by older builds — upgrade the app first.

## When to move to multi-user (rewrite triggers)

Move to the multi-user server architecture **only if** one of these becomes a real requirement:

- Two or more terminals need concurrent, live access to the same folios (e.g. front desk + restaurant POS + accountant at the same time).
- Remote/mobile access from outside the front-desk PC is required.
- Centralised night audit must run while reception is still posting charges.
- Multi-property consolidation into one database.

That work is a **rewrite**, not a config change: a server API, normalised relational schema, per-request transactions, token-based authentication, optimistic concurrency, central night audit, and managed backups. Until then, the single-workstation model is the supported and safe configuration.
