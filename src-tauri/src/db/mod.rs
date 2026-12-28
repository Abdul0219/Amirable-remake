use rusqlite::{Connection, Result, params};
use std::sync::Mutex;
use std::path::{Path, PathBuf};

/// On-disk schema version, stored in SQLite's PRAGMA user_version.
/// Bump this when a migration is required for existing databases.
pub const SCHEMA_VERSION: i64 = 1;

/// Win32 GetDriveTypeW returns DRIVE_REMOTE (4) for mapped network drives.
#[cfg(windows)]
fn is_mapped_network_drive(path: &Path) -> bool {
    use std::os::windows::ffi::OsStrExt;
    extern "system" {
        fn GetDriveTypeW(lp_root_path_name: *const u16) -> u32;
    }
    let wide: Vec<u16> = path.as_os_str().encode_wide().collect();
    // Expect a drive-letter path such as "Z:\..." -> "Z:\0"
    if wide.len() >= 2 && wide[1] == b':' as u16 {
        let root = [wide[0], wide[1], b'\\' as u16, 0u16];
        // SAFETY: root is a null-terminated UTF-16 drive root string.
        unsafe { GetDriveTypeW(root.as_ptr()) == 4 }
    } else {
        false
    }
}

#[cfg(not(windows))]
fn is_mapped_network_drive(_path: &Path) -> bool {
    false
}

