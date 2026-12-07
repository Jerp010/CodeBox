// Rust application setup and bundled local CodeBox server lifecycle manager.

use serde::{Deserialize, Serialize};
use std::fs;
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;
use tauri::{Manager, RunEvent};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerConfig {
  pub ngrok_authtoken: String,
  pub ngrok_domain: String,
  pub ngrok_enabled: bool,
  pub port: u16,
}

impl Default for ServerConfig {
  fn default() -> Self {
    Self {
      ngrok_authtoken: String::new(),
      ngrok_domain: String::new(),
      ngrok_enabled: true,
      port: 3000,
    }
  }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerConfigResponse {
  pub ngrok_authtoken: String,
  pub ngrok_domain: String,
  pub ngrok_enabled: bool,
  pub port: u16,
  pub env_path: String,
  pub managed: bool,
}

struct ServerState {
  child: Option<Child>,
  node_binary: Option<PathBuf>,
  server_script: Option<PathBuf>,
  working_dir: Option<PathBuf>,
  env_path: PathBuf,
}

struct ServerManager {
  state: Mutex<ServerState>,
}

impl ServerManager {
  fn new(
    node_binary: Option<PathBuf>,
    server_script: Option<PathBuf>,
    working_dir: Option<PathBuf>,
    env_path: PathBuf,
  ) -> Self {
    Self {
      state: Mutex::new(ServerState {
        child: None,
        node_binary,
        server_script,
        working_dir,
        env_path,
      }),
    }
  }

  fn stop(&self) {
    if let Ok(mut guard) = self.state.lock() {
      stop_child(&mut guard.child);
    }
  }

