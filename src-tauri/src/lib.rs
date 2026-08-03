mod db;

use db::Database;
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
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
            app.manage(database);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_state,
            save_state,
            clear_state,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
