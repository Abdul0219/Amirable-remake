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

/// Directory of the bundled shared-server sidecar (server-dist/index.cjs).
/// In a packaged build resources live under `<resource_dir>/server-src/`;
/// during `tauri dev` they are read straight from the repo's `server-dist/`.
fn sidecar_dir(app: &tauri::AppHandle) -> PathBuf {
    if let Ok(resource_dir) = app.path().resource_dir() {
        let bundled = resource_dir.join("server-src");
        if bundled.join("index.cjs").is_file() {
            return PathBuf::from(absolute_windows_path(&bundled));
        }
    }
    let exe_dir = std::env::current_exe().ok().and_then(|p| p.parent().map(|d| d.to_path_buf()));
    if let Some(dir) = exe_dir.as_ref() {
        let sibling = dir.join("server-src");
        if sibling.join("index.cjs").is_file() {
            return sibling;
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..").join("server-dist")
}

/// Resolve a `node` executable that can run the sidecar. Prefers the copy
/// bundled next to the app resources (portable `node.exe`), then the usual
/// install locations, then PATH.
fn resolve_node(sidecar: &std::path::Path) -> Result<PathBuf, String> {
    // The portable runtime is staged inside the sidecar folder
    // (`<resource_dir>/server-src/node.exe`) by tauri.conf.json.
    for candidate in [sidecar.join("node.exe"), sidecar.join("node")] {
        if candidate.is_file() {
            return Ok(candidate);
        }
    }
    if let Some(parent) = sidecar.parent() {
        for candidate in [parent.join("node.exe"), parent.join("node")] {
            if candidate.is_file() {
                return Ok(candidate);
            }
        }
    }
    let mut names: Vec<String> = vec!["node".to_string()];
    #[cfg(target_os = "windows")]
    {
        if let Ok(program_files) = std::env::var("ProgramFiles") {
            names.push(format!("{}\\nodejs\\node.exe", program_files));
        }
        if let Ok(program_files_x86) = std::env::var("ProgramFiles(x86)") {
            names.push(format!("{}\\nodejs\\node.exe", program_files_x86));
        }
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            names.push(format!("{}\\Programs\\nodejs\\node.exe", local_app_data));
        }
        names.push("C:\\Program Files\\nodejs\\node.exe".to_string());
    }

    for name in names {
        let probe = PathBuf::from(&name);
        if probe.is_absolute() {
            if probe.is_file() {
                return Ok(probe);
            }
            continue;
        }
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            let mut cmd = std::process::Command::new("where");
            cmd.arg(&name);
            cmd.creation_flags(0x08000000);
            if let Ok(output) = cmd.output() {
                if output.status.success() {
                    if let Some(line) = String::from_utf8_lossy(&output.stdout).lines().next() {
                        let found = PathBuf::from(line.trim());
                        if found.is_file() {
                            return Ok(found);
                        }
                    }
                }
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            if let Ok(output) = std::process::Command::new("sh")
                .args(["-c", &format!("command -v {}", name)])
                .output()
            {
                if output.status.success() {
                    let found = PathBuf::from(String::from_utf8_lossy(&output.stdout).trim());
                    if found.is_file() {
                        return Ok(found);
                    }
                }
            }
        }
    }

    Err("Node.js 22 was not found on this PC. Install it from https://nodejs.org, or use the bundled server runtime.".to_string())
}

/// Windows hidden per-drive current-directory env vars (`=C:`, `=D:`, ...) can
/// be drive-relative (e.g. `=C:=C:`) when a shell sits at a drive root. Node's
/// `path.resolve('C:foo')` then returns the drive-relative `C:foo` and
/// `fs.realpathSync` crashes with `EISDIR: illegal operation on a directory,
/// lstat 'C:'`. Dropping those hidden vars from the child environment makes
/// Windows/Node fall back to the absolute drive root (`C:\`) instead.
fn sanitized_child_env(minimal: bool) -> Vec<(String, String)> {
    let mut env: Vec<(String, String)> = Vec::new();
    for (key, value) in std::env::vars() {
        // Command::env rejects keys containing '='; the hidden drive vars are
        // intentionally omitted so they are not inherited by the child.
        if key.starts_with('=') || key.contains('=') || key.contains('\0') || key.is_empty() {
            continue;
        }
        let upper = key.to_ascii_uppercase();
        // Host Node tooling (NODE_OPTIONS preloads, loaders, NODE_PATH, ...)
        // must never be injected into the bundled server runtime.
        if upper.starts_with("NODE_") {
            continue;
        }
        #[cfg(windows)]
        {
            if minimal && !matches!(
                upper.as_str(),
                "SYSTEMROOT" | "WINDIR" | "TEMP" | "TMP" | "PATH" | "APPDATA" | "LOCALAPPDATA"
                    | "COMSPEC" | "PATHEXT" | "USERPROFILE" | "COMPUTERNAME" | "USERNAME"
                    | "SYSTEMDRIVE" | "NUMBER_OF_PROCESSORS" | "PROCESSOR_ARCHITECTURE"
            ) {
                continue;
            }
        }
        env.push((key, value));
    }
    env
}

/// Normalize a Windows path for the bundled Node runtime:
/// 1. Tauri's `resource_dir()` on Windows returns an extended-length path like
///    `\\?\C:\Users\...`. Node 22.24's `Module._findPath` -> `toRealPath` ->
///    `fs.realpathSync` mishandles that prefix and crashes on startup with
///    `EISDIR: illegal operation on a directory, lstat 'C:'`. Strip it for
///    normal drive-letter paths so Node receives a plain `C:\...` path.
/// 2. Convert drive-relative paths (`C:foo`, `C:`) into drive-rooted absolute
///    paths (`C:\foo`, `C:\`) so Node never sees a bare `C:`.
#[cfg(windows)]
fn absolute_windows_path(path: &std::path::Path) -> String {
    let mut raw = path.to_string_lossy().to_string();
    if raw.starts_with(r"\\?\") || raw.starts_with(r"\\.\") {
        let stripped = &raw[4..];
        if stripped.len() >= 2
            && stripped.as_bytes()[0].is_ascii_alphabetic()
            && stripped.as_bytes()[1] == b':'
        {
            raw = stripped.to_string();
        }
    }
    let bytes = raw.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        if bytes.len() == 2 || !matches!(bytes.get(2), Some(b'\\' | b'/')) {
            return format!("{}:\\{}", &raw[..2], raw[2..].trim_start_matches('\\').trim_start_matches('/'));
        }
    }
    raw
}