  fn start_if_needed(&self, force_restart: bool) -> Result<bool, String> {
    let mut guard = self
      .state
      .lock()
      .map_err(|_| "Failed to lock server manager state".to_string())?;

    if force_restart {
      stop_child(&mut guard.child);
    }

    if let Some(child) = guard.child.as_mut() {
      if matches!(child.try_wait(), Ok(None)) {
        return Ok(true);
      }
      guard.child = None;
    }

    let config = read_env_config(&guard.env_path);
    if !force_restart && is_port_open(config.port) {
      log::info!(
        "Port {} already has a running CodeBox server; reusing it.",
        config.port
      );
      return Ok(false);
    }

    let node_bin = guard
      .node_binary
      .clone()
      .ok_or_else(|| "Bundled Node runtime was not found.".to_string())?;
    let script = guard
      .server_script
      .clone()
      .ok_or_else(|| "Bundled server/server.js was not found.".to_string())?;
    let work_dir = guard
      .working_dir
      .clone()
      .ok_or_else(|| "Server working directory was not found.".to_string())?;

    let mut cmd = Command::new(&node_bin);
    cmd
      .arg(&script)
      .current_dir(&work_dir)
      .env_remove("TUNNEL_MODE")
      .env_remove("NGROK_ENABLED")
      .env_remove("NGROK_AUTHTOKEN")
      .env_remove("NGROK_DOMAIN")
      .env_remove("PORT")
      .env("CODEBOX_ENV_PATH", &guard.env_path)
      .env("CODEBOX_MANAGED", "1")
      .stdin(Stdio::piped())
      .stdout(Stdio::inherit())
      .stderr(Stdio::inherit());

    #[cfg(target_os = "windows")]
    {
      use std::os::windows::process::CommandExt;
      const CREATE_NO_WINDOW: u32 = 0x08000000;
      cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let child = cmd
      .spawn()
      .map_err(|err| format!("Failed to start CodeBox server ({}): {}", node_bin.display(), err))?;

    log::info!(
      "Started bundled CodeBox server (pid {}) from {}",
      child.id(),
      script.display()
    );
    guard.child = Some(child);
    Ok(true)
  }

  fn env_path(&self) -> PathBuf {
    self
      .state
      .lock()
      .map(|g| g.env_path.clone())
      .unwrap_or_else(|_| PathBuf::from(".env"))
  }

  fn is_managed(&self) -> bool {
    self
      .state
      .lock()
      .map(|g| g.node_binary.is_some() && g.server_script.is_some())
      .unwrap_or(false)
  }
}

impl Drop for ServerManager {
  fn drop(&mut self) {
    self.stop();
  }
}

fn stop_child(slot: &mut Option<Child>) {
  if let Some(mut child) = slot.take() {
    // Close piped stdin first so server.js receives EOF and gracefully stops
    // both ngrok and any child cloudflared process before exiting.
    drop(child.stdin.take());

    for _ in 0..40 {
      match child.try_wait() {
        Ok(Some(_)) => return,
        Ok(None) => thread::sleep(Duration::from_millis(25)),
        Err(_) => break,
      }
    }

    let _ = child.kill();
    let _ = child.wait();
  }
}

fn is_port_open(port: u16) -> bool {
  let addr = SocketAddr::from(([127, 0, 0, 1], port));
  TcpStream::connect_timeout(&addr, Duration::from_millis(150)).is_ok()
}

fn strip_quotes(raw: &str) -> String {
  let trimmed = raw.trim();
  if trimmed.len() >= 2
    && ((trimmed.starts_with('"') && trimmed.ends_with('"'))
      || (trimmed.starts_with('\'') && trimmed.ends_with('\'')))
  {
    trimmed[1..trimmed.len() - 1].to_string()
  } else {
    trimmed.to_string()
  }
}

fn read_env_config(env_path: &Path) -> ServerConfig {
  let mut config = ServerConfig::default();
  let Ok(contents) = fs::read_to_string(env_path) else {
    return config;
  };

  for line in contents.lines() {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.starts_with('#') {
      continue;
    }
    let Some((raw_key, raw_val)) = trimmed.split_once('=') else {
      continue;
    };
    let key = raw_key.trim();
    let val = strip_quotes(raw_val);

    match key {
      "NGROK_AUTHTOKEN" => config.ngrok_authtoken = val,
      "NGROK_DOMAIN" => config.ngrok_domain = val,
      "TUNNEL_MODE" => {
        config.ngrok_enabled = !val.eq_ignore_ascii_case("local");
      }
      "NGROK_ENABLED" => {
        config.ngrok_enabled = !val.eq_ignore_ascii_case("false");
      }
      "PORT" => {
        if let Ok(parsed) = val.parse::<u16>() {
          if parsed >= 1 {
            config.port = parsed;
          }
        }
      }
      _ => {}
    }
  }

  config
}

fn write_env_config(env_path: &Path, config: &ServerConfig) -> Result<(), String> {
  if let Some(parent) = env_path.parent() {
    fs::create_dir_all(parent)
      .map_err(|err| format!("Could not create config folder {}: {}", parent.display(), err))?;
  }

  let mut lines = vec![
    "# CodeBox local host configuration (stored only on this computer)".to_string(),
    format!("PORT={}", config.port),
    format!(
      "TUNNEL_MODE={}",
      if config.ngrok_enabled { "auto" } else { "local" }
    ),
    format!(
      "NGROK_ENABLED={}",
      if config.ngrok_enabled { "true" } else { "false" }
    ),
  ];

  let token = config.ngrok_authtoken.trim();
  if !token.is_empty() {
    lines.push(format!("NGROK_AUTHTOKEN={}", token));
  }

  let domain = config.ngrok_domain.trim();
  if !domain.is_empty() {
    lines.push(format!("NGROK_DOMAIN={}", domain));
  }

  let content = format!("{}\n", lines.join("\n"));
  fs::write(env_path, content)
    .map_err(|err| format!("Could not write {}: {}", env_path.display(), err))?;
  Ok(())
}

fn find_dev_workspace_root() -> Option<PathBuf> {
  let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
  let candidate = manifest_dir.join("..").join("..").join("..");
  if candidate.join("server").join("server.js").is_file() {
    return fs::canonicalize(&candidate).ok().or(Some(candidate));
  }
  None
}

fn resolve_server_paths(app: &tauri::AppHandle) -> (Option<PathBuf>, Option<PathBuf>, Option<PathBuf>) {
  let node_name = if cfg!(target_os = "windows") {
    "node.exe"
  } else {
    "node"
  };

  if let Ok(resource_dir) = app.path().resource_dir() {
    let bundle_dir = resource_dir.join("server-bundle");
    let bundled_node = bundle_dir.join("runtime").join(node_name);
    let bundled_script = bundle_dir.join("server").join("server.js");
    if bundled_node.is_file() && bundled_script.is_file() {
      return (Some(bundled_node), Some(bundled_script), Some(bundle_dir));
    }
  }

  if let Some(root) = find_dev_workspace_root() {
    let script = root.join("server").join("server.js");
    if script.is_file() {
      return (Some(PathBuf::from(node_name)), Some(script), Some(root));
    }
  }

  (None, None, None)
}

fn resolve_env_path(app: &tauri::AppHandle) -> PathBuf {
  if let Ok(exe_path) = std::env::current_exe() {
    if let Some(exe_dir) = exe_path.parent() {
      let portable_env = exe_dir.join(".env");
      if portable_env.is_file() {
        return portable_env;
      }
    }
  }

  if cfg!(debug_assertions) {
    if let Some(root) = find_dev_workspace_root() {
      return root.join(".env");
    }
  }

  if let Ok(config_dir) = app.path().app_config_dir() {
    return config_dir.join(".env");
  }

  PathBuf::from(".env")
}

#[tauri::command]
fn get_server_config(manager: tauri::State<'_, ServerManager>) -> ServerConfigResponse {
  let env_path = manager.env_path();
  let config = read_env_config(&env_path);
  ServerConfigResponse {
    ngrok_authtoken: config.ngrok_authtoken,
    ngrok_domain: config.ngrok_domain,
    ngrok_enabled: config.ngrok_enabled,
    port: config.port,
    env_path: env_path.to_string_lossy().to_string(),
    managed: manager.is_managed(),
  }
}

#[tauri::command]
fn save_server_config(
  config: ServerConfig,
  manager: tauri::State<'_, ServerManager>,
) -> Result<ServerConfigResponse, String> {
  let env_path = manager.env_path();
  write_env_config(&env_path, &config)?;
  manager.start_if_needed(true)?;
  Ok(ServerConfigResponse {
    ngrok_authtoken: config.ngrok_authtoken,
    ngrok_domain: config.ngrok_domain,
    ngrok_enabled: config.ngrok_enabled,
    port: config.port,
    env_path: env_path.to_string_lossy().to_string(),
    managed: manager.is_managed(),
  })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let app = tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![
      get_server_config,
      save_server_config
    ])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }

      let handle = app.handle();
      let (node_bin, script, work_dir) = resolve_server_paths(handle);
      let env_path = resolve_env_path(handle);
      let manager = ServerManager::new(node_bin, script, work_dir, env_path);

      if let Err(err) = manager.start_if_needed(false) {
        log::error!("Could not auto-start bundled server: {}", err);
      }

      app.manage(manager);
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while building tauri application");

  app.run(|app_handle, event| {
    if let RunEvent::Exit = event {
      if let Some(manager) = app_handle.try_state::<ServerManager>() {
        manager.stop();
      }
    }
  });
}
