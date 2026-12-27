# Amirable HM — Administrator Runbook

Companion to [DEPLOYMENT.md](DEPLOYMENT.md). This is the operational guide for installing, backing up, updating, and handing over Amirable HM on its single dedicated workstation.

## 1. Pre-install checklist

- Dedicated Windows 7/8/10/11 PC with a **local internal drive** (no UNC share, no mapped network drive, no OneDrive/Dropbox/Google Drive folder).
- The installer bundles the fixed WebView2 runtime (v109), so no internet connection is needed to install or run.
- Decide the **Admin username and strong password** before first launch (min 8 chars, letters + numbers, at least 3 distinct characters). Do not use a demo password.
- Have an external USB drive ready for daily backups.

## 2. Install

1. Run `Amirable Hotel Management_<version>.exe` (NSIS, current-user install).
2. Launch **Amirable Hotel Management** from the Start Menu folder *Amirable Hotel Management*.
3. Complete the 3-step first-run wizard: Admin account → Hotel profile → finish (enable *Pre-load Standard Categories & Demonstration Inventory* for a new hotel; uncheck for a blank database).
4. Sign out, then sign back in with the Admin credentials to confirm password hashing and login work.

## 3. Daily operating procedure

- Keep the Windows workstation locked when the front desk is unattended. Sessions auto-sign-out after 30 minutes idle.
- At **close of business every day**:
  1. Open *Utilities → Backup & Restore (JSON/CSV)*.
  2. Click **EXPORT COMPLETE BACKUP (JSON)** and copy the downloaded `AmirableHM_Backup_YYYY-MM-DD.json` to the external USB drive.
  3. Optionally click **CREATE NATIVE SQLITE SAFETY COPY** for an additional raw database snapshot.
- Keep 7 daily + 4 weekly backups on the USB drive; store one monthly copy off-site.

## 4. Restore procedure (and mandatory drill)

**Before go-live and once per quarter, perform a restore drill on a disposable copy or before real data is entered.**

1. Export a current backup first (so you can always go back).
2. In *Utilities → Backup & Restore*, click **IMPORT JSON BACKUP FILE** and choose the backup.
3. Review the confirmation dialog and click **Restore backup**.
4. The app automatically creates a rolling SQLite safety copy in `<app_data>/backups/` (last 5) before applying any change.
5. Confirm the toast reports all **19 sections** restored, the hotel name in the header updates, and you are signed out (restored user list invalidates the current session).
6. Sign back in and spot-check: a guest folio, charges, payments, room statuses, and role permissions.

If a restore produces bad data, copy the newest `amirable_pre_restore_*.db` from `<app_data>/backups/` back over `amirable.db` with the app closed, then relaunch.

## 5. Updating offline

Amirable HM does **not** use signed auto-updates; updates are installed manually from a verified installer file.

1. Export a JSON backup to the USB drive.
2. Close the app completely.
3. Run the new NSIS installer (current-user install) over the existing installation. Your SQLite data in `<app_data>` is preserved.
4. Launch, sign in, and verify key data. **Upgrading from the old pre-hardening build:** legacy plaintext passwords are converted to salted PBKDF2 hashes on first load; sign in with your existing username/password, then set a new strong password (8+ chars, letter + number) when prompted. If anything is wrong, restore the step-1 JSON backup.
5. Backups carry a `schemaVersion`: a newer build can read older backups (migrating them), but an older build will refuse a newer backup — update the app before restoring in that case.

## 6. Diagnostics and troubleshooting

| Symptom | Action |
|---|---|
| App shows "Something went wrong" | Click **RELOAD APPLICATION**. If it repeats, click **DOWNLOAD DIAGNOSTIC LOG** and export a JSON backup before any further steps. |
| "Could not write to the SQLite database" | Check free disk space and that the app-data folder is on a writable local drive. Saves retry automatically 4 times with backoff; if the error persists, export a JSON backup immediately. |
| Startup refuses to open / network-path error | The database is on a UNC or mapped network drive. Move the install/data to a local drive — see DEPLOYMENT.md. |
| Cannot sign in | Check Caps Lock; after 5 failed attempts the account locks for 15 minutes. On the sign-in screen click **Trouble signing in? Diagnostics & local recovery** to see the storage status, loaded accounts, password-hash type, and lock state. If no Admin can sign in, use **Local Administrator Password Recovery** there to set a new strong password for an Admin account (clears lockout, preserves all hotel data). Once signed in, an Admin can also reset other users in *Utilities → User Management*. |
| Second window will not open | By design — single-instance policy focuses the existing window. |

Diagnostic logs rotate at 500 entries in browser localStorage (`AmirableHM_appLog`) and can be downloaded from *Utilities → About Amirable HM → Download Diagnostic Log*, or from the error boundary screen.

## 7. Audit trail

Every financial and user change (folios, charges, payments, journal entries, users, settings, permissions, night audit runs) is appended to the SQLite `audit_log` table with actor, action, entity, before/after JSON, and timestamp. Password fields are redacted. SQLite triggers block `UPDATE` and `DELETE` on this table. Night audits are additionally tracked in `nightAuditRuns`: one POSTED run per audit date, with reversal recorded as `REVERSED` rather than deleted. Preserve the database file — it is the system's financial audit record.

If the header shows **Save error — click for recovery**, click it to retry the pending SQLite save or to download an emergency JSON backup before closing the app. Error notifications stay on screen until dismissed.

## 8. Two-week parallel-run sign-off

Before fully replacing the paper process, run both in parallel for two weeks and tick each item:

- [ ] Daily JSON backups copied to external drive and at least one restore drill succeeded.
- [ ] Night audit totals match the manual day-end sheet each day.
- [ ] Check-in / charge / payment / checkout balances reconcile with paper folios.
- [ ] Role permissions verified for Admin, Manager, Front Desk, and Accountant.
- [ ] Lockout, idle timeout, and password-change flows tested.
- [ ] Clean install verified on a fresh Windows machine with no internet.
- [ ] Admin and front-desk staff trained on backup and diagnostic-log export.

Sign-off: ____________________  Date: ____________
