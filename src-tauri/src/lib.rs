use std::fs;
use tauri::Manager;

/// 备份文件默认文件名由前端生成，这里只负责把文本写入用户选定的路径。
#[tauri::command]
fn save_backup(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|e| format!("写入备份文件失败：{e}"))
}

/// 读取用户在系统文件选择框中选中的备份文件。
#[tauri::command]
fn read_backup(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("读取备份文件失败：{e}"))
}

#[tauri::command]
fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

/// 枚举本机已安装字体，供设置页下拉选择。
/// Linux/macOS 用 fontconfig，Windows 读注册表字体项。
#[tauri::command]
fn list_fonts() -> Vec<String> {
    use std::collections::BTreeSet;
    use std::process::Command;

    let mut names = BTreeSet::new();

    #[cfg(any(target_os = "linux", target_os = "macos"))]
    {
        if let Ok(output) = Command::new("fc-list")
            .arg("--format=%{family}\n")
            .output()
        {
            let text = String::from_utf8_lossy(&output.stdout);
            for line in text.lines() {
                for family in line.split(',') {
                    let family = family.trim();
                    if !family.is_empty() {
                        names.insert(family.to_string());
                    }
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        for root in [
            r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
            r"HKCU\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
        ] {
            if let Ok(output) = Command::new("reg").args(["query", root]).output() {
                let text = String::from_utf8_lossy(&output.stdout);
                for line in text.lines() {
                    let Some(pos) = line.find("REG_SZ") else { continue };
                    let name = line[..pos].trim();
                    let cleaned = name
                        .replace("(TrueType)", "")
                        .replace("(OpenType)", "")
                        .replace("(All res)", "")
                        .trim()
                        .to_string();
                    if !cleaned.is_empty() {
                        names.insert(cleaned);
                    }
                }
            }
        }
    }

    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        let _ = &mut names;
    }

    names.into_iter().collect()
}

/// WebView 没有语音合成能力时的系统朗读回退。
/// Linux 依次尝试 speech-dispatcher 与 espeak-ng，macOS 用 say，Windows 用 SAPI。
#[tauri::command]
fn speak_system(text: String, volume: f64) -> Result<(), String> {
    // Linux/macOS 分支不调节音量，显式标记已读取以避免 unused 警告
    let _ = volume;
    #[cfg(target_os = "windows")]
    let volume = volume.clamp(0.0, 1.0);

    #[cfg(target_os = "linux")]
    {
        use std::process::{Command, Stdio};
        let quiet = |cmd: &mut Command| {
            cmd.stdout(Stdio::null()).stderr(Stdio::null());
        };

        let mut spd = Command::new("spd-say");
        spd.args(["-l", "ja", "-w", &text]);
        quiet(&mut spd);
        if spd.status().map(|s| s.success()).unwrap_or(false) {
            return Ok(());
        }

        let mut espeak = Command::new("espeak-ng");
        espeak.args(["-v", "ja", "-s", "150", &text]);
        quiet(&mut espeak);
        if espeak.status().map(|s| s.success()).unwrap_or(false) {
            return Ok(());
        }

        return Err("未找到可用的系统语音引擎，请安装 speech-dispatcher 或 espeak-ng，或在设置中改用云端 TTS。".into());
    }

    #[cfg(target_os = "macos")]
    {
        use std::process::{Command, Stdio};
        let mut child = Command::new("say")
            .args(["-v", "Kyoko", "-r", "180", &text])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| format!("启动系统朗读失败：{e}"))?;
        if child.wait().map(|s| s.success()).unwrap_or(false) {
            return Ok(());
        }
        return Err("系统朗读失败，请在设置中改用云端 TTS。".into());
    }

    #[cfg(target_os = "windows")]
    {
        use std::io::Write;
        use std::process::{Command, Stdio};
        let level = (volume * 100.0).round() as i32;
        let script = format!(
            "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Volume = {level}; $s.Speak([Console]::In.ReadToEnd())"
        );
        let mut child = Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .stdin(Stdio::piped())
            .spawn()
            .map_err(|e| format!("启动系统朗读失败：{e}"))?;
        if let Some(stdin) = child.stdin.as_mut() {
            let _ = stdin.write_all(text.as_bytes());
        }
        if child.wait().map(|s| s.success()).unwrap_or(false) {
            return Ok(());
        }
        return Err("系统朗读失败，请安装日语语音包，或在设置中改用云端 TTS。".into());
    }

    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    {
        let _ = (text, volume);
        Err("当前平台不支持系统朗读。".into())
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            save_backup,
            read_backup,
            app_version,
            list_fonts,
            speak_system
        ])
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("变にまび");
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