#[cfg(not(windows))]
fn absolute_windows_path(path: &std::path::Path) -> String {
    path.to_string_lossy().to_string()
}

/// Spawn one detached attempt of the shared server and wait until it answers
/// or exits early. Returns Ok(port URL) or Err(details).
fn launch_server_attempt(
    node: &std::path::Path,
    entry: &std::path::Path,
    sidecar: &std::path::Path,
    data_dir: &str,
    port: u16,
    log_path: &std::path::Path,
    minimal_env: bool,
) -> Result<String, String> {
    use std::io::Write;
    use std::net::TcpStream;
    use std::process::Stdio;
    use std::time::{Duration, Instant};

    let node_arg = absolute_windows_path(node);
    let entry_arg = absolute_windows_path(entry);
    let cwd_arg = absolute_windows_path(sidecar);
    let cwd = PathBuf::from(&cwd_arg);
    let data_dir_arg = absolute_windows_path(std::path::Path::new(data_dir));

    let mut child = {
        let mut log_file = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(log_path)
            .map_err(|e| format!("Could not open server log ({}): {}", log_path.display(), e))?;
        let _ = writeln!(
            log_file,
            "--- launch (minimal_env={}) node={} entry={} cwd={} data_dir={} port={} ---",
            minimal_env,
            node_arg,
            entry_arg,
            cwd_arg,
            data_dir_arg,
            port
        );
        let _ = log_file.flush();

        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let log_err = log_file.try_clone().map_err(|e| e.to_string())?;
            let mut command = std::process::Command::new(&node_arg);
            command
                .arg(&entry_arg)
                .arg("--host")
                .arg("0.0.0.0")
                .arg("--port")
                .arg(port.to_string())
                .arg("--data-dir")
                .arg(&data_dir_arg)
                .current_dir(&cwd)
                .env_clear()
                .envs(sanitized_child_env(minimal_env))
                .stdin(Stdio::null())
                .stdout(Stdio::from(log_file))
                .stderr(Stdio::from(log_err));
            // DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW
            command.creation_flags(0x00000008 | 0x00000200 | 0x08000000);
            command.spawn().map_err(|e| {
                format!("Could not start the shared server ({}): {}", node_arg, e)
            })?
        }
        #[cfg(not(windows))]
        {
            drop(log_file);
            let mut command = std::process::Command::new("sh");
            command
                .arg("-c")
                .arg(format!(
                    "nohup {} {} --host 0.0.0.0 --port {} --data-dir {} >>{} 2>&1 &",
                    shell_quote(&node_arg),
                    shell_quote(&entry_arg),
                    port,
                    shell_quote(&data_dir_arg),
                    shell_quote(log_path.to_string_lossy().as_ref())
                ))
                .current_dir(&cwd)
                .env_clear()
                .envs(sanitized_child_env(minimal_env))
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null());
            command.spawn().map_err(|e| {
                format!("Could not start the shared server ({}): {}", node_arg, e)
            })?
        }
    };

    // Wait for the API to answer before reporting success. On Unix the child
    // is a trampoline shell that exits immediately, so only its exit status
    // is meaningful (non-zero = launch failed).
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        if TcpStream::connect(("127.0.0.1", port)).is_ok() {
            return Ok(format!("http://127.0.0.1:{}", port));
        }
        if let Ok(Some(status)) = child.try_wait() {
            #[cfg(windows)]
            {
                return Err(format!(
                    "The shared server exited early ({}). Details ({}): {}",
                    status,
                    log_path.display(),
                    tail_log(log_path)
                ));
            }
            #[cfg(unix)]
            {
                if !status.success() {
                    return Err(format!(
                        "The shared server exited early ({}). Details ({}): {}",
                        status,
                        log_path.display(),
                        tail_log(log_path)
                    ));
                }
            }
        }
        if Instant::now() >= deadline {
            #[cfg(windows)]
            {
                let _ = child.kill();
            }
            return Err(format!(
                "The shared server did not start within 20 seconds. Details ({}): {}",
                log_path.display(),
                tail_log(log_path)
            ));
        }
        std::thread::sleep(Duration::from_millis(150));
    }
}

