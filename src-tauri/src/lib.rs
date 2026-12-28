mod db;

use db::Database;
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

#[tauri::command]
fn load_state(state: tauri::State<Database>) -> Result<String, String> {
    state.load_all().map_err(|e| e.to_string())
}

#[tauri::command]
fn save_state(state: tauri::State<Database>, data: String) -> Result<(), String> {
    state.save_all(&data).map_err(|e| e.to_string())
}

#[tauri::command]
fn clear_state(state: tauri::State<Database>) -> Result<(), String> {
    state.clear().map_err(|e| e.to_string())
}

#[tauri::command]
fn backup_db(state: tauri::State<Database>, path: String) -> Result<(), String> {
    state.backup_db(&path).map_err(|e| e.to_string())
}

#[tauri::command]
fn backup_db_auto(state: tauri::State<Database>) -> Result<String, String> {
    state.backup_db_auto().map_err(|e| e.to_string())
}

#[tauri::command]
fn backup_status(state: tauri::State<Database>) -> Result<String, String> {
    serde_json::to_string(&state.list_backups()).map_err(|e| e.to_string())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn append_audit(
    state: tauri::State<Database>,
    ts: String,
    actor: String,
    action: String,
    entity: String,
    entity_id: Option<String>,
    before: Option<String>,
    after: Option<String>,
) -> Result<(), String> {
    state
        .append_audit(&ts, &actor, &action, &entity, entity_id.as_deref(), before.as_deref(), after.as_deref())
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn read_audit(state: tauri::State<Database>, limit: i64) -> Result<String, String> {
    state.read_audit(limit).map_err(|e| e.to_string())
}

#[tauri::command]
fn add_to_calendar(ics_content: String) -> Result<(), String> {
    let temp_dir = std::env::temp_dir();
    let file_name = format!("amirable_bill_{}.ics", std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis());
    let ics_path: PathBuf = temp_dir.join(&file_name);

    fs::write(&ics_path, &ics_content)
        .map_err(|e| format!("Failed to write ICS file: {}", e))?;

    #[cfg(target_os = "windows")]
    {
        use std::process::Command;
        Command::new("cmd")
            .args(["/C", "start", "", ics_path.to_str().unwrap_or("")])
            .spawn()
            .map_err(|e| format!("Failed to open calendar: {}", e))?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        open::that(&ics_path)
            .map_err(|e| format!("Failed to open calendar: {}", e))?;
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Single-workstation policy: only one instance may run at a time;
        // launching a second copy focuses the existing window instead.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let app_data_dir = app.path().app_data_dir().expect("failed to resolve app data dir");
            let database = Database::new(app_data_dir)
                .expect("failed to initialize database");
            // Scheduled rolling backup on startup if none exists or the latest is older than 6 hours.
            let needs_backup = {
                let files = database.list_backups();
                match files.first().and_then(|f| f["modifiedAt"].as_str()) {
                    Some(ts) => chrono::DateTime::parse_from_rfc3339(ts)
                        .map(|dt| chrono::Utc::now().signed_duration_since(dt).num_hours() >= 6)
                        .unwrap_or(true),
                    None => true
                }
            };
            if needs_backup {
                if let Err(e) = database.backup_db_auto() {
                    eprintln!("Scheduled startup backup failed: {}", e);
                }
            }
            app.manage(database);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            clear_state,
            backup_db,
            backup_db_auto,
            backup_status,
            append_audit,
            read_audit,
            add_to_calendar,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
