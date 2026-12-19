/**
 * 应用字体与字号偏好。
 * - system：系统默认无衬线字体
 * - serif：内置思源宋体（离线可用）
 * - custom:<字体名>：用户在本机安装的任意字体
 */
export type AppFont = "system" | "serif" | `custom:${string}`;

export const FONT_LABELS: Record<"system" | "serif", string> = {
  system: "系统默认",
  serif: "思源宋体（内置）",
};

const FONT_STORAGE_KEY = "bnmb-font";
const SCALE_STORAGE_KEY = "bnmb-font-scale";

/** 字号缩放范围，100 表示默认大小 */
export const FONT_SCALE_MIN = 85;
export const FONT_SCALE_MAX = 130;
export const FONT_SCALE_DEFAULT = 100;

export function isAppFont(value: unknown): value is AppFont {
  if (value === "system" || value === "serif") return true;
  return typeof value === "string" && value.startsWith("custom:") && value.length > 7;
}

/** 读取字体偏好；未设置或存储不可用时使用系统默认 */
export function loadFont(): AppFont {
  if (typeof localStorage === "undefined") return "system";
  try {
    const raw = localStorage.getItem(FONT_STORAGE_KEY);
    return isAppFont(raw) ? raw : "system";
  } catch {
    return "system";
  }
}

/** 保存字体偏好；隐私模式等写入失败时静默忽略 */
export function saveFont(font: AppFont): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(FONT_STORAGE_KEY, font);
  } catch {
    // 存储不可用不影响当前会话内的字体切换
  }
}

/** 读取字号缩放百分比（85~130），非法值回退 100 */
export function loadFontScale(): number {
  if (typeof localStorage === "undefined") return FONT_SCALE_DEFAULT;
  try {
    const raw = localStorage.getItem(SCALE_STORAGE_KEY);
    const value = raw === null ? NaN : Number(raw);
    if (!Number.isFinite(value)) return FONT_SCALE_DEFAULT;
    return Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, Math.round(value)));
  } catch {
    return FONT_SCALE_DEFAULT;
  }
}

export function saveFontScale(scale: number): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(SCALE_STORAGE_KEY, String(scale));
  } catch {
    // 忽略存储失败
  }
}

/** 把字体名安全地放进 CSS font-family 字符串 */
function quoteFontName(name: string): string {
  return `"${name.replace(/[\\"]/g, "\\$&")}"`;
}

/** 生成 CSS font-family 值；自定义字体后面保留系统字体作为回退 */
export function fontFamilyCss(font: AppFont): string {
  if (font === "serif") {
    return '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "SimSun", serif';
  }
  if (font.startsWith("custom:")) {
    return `${quoteFontName(font.slice(7))}, system-ui, sans-serif`;
  }
  return 'system-ui, -apple-system, "Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';
}

/** 把字体与字号写入 <html>，由 CSS 变量应用到整个界面 */
export function applyFont(font: AppFont, scale: number): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.font = font === "serif" ? "serif" : font === "system" ? "system" : "custom";
  root.style.setProperty("--app-font-family", fontFamilyCss(font));
  root.style.setProperty("--font-scale", String(scale / 100));
}