/// Start the shared server as a detached background process so this PC can act
/// as the single source of truth for other devices on the LAN.
/// Returns the base URL clients should use (http://127.0.0.1:<port>).
#[tauri::command]
fn start_server_sidecar(
    app: tauri::AppHandle,
    port: Option<u16>,
    data_dir: Option<String>,
) -> Result<String, String> {
    use std::net::TcpStream;

    let port = port.unwrap_or(4321);
    let sidecar = sidecar_dir(&app);
    let entry = sidecar.join("index.cjs");
    if !entry.is_file() {
        return Err(format!(
            "The shared server bundle is missing ({:?}). Reinstall Amirable HM or run `npm run build:server`.",
            entry
        ));
    }

    // If something is already answering on the port, reuse it instead of
    // spawning a second server.
    if TcpStream::connect(("127.0.0.1", port)).is_ok() {
        return Ok(format!("http://127.0.0.1:{}", port));
    }

    let data_dir = data_dir
        .filter(|d| !d.trim().is_empty())
        .unwrap_or_else(|| {
            app.path()
                .app_data_dir()
                .map(|d| d.join("server-data"))
                .unwrap_or_else(|_| {
                    std::env::current_dir()
                        .map(|d| d.join("server-data"))
                        .unwrap_or_else(|_| PathBuf::from("server-data"))
                })
                .to_string_lossy()
                .to_string()
        });

    let node = resolve_node(&sidecar)?;

    // Capture the server's stdout/stderr into <data-dir>/server.log so a
    // startup failure can be diagnosed from the error shown to the operator.
    std::fs::create_dir_all(&data_dir)
        .map_err(|e| format!("Could not create the server data folder ({}): {}", data_dir, e))?;
    let log_path = PathBuf::from(&data_dir).join("server.log");

    let first = launch_server_attempt(&node, &entry, &sidecar, &data_dir, port, &log_path, false);
    if first.is_ok() {
        return first;
    }
    // Retry once with a minimal environment in case a host process injected
    // incompatible variables (e.g. NODE_OPTIONS from a system-wide tool).
    launch_server_attempt(&node, &entry, &sidecar, &data_dir, port, &log_path, true)
}

/// Last lines of the server log, for startup error messages.
fn tail_log(path: &std::path::Path) -> String {
    let Ok(bytes) = std::fs::read(path) else {
        return "(no log output)".to_string();
    };
    let text = String::from_utf8_lossy(&bytes);
    let lines: Vec<&str> = text.lines().collect();
    let tail = lines.iter().rev().take(20).rev().copied().collect::<Vec<_>>().join(" | ");
    if tail.trim().is_empty() { "(empty log)".to_string() } else { tail }
}

/// Minimal single-quote shell escaping for the Unix trampoline above.
#[cfg(unix)]
fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

/// Return this PC's LAN IPv4 address (best effort) so the wizard/settings can
/// show other devices what URL to enter.
#[tauri::command]
fn get_lan_ip() -> Option<String> {
    let socket = std::net::UdpSocket::bind("0.0.0.0:0").ok()?;
    // Connecting a UDP socket does not send a packet; it only asks the OS to
    // pick the outbound interface/route.
    socket.connect("8.8.8.8:80").ok()?;
    socket.local_addr().ok().map(|a| a.ip().to_string())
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
            start_server_sidecar,
            get_lan_ip,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(all(test, windows))]
mod tests {
    use super::absolute_windows_path;
    use std::path::Path;

    #[test]
    fn strips_extended_length_prefix_and_normalizes_drive_relative_paths() {
        let extended = String::from("\\\\?\\C:\\Users\\USER\\AppData\\Local\\Amirable Hotel Management\\server-src\\index.cjs");
        let expected = String::from("C:\\Users\\USER\\AppData\\Local\\Amirable Hotel Management\\server-src\\index.cjs");
        assert_eq!(absolute_windows_path(Path::new(&extended)), expected);
        assert_eq!(absolute_windows_path(Path::new("C:foo")), "C:\\foo");
        assert_eq!(absolute_windows_path(Path::new("C:")), "C:\\");
    }
}