/// Single-workstation policy: refuse to host the database on UNC paths or
/// mapped network drives. Concurrent access to one SQLite file over a network
/// share causes silent last-writer-wins data loss; Phase 3 explicitly rules it out.
pub fn validate_local_path(path: &Path) -> Result<()> {
    let raw = path.to_string_lossy();
    let unc = raw.starts_with(r"\\") || raw.starts_with("//");
    // Extended-length local paths ("\\?\C:\...") are fine; only "\\?\UNC\..." is not.
    let extended_local = raw.starts_with(r"\\?\") && !raw.starts_with(r"\\?\UNC\");
    if (unc && !extended_local) || is_mapped_network_drive(path) {
        return Err(rusqlite::Error::InvalidParameterName(
            "Amirable HM must run from a local drive. Network-shared or mapped-drive locations are not supported because they risk data loss."
                .to_string(),
        ));
    }
    Ok(())
}

pub struct Database {
    pub conn: Mutex<Connection>,
    pub app_data_dir: PathBuf,
}

impl Database {
    pub fn new(app_data_dir: PathBuf) -> Result<Self> {
        validate_local_path(&app_data_dir)?;
        std::fs::create_dir_all(&app_data_dir).ok();
        let db_path = app_data_dir.join("amirable.db");

        let conn = Connection::open(&db_path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;
             PRAGMA synchronous = FULL;
             CREATE TABLE IF NOT EXISTS app_data (
                 key   TEXT PRIMARY KEY,
                 value TEXT NOT NULL
             );
             CREATE TABLE IF NOT EXISTS audit_log (
                 id        INTEGER PRIMARY KEY AUTOINCREMENT,
                 ts        TEXT NOT NULL,
                 actor     TEXT NOT NULL,
                 action    TEXT NOT NULL,
                 entity    TEXT NOT NULL,
                 entity_id TEXT,
                 before    TEXT,
                 after     TEXT
             );
             CREATE INDEX IF NOT EXISTS idx_audit_log_ts ON audit_log(ts);
             CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log(entity, entity_id);
             CREATE TRIGGER IF NOT EXISTS audit_log_no_update
                 BEFORE UPDATE ON audit_log
                 BEGIN SELECT RAISE(ABORT, 'audit_log is immutable'); END;
             CREATE TRIGGER IF NOT EXISTS audit_log_no_delete
                 BEFORE DELETE ON audit_log
                 BEGIN SELECT RAISE(ABORT, 'audit_log is immutable'); END;"
        )?;
        Self::migrate(&conn)?;

        Ok(Database { conn: Mutex::new(conn), app_data_dir })
    }

    /// Apply ordered migrations based on PRAGMA user_version.
    /// Refuses to open a database created by a newer version of the app.
    fn migrate(conn: &Connection) -> Result<()> {
        let version: i64 = conn.pragma_query_value(None, "user_version", |row| row.get(0))?;
        if version > SCHEMA_VERSION {
            return Err(rusqlite::Error::InvalidParameterName(format!(
                "database schema version {} is newer than supported version {}",
                version, SCHEMA_VERSION
            )));
        }
        // Future migrations go here, e.g.:
        // if version < 2 { conn.execute_batch("ALTER TABLE ...")?; }
        if version < SCHEMA_VERSION {
            conn.pragma_update(None, "user_version", SCHEMA_VERSION)?;
        }
        Ok(())
    }

    /// Load all key-value pairs as a JSON object string.
    pub fn load_all(&self) -> Result<String> {
        let conn = self.conn.lock().map_err(|e| {
            rusqlite::Error::InvalidParameterName(e.to_string())
        })?;
        let mut stmt = conn.prepare("SELECT key, value FROM app_data")?;
        let rows = stmt.query_map([], |row| {
            let key: String = row.get(0)?;
            let value: String = row.get(1)?;
            Ok((key, value))
        })?;

        let mut map = serde_json::Map::new();
        for row in rows {
            let (key, value) = row?;
            // Try to parse stored value as JSON, otherwise use string
            if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&value) {
                map.insert(key, parsed);
            } else {
                map.insert(key, serde_json::Value::String(value));
            }
        }
        serde_json::to_string(&serde_json::Value::Object(map))
            .map_err(|e| rusqlite::Error::InvalidParameterName(e.to_string()))
    }

    /// Save a JSON object — upserts each key-value pair inside one transaction.
    /// rusqlite::Transaction rolls back automatically on drop if commit is not reached,
    /// so a partial failure can never leave app_data half-written.
    pub fn save_all(&self, json_str: &str) -> Result<()> {
        let parsed: serde_json::Value = serde_json::from_str(json_str)
            .map_err(|e| rusqlite::Error::InvalidParameterName(e.to_string()))?;

        let obj = parsed.as_object().ok_or_else(|| {
            rusqlite::Error::InvalidParameterName("expected JSON object".to_string())
        })?;

        let mut conn = self.conn.lock().map_err(|e| {
            rusqlite::Error::InvalidParameterName(e.to_string())
        })?;

        let tx = conn.transaction()?;
        {
            let mut stmt = tx.prepare(
                "INSERT INTO app_data (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value"
            )?;
            for (key, value) in obj {
                let value_str = serde_json::to_string(value)
                    .unwrap_or_else(|_| value.to_string());
                stmt.execute(params![key, value_str])?;
            }
        }
        tx.commit()?;
        Ok(())
    }

    /// Clear all application data (for reset). Audit history is preserved.
    pub fn clear(&self) -> Result<()> {
        let conn = self.conn.lock().map_err(|e| {
            rusqlite::Error::InvalidParameterName(e.to_string())
        })?;
        conn.execute_batch("DELETE FROM app_data")?;
        Ok(())
    }

    /// Create a consistent, self-contained SQLite backup using VACUUM INTO.
    /// The destination file must not already exist.
    pub fn backup_db(&self, dest: &str) -> Result<()> {
        let conn = self.conn.lock().map_err(|e| {
            rusqlite::Error::InvalidParameterName(e.to_string())
        })?;
        if let Some(parent) = std::path::Path::new(dest).parent() {
            std::fs::create_dir_all(parent).ok();
        }
        let _ = std::fs::remove_file(dest);
        conn.execute("VACUUM INTO ?1", params![dest])?;
        Ok(())
    }

    /// Automatic safety backup into <app_data_dir>/backups, keeping the last 5.
    /// Called before a restore so a bad backup can always be rolled back.
    pub fn backup_db_auto(&self) -> Result<String> {
        let backups_dir = self.app_data_dir.join("backups");
        std::fs::create_dir_all(&backups_dir).ok();
        let stamp = chrono::Local::now().format("%Y%m%d_%H%M%S_%3f").to_string();
        let dest = backups_dir.join(format!("amirable_pre_restore_{}.db", stamp));
        let dest_str = dest.to_string_lossy().to_string();
        self.backup_db(&dest_str)?;

        // Rotation is best-effort: never fail a restore's safety backup just
        // because the backup directory cannot be enumerated.
        let Ok(entries) = std::fs::read_dir(&backups_dir) else {
            return Ok(dest_str);
        };
        let mut files: Vec<_> = entries
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().starts_with("amirable_pre_restore_"))
            .collect();
        files.sort_by_key(|e| e.file_name());
        while files.len() > 5 {
            if let Some(old) = files.first() {
                let _ = std::fs::remove_file(old.path());
            }
            files.remove(0);
        }
        Ok(dest_str)
    }

    /// Inspect <app_data_dir>/backups for scheduled-backup status.
    pub fn list_backups(&self) -> Vec<serde_json::Value> {
        let backups_dir = self.app_data_dir.join("backups");
        let Ok(entries) = std::fs::read_dir(&backups_dir) else {
            return Vec::new();
        };
        let mut files: Vec<serde_json::Value> = entries
            .filter_map(|e| e.ok())
            .filter(|e| {
                let name = e.file_name().to_string_lossy().to_string();
                name.starts_with("amirable_") && name.ends_with(".db")
            })
            .filter_map(|e| {
                let meta = e.metadata().ok()?;
                let modified = meta.modified().ok()?
                    .duration_since(std::time::UNIX_EPOCH).ok()?.as_secs();
                let dt = chrono::DateTime::<chrono::Utc>::from_timestamp(modified as i64, 0)?;
                Some(serde_json::json!({
                    "name": e.file_name().to_string_lossy().to_string(),
                    "size": meta.len(),
                    "modifiedAt": dt.to_rfc3339()
                }))
            })
            .collect();
        files.sort_by(|a, b| b["modifiedAt"].as_str().cmp(&a["modifiedAt"].as_str()));
        files.truncate(5);
        files
    }

    /// Append an immutable audit entry.
    #[allow(clippy::too_many_arguments)]
    pub fn append_audit(
        &self,
        ts: &str,
        actor: &str,
        action: &str,
        entity: &str,
        entity_id: Option<&str>,
        before: Option<&str>,
        after: Option<&str>,
    ) -> Result<()> {
        let conn = self.conn.lock().map_err(|e| {
            rusqlite::Error::InvalidParameterName(e.to_string())
        })?;
        conn.execute(
            "INSERT INTO audit_log (ts, actor, action, entity, entity_id, before, after)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![ts, actor, action, entity, entity_id, before, after],
        )?;
        Ok(())
    }

    /// Return the most recent audit entries as a JSON array (newest first).
    pub fn read_audit(&self, limit: i64) -> Result<String> {
        let conn = self.conn.lock().map_err(|e| {
            rusqlite::Error::InvalidParameterName(e.to_string())
        })?;
        let limit = limit.clamp(1, 5000);
        let mut stmt = conn.prepare(
            "SELECT id, ts, actor, action, entity, entity_id, before, after
             FROM audit_log ORDER BY id DESC LIMIT ?1"
        )?;
        let rows = stmt.query_map(params![limit], |row| {
            Ok(serde_json::json!({
                "id": row.get::<_, i64>(0)?,
                "ts": row.get::<_, String>(1)?,
                "actor": row.get::<_, String>(2)?,
                "action": row.get::<_, String>(3)?,
                "entity": row.get::<_, String>(4)?,
                "entityId": row.get::<_, Option<String>>(5)?,
                "before": row.get::<_, Option<String>>(6)?,
                "after": row.get::<_, Option<String>>(7)?,
            }))
        })?;
        let mut entries = Vec::new();
        for row in rows {
            entries.push(row?);
        }
        serde_json::to_string(&entries)
            .map_err(|e| rusqlite::Error::InvalidParameterName(e.to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("amirable_test_{}_{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn schema_version_is_set_on_new_database() {
        let dir = temp_dir("schema_version");
        let db = Database::new(dir.clone()).unwrap();
        let conn = db.conn.lock().unwrap();
        let version: i64 = conn.pragma_query_value(None, "user_version", |row| row.get(0)).unwrap();
        assert_eq!(version, SCHEMA_VERSION);
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn rejects_database_from_newer_version() {
        let dir = temp_dir("future_version");
        {
            let db = Database::new(dir.clone()).unwrap();
            let conn = db.conn.lock().unwrap();
            conn.pragma_update(None, "user_version", SCHEMA_VERSION + 1).unwrap();
        }
        let result = Database::new(dir.clone());
        assert!(result.is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_and_load_roundtrip_preserves_all_keys() {
        let dir = temp_dir("roundtrip");
        let db = Database::new(dir.clone()).unwrap();
        let payload = r#"{"rooms":[{"id":1}],"settings":{"hotel_name":"Amirable"},"users":[]}"#;
        db.save_all(payload).unwrap();
        let loaded = db.load_all().unwrap();
        let v: serde_json::Value = serde_json::from_str(&loaded).unwrap();
        assert_eq!(v["rooms"][0]["id"], 1);
        assert_eq!(v["settings"]["hotel_name"], "Amirable");
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn invalid_save_does_not_corrupt_existing_data() {
        let dir = temp_dir("invalid_save");
        let db = Database::new(dir.clone()).unwrap();
        db.save_all(r#"{"rooms":[{"id":1}]}"#).unwrap();
        assert!(db.save_all("not json").is_err());
        assert!(db.save_all("[1,2,3]").is_err());
        let loaded = db.load_all().unwrap();
        let v: serde_json::Value = serde_json::from_str(&loaded).unwrap();
        assert_eq!(v["rooms"][0]["id"], 1);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn audit_log_is_append_only() {
        let dir = temp_dir("audit");
        let db = Database::new(dir.clone()).unwrap();
        db.append_audit("2026-01-01T00:00:00Z", "admin", "create", "payments",
                        Some("p1"), None, Some("{\"amount\":500}")).unwrap();
        db.append_audit("2026-01-01T00:01:00Z", "admin", "create", "payments",
                        Some("p2"), None, Some("{\"amount\":700}")).unwrap();
        let entries: serde_json::Value = serde_json::from_str(&db.read_audit(10).unwrap()).unwrap();
        assert_eq!(entries.as_array().unwrap().len(), 2);
        assert_eq!(entries[0]["entityId"], "p2"); // newest first

        {
            let conn = db.conn.lock().unwrap();
            assert!(conn.execute("UPDATE audit_log SET action = 'tamper' WHERE id = 1", []).is_err());
            assert!(conn.execute("DELETE FROM audit_log WHERE id = 1", []).is_err());
        }
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn backup_db_creates_restorable_copy() {
        let dir = temp_dir("backup");
        let db = Database::new(dir.clone()).unwrap();
        db.save_all(r#"{"rooms":[{"id":42}]}"#).unwrap();
        let dest = dir.join("out").join("backup.db");
        db.backup_db(&dest.to_string_lossy()).unwrap();
        assert!(dest.exists());
        let restored = Connection::open(&dest).unwrap();
        let mut stmt = restored.prepare("SELECT value FROM app_data WHERE key = 'rooms'").unwrap();
        let value: String = stmt.query_row([], |row| row.get(0)).unwrap();
        assert_eq!(serde_json::from_str::<serde_json::Value>(&value).unwrap()[0]["id"], 42);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(windows)]
    #[test]
    fn rejects_unc_and_mapped_network_paths() {
        assert!(validate_local_path(Path::new(r"\\server\share\amirable")).is_err());
        assert!(validate_local_path(Path::new(r"\\?\UNC\server\share\amirable")).is_err());
        assert!(validate_local_path(Path::new(r"C:\Users\Admin\AppData\Roaming\amirable")).is_ok());
        assert!(validate_local_path(Path::new(r"\\?\C:\Users\Admin\AppData\Roaming\amirable")).is_ok());
    }

    #[cfg(not(windows))]
    #[test]
    fn rejects_unc_paths() {
        assert!(validate_local_path(Path::new("//server/share/amirable")).is_err());
        assert!(validate_local_path(Path::new("/home/admin/.amirable")).is_ok());
    }
}
