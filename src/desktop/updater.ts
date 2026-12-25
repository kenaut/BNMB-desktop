/**
 * Windows 桌面端自动更新：检测 GitHub Release、下载静默安装包并重启应用。
 * 非 Windows / 浏览器预览下所有入口直接返回，保持其它端行为不变。
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { fetch as httpFetch } from "@tauri-apps/plugin-http";
import { checkLatestRelease, isNewerVersion, type ReleaseAsset, type ReleaseInfo } from "./bridge";

const LAST_CHECK_KEY = "bnmb-desktop-update-check";
const IGNORE_VERSION_KEY = "bnmb-desktop-update-ignore";
/** 启动自动检查节流：6 小时 */
export const UPDATE_CHECK_THROTTLE_MS = 6 * 60 * 60 * 1000;

export interface WindowsUpdateInfo {
  release: ReleaseInfo;
  asset: ReleaseAsset;
}

/** 仅 Windows 的 Tauri 桌面端返回 true */
export async function isWindowsDesktop(): Promise<boolean> {
  if (!isTauri()) return false;
  try {
    return (await invoke<string>("os_platform")) === "windows";
  } catch {
    return false;
  }
}

export function shouldAutoCheckUpdate(): boolean {
  try {
    const last = Number(localStorage.getItem(LAST_CHECK_KEY) || 0);
    return !Number.isFinite(last) || Date.now() - last >= UPDATE_CHECK_THROTTLE_MS;
  } catch {
    return true;
  }
}

export function markUpdateChecked(): void {
  try {
    localStorage.setItem(LAST_CHECK_KEY, String(Date.now()));
  } catch {
    /* 存储不可用时静默降级 */
  }
}

export function isUpdateIgnored(version: string): boolean {
  try {
    return localStorage.getItem(IGNORE_VERSION_KEY) === version;
  } catch {
    return false;
  }
}

export function setIgnoreUpdateVersion(version: string | null): void {
  try {
    if (version) localStorage.setItem(IGNORE_VERSION_KEY, version);
    else localStorage.removeItem(IGNORE_VERSION_KEY);
  } catch {
    /* 存储不可用时静默降级 */
  }
}

/** 查询 Windows 新版本；无新版本 / 无安装包 / 已忽略时返回 null */
export async function checkWindowsUpdate(
  currentVersion: string,
  ignoreDismissed = true,
): Promise<WindowsUpdateInfo | null> {
  if (!(await isWindowsDesktop())) return null;
  const release = await checkLatestRelease();
  if (!release || !release.windowsAsset) return null;
  if (!isNewerVersion(currentVersion, release.version)) return null;
  if (ignoreDismissed && isUpdateIgnored(release.version)) return null;
  return { release, asset: release.windowsAsset };
}

/** 下载安装包 → 写入更新缓存 → 静默安装并重启（执行成功后当前进程会退出） */
export async function downloadAndLaunchUpdate(
  asset: ReleaseAsset,
  onProgress?: (percent: number) => void,
): Promise<void> {
  if (!(await isWindowsDesktop())) throw new Error("仅 Windows 端支持自动更新");
  const response = isTauri()
    ? await httpFetch(asset.url)
    : await globalThis.fetch(asset.url);
  if (!response.ok) throw new Error(`下载安装包失败（HTTP ${response.status}）`);

  const total = Number(response.headers.get("content-length") || 0);
  let bytes: Uint8Array;
  if (response.body && onProgress && total > 0) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onProgress(Math.min(99, Math.round((received / total) * 100)));
    }
    bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
  } else {
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  onProgress?.(100);

  const installerPath = await invoke<string>("save_windows_installer", {
    data: Array.from(bytes),
    fileName: asset.name,
  });
  const exePath = await invoke<string>("get_current_exe");
  await invoke("launch_windows_updater", { installerPath, exePath });
}
