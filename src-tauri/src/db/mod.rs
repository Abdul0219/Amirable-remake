use rusqlite::{Connection, Result, params};
use std::sync::Mutex;
use std::path::PathBuf;

pub struct Database {
    pub conn: Mutex<Connection>,
}

impl Database {
    pub fn new(app_data_dir: PathBuf) -> Result<Self> {
        std::fs::create_dir_all(&app_data_dir).ok();
        let db_path = app_data_dir.join("amirable.db");

        let conn = Connection::open(&db_path)?;
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA foreign_keys = ON;
             PRAGMA busy_timeout = 5000;
             CREATE TABLE IF NOT EXISTS app_data (
                 key   TEXT PRIMARY KEY,
                 value TEXT NOT NULL
             );"
        )?;

        Ok(Database { conn: Mutex::new(conn) })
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

    /// Save a JSON object — upserts each key-value pair.
    pub fn save_all(&self, json_str: &str) -> Result<()> {
        let parsed: serde_json::Value = serde_json::from_str(json_str)
            .map_err(|e| rusqlite::Error::InvalidParameterName(e.to_string()))?;

        let obj = parsed.as_object().ok_or_else(|| {
            rusqlite::Error::InvalidParameterName("expected JSON object".to_string())
        })?;

        let conn = self.conn.lock().map_err(|e| {
            rusqlite::Error::InvalidParameterName(e.to_string())
        })?;

        conn.execute_batch("BEGIN TRANSACTION")?;
        {
            let mut stmt = conn.prepare(
                "INSERT INTO app_data (key, value) VALUES (?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value = excluded.value"
            )?;
            for (key, value) in obj {
                let value_str = serde_json::to_string(value)
                    .unwrap_or_else(|_| value.to_string());
                stmt.execute(params![key, value_str])?;
            }
        }
        conn.execute_batch("COMMIT")?;
        Ok(())
    }

    /// Clear all data (for reset).
    pub fn clear(&self) -> Result<()> {
        let conn = self.conn.lock().map_err(|e| {
            rusqlite::Error::InvalidParameterName(e.to_string())
        })?;
        conn.execute_batch("DELETE FROM app_data")?;
        Ok(())
    }
}
