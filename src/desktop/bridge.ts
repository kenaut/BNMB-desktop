/**
 * 桌面端原生能力适配层。
 * 在 Tauri 中调用 Rust 命令与系统对话框；在浏览器预览时自动回退到 Web API，
 * 方便 `npm run dev` 直接调试界面。
 */
import { invoke, isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { fetch as httpFetch } from "@tauri-apps/plugin-http";
import { openUrl } from "@tauri-apps/plugin-opener";

const JSON_FILTERS = [{ name: "JSON 备份", extensions: ["json"] }];

export function isDesktop(): boolean {
  return isTauri();
}

/** 让用户选择保存位置并写入备份文件；取消返回 false */
export async function saveBackupFile(fileName: string, content: string): Promise<boolean> {
  if (!isDesktop()) return false;
  try {
    const path = await save({
      title: "保存学习数据备份",
      defaultPath: fileName,
      filters: JSON_FILTERS,
    });
    if (!path) return false;
    await invoke("save_backup", { path, content });
    return true;
  } catch (error) {
    console.error("保存备份失败", error);
    return false;
  }
}

/** 打开系统文件选择框并读取备份内容；取消或失败返回 null */
export async function openBackupFile(): Promise<string | null> {
  if (!isDesktop()) return null;
  try {
    const selected = await open({
      title: "选择备份文件",
      multiple: false,
      directory: false,
      filters: JSON_FILTERS,
    });
    if (typeof selected !== "string") return null;
    return await invoke<string>("read_backup", { path: selected });
  } catch (error) {
    console.error("读取备份失败", error);
    return null;
  }
}

/** 外部链接交给系统默认浏览器，而不是在应用窗口里跳转 */
export async function openExternal(url: string): Promise<void> {
  if (!isDesktop()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  try {
    await openUrl(url);
  } catch (error) {
    console.error("打开外部链接失败，尝试浏览器窗口", error);
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

/** 读取本机已安装字体；浏览器预览时返回常见字体列表 */
export async function listSystemFonts(): Promise<string[]> {
  if (!isDesktop()) {
    return [
      "Microsoft YaHei",
      "PingFang SC",
      "Noto Sans CJK SC",
      "Noto Serif CJK SC",
      "Arial",
      "Segoe UI",
    ];
  }
  try {
    const fonts = await invoke<string[]>("list_fonts");
    return fonts.filter((name) => name.trim() !== "");
  } catch (error) {
    console.error("读取系统字体失败", error);
    return [];
  }
}

const RELEASES_URL = "https://github.com/kenaut/BNMB-desktop/releases";
const LATEST_RELEASE_API = "https://api.github.com/repos/kenaut/BNMB-desktop/releases/latest";

export interface ReleaseAsset {
  name: string;
  url: string;
  size: number;
}

export interface ReleaseInfo {
  version: string;
  url: string;
  publishedAt: string | null;
  /** Release 正文（更新日志） */
  body?: string;
  /** Windows 安装包（优先 NSIS .exe，其次 .msi） */
  windowsAsset?: ReleaseAsset | null;
}

/** 查询 GitHub 最新 Release；失败返回 null，不抛异常 */
export async function checkLatestRelease(): Promise<ReleaseInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const init = {
      headers: { Accept: "application/vnd.github+json" },
      signal: controller.signal,
    };
    const response = isDesktop()
      ? await httpFetch(LATEST_RELEASE_API, init)
      : await globalThis.fetch(LATEST_RELEASE_API, init);
    if (!response.ok) return null;
    const data = (await response.json()) as {
      tag_name?: string;
      html_url?: string;
      published_at?: string;
      body?: string;
      assets?: Array<{ name?: string; browser_download_url?: string; size?: number }>;
    };
    const version = data.tag_name?.replace(/^v/i, "").trim();
    if (!version) return null;
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const toAsset = (a: (typeof assets)[number]): ReleaseAsset | null =>
      a.name && a.browser_download_url
        ? { name: a.name, url: a.browser_download_url, size: a.size ?? 0 }
        : null;
    const nsis = assets
      .filter((a) => /\.exe$/i.test(a.name ?? ""))
      .map(toAsset)
      .find((a): a is ReleaseAsset => a !== null);
    const msi = assets
      .filter((a) => /\.msi$/i.test(a.name ?? ""))
      .map(toAsset)
      .find((a): a is ReleaseAsset => a !== null);
    return {
      version,
      url: data.html_url || RELEASES_URL,
      publishedAt: data.published_at ?? null,
      body: typeof data.body === "string" ? data.body : undefined,
      windowsAsset: nsis ?? msi ?? null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** 比较语义化版本号，返回 latest 是否大于 current */
export function isNewerVersion(current: string, latest: string): boolean {
  const parse = (value: string) =>
    value
      .split(/[.+-]/)
      .slice(0, 3)
      .map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(current);
  const b = parse(latest);
  for (let i = 0; i < 3; i += 1) {
    if (b[i] > a[i]) return true;
    if (b[i] < a[i]) return false;
  }
  return false;
}

/** 检查更新并打开发布页；返回发现的版本（查询失败时为 null） */
export async function checkUpdateAndOpen(currentVersion: string): Promise<ReleaseInfo | null> {
  const release = await checkLatestRelease();
  await openExternal(release?.url ?? RELEASES_URL);
  if (release && !isNewerVersion(currentVersion, release.version)) return null;
  return release;
}

/** 读取安装包版本；浏览器预览时使用构建时注入的版本号 */
export async function getDesktopVersion(): Promise<string> {
  if (isDesktop()) {
    try {
      const version = await invoke<string>("app_version");
      if (version) return version;
    } catch {
      /* 回退到构建时版本 */
    }
  }
  return typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "";
}

/** 把所有 http(s) 链接的点击改为系统浏览器打开 */
export function installExternalLinkHandler(): () => void {
  if (!isDesktop()) return () => {};
  const handler = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const anchor = (event.target as HTMLElement | null)?.closest("a");
    const href = anchor?.getAttribute("href");
    if (!href || !/^https?:\/\//i.test(href)) return;
    event.preventDefault();
    event.stopPropagation();
    void openExternal(href);
  };
  document.addEventListener("click", handler, true);
  return () => document.removeEventListener("click", handler, true);
}
