// Rust application entry point. Starts the desktop application.

// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
  // WebKitGTK 4.1 hardware compositing causes blank/white windows on many Linux
  // Wayland/NVIDIA/AMD setups. Default it off unless the user explicitly overrides it.
  #[cfg(target_os = "linux")]
  if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
    // SAFETY: Called once at process startup on the main thread before spawning threads.
    unsafe {
      std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
    }
  }

  app_lib::run();
}
