/**
 * Amirable HM shared LAN/online server entry point.
 *
 *   npm run build:server
 *   npm run server                       # listens on 0.0.0.0:4321 by default
 *   npm run server:admin -- admin 'StrongPass123'
 *
 * Environment:
 *   AMIRABLE_PORT, AMIRABLE_HOST, AMIRABLE_DATA_DIR, AMIRABLE_CORS_ORIGIN
 */
import path from 'node:path';
import { hashPassword, validatePasswordPolicy } from '../src/lib/crypto.ts';
import { ServerDatabase } from './db.ts';
import { createServer, SCHEDULED_BACKUP_HOURS } from './app.ts';
import { APP_VERSION, SCHEMA_VERSION } from '../src/lib/backup.ts';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const dataDir = path.resolve(arg('--data-dir') || process.env.AMIRABLE_DATA_DIR || path.join(process.cwd(), 'server-data'));
  const port = Number(arg('--port') || process.env.AMIRABLE_PORT || '4321');
  const host = arg('--host') || process.env.AMIRABLE_HOST || '0.0.0.0';
  const corsOrigin = process.env.AMIRABLE_CORS_ORIGIN || '';

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('Invalid port. Use --port 4321 or AMIRABLE_PORT.');
    process.exit(1);
  }

  const db = new ServerDatabase(dataDir);

  if (arg('--create-admin')) {
    const username = arg('--create-admin')!;
    const password = arg('--password') || process.env.AMIRABLE_ADMIN_PASSWORD || '';
    const policyError = validatePasswordPolicy(password);
    if (policyError) {
      console.error(`Admin password rejected: ${policyError}`);
      db.close();
      process.exit(1);
    }
    const state = db.loadAll();
    const users: any[] = Array.isArray(state.users) ? state.users as any[] : [];
    const passwordHash = await hashPassword(password);
    const existing = users.find(u => u.username === username);
    if (existing) {
      delete existing.password;
      existing.passwordHash = passwordHash;
      existing.role = 'Admin';
      existing.mustChangePassword = false;
      existing.active = true;
    } else {
      users.push({
        id: users.reduce((m, u) => Math.max(m, Number(u.id) || 0), 0) + 1,
        username,
        passwordHash,
        role: 'Admin',
        mustChangePassword: false,
        active: true
      });
    }
    const saved = db.saveAll({ ...state, users, firstRunCompleted: true } as any);
    if (!saved.ok) {
      console.error('Could not save admin user.');
      db.close();
      process.exit(1);
    }
    db.appendAudit({
      ts: new Date().toISOString(), actor: username,
      action: 'create_admin', entity: 'users',
      entityId: String((existing ?? users[users.length - 1]).id),
      before: null, after: null
    });
    console.log(`Admin user "${username}" ready in ${db.dbPath}`);
    db.close();
    process.exit(0);
  }

  // Scheduled rolling SQLite backups: run once at startup if stale or absent,
  // then hourly checks against the 6-hour rolling policy (last 5 copies kept).
  const backupIntervalMs = SCHEDULED_BACKUP_HOURS * 60 * 60 * 1000;
  const runScheduledBackup = () => {
    try {
      const files = db.listBackups();
      const latest = files[0] ? Date.parse(files[0].modifiedAt) : 0;
      if (!latest || Date.now() - latest >= backupIntervalMs) {
        const filePath = db.backupDbAuto();
        db.appendAudit({
          ts: new Date().toISOString(), actor: 'system',
          action: 'scheduled_backup', entity: 'backup', entityId: null, before: null, after: filePath
        });
        console.log(`  Scheduled backup: ${filePath}`);
      }
    } catch (e) {
      console.error('Scheduled backup failed:', e);
    }
  };
  runScheduledBackup();
  const backupTimer = setInterval(runScheduledBackup, 60 * 60 * 1000);
  backupTimer.unref?.();

  const server = createServer({ db, corsOrigin });
  server.listen(port, host, () => {
    console.log(`Amirable HM Server v${APP_VERSION} (schema ${SCHEMA_VERSION})`);
    console.log(`  Listening : http://${host}:${port}`);
    console.log(`  Data dir  : ${dataDir}`);
    console.log(`  Database  : ${db.dbPath}`);
    const users = db.loadAll().users;
    if (!Array.isArray(users) || !users.some((u: any) => u?.role === 'Admin')) {
      console.log('  NOTE: No admin account yet. Run: npm run server:admin -- admin "StrongPass123"');
    }
    console.log('  Clients connect using this URL (LAN IP or HTTPS tunnel URL).');
  });

  function shutdown(): void {
    clearInterval(backupTimer);
    server.close(() => {
      db.close();
      process.exit(0);
    });
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch(e => {
  console.error('Failed to start Amirable HM Server:', e);
  process.exit(1);
});
