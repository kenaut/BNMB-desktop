use std::fs;
use tauri::Manager;

/// GUI 程序启动控制台子进程时不分配新控制台窗口，避免闪出 PowerShell / cmd 窗口
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// 返回当前操作系统标识（windows / linux / macos），供前端按平台启用专属能力。
#[tauri::command]
fn os_platform() -> &'static str {
    std::env::consts::OS
}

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
        use std::os::windows::process::CommandExt;
        for root in [
            r"HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
            r"HKCU\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts",
        ] {
            if let Ok(output) = Command::new("reg")
                .args(["query", root])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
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
        use std::os::windows::process::CommandExt;
        use std::process::{Command, Stdio};
        let level = (volume * 100.0).round() as i32;
        let script = format!(
            "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Volume = {level}; $s.Speak([Console]::In.ReadToEnd())"
        );
        let mut child = Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                &script,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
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

/// 保存 Windows 安装包到本机更新缓存目录，返回绝对路径。
#[cfg(target_os = "windows")]
#[tauri::command]
fn save_windows_installer(data: Vec<u8>, file_name: String) -> Result<String, String> {
    use std::path::Path;
    let safe_name = Path::new(&file_name)
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_string())
        .ok_or_else(|| "非法的安装包文件名".to_string())?;
    let lower = safe_name.to_ascii_lowercase();
    if !lower.ends_with(".exe") && !lower.ends_with(".msi") {
        return Err("不支持的安装包格式".into());
    }
    let base = std::env::var("LOCALAPPDATA")
        .map(|p| std::path::PathBuf::from(p).join("BNMB").join("updates"))
        .map_err(|e| format!("无法定位更新目录：{e}"))?;
    fs::create_dir_all(&base).map_err(|e| format!("创建更新目录失败：{e}"))?;
    let target = base.join(&safe_name);
    fs::write(&target, &data).map_err(|e| format!("保存安装包失败：{e}"))?;
    Ok(target.to_string_lossy().to_string())
}

/// 返回当前运行的可执行文件路径，供安装完成后重启使用。
#[cfg(target_os = "windows")]
#[tauri::command]
fn get_current_exe() -> Result<String, String> {
    std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .map_err(|e| format!("无法获取当前程序路径：{e}"))
}

/// 静默安装 Windows 更新并在安装完成后重启应用。
/// 通过脱离当前进程的 PowerShell 脚本延迟执行，避免文件占用导致安装失败。
#[cfg(target_os = "windows")]
#[tauri::command]
fn launch_windows_updater(
    app: tauri::AppHandle,
    installer_path: String,
    exe_path: String,
) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const DETACHED_NO_WINDOW: u32 = 0x0800_0000 | 0x0000_0008;

    let ps_quote = |s: &str| s.replace('\'', "''");
    let install_cmd = if installer_path.to_ascii_lowercase().ends_with(".msi") {
        format!("Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', '{0}', '/qn', '/norestart') -Wait", ps_quote(&installer_path))
    } else {
        format!("Start-Process -FilePath '{0}' -ArgumentList '/S' -Wait", ps_quote(&installer_path))
    };
    let script = format!(
        "Start-Sleep -Milliseconds 900\n{install_cmd}\nStart-Process -FilePath '{0}'\n",
        ps_quote(&exe_path)
    );
    let temp_dir = std::env::temp_dir();
    let script_path = temp_dir.join("bnmb-update-run.ps1");
    fs::write(&script_path, script).map_err(|e| format!("写入更新脚本失败：{e}"))?;

    let mut child = std::process::Command::new("powershell");
    child
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-File",
            &script_path.to_string_lossy(),
        ])
        .creation_flags(DETACHED_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("启动更新程序失败：{e}"))?;
    drop(child);
    app.exit(0);
    Ok(())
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
            os_platform,
            list_fonts,
            speak_system,
            #[cfg(target_os = "windows")]
            save_windows_installer,
            #[cfg(target_os = "windows")]
            get_current_exe,
            #[cfg(target_os = "windows")]
            launch_windows_updater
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
