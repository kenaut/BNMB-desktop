import type { ThemeMode } from "../storage/progress";

/** 实际生效的主题（system 已解析为 light / dark；其余为固定配色） */
export type ResolvedTheme = Exclude<ThemeMode, "system">;

/** 主题选项（设置页展示顺序） */
export const THEME_MODES: readonly ThemeMode[] = [
  "system",
  "light",
  "dark",
  "sepia",
  "nord",
  "violet",
  "forest",
];

export const THEME_LABELS: Record<ThemeMode, string> = {
  system: "跟随系统",
  light: "浅色 · 默认",
  dark: "深色 · 默认",
  sepia: "暖白纸张",
  nord: "极光蓝",
  violet: "暮紫",
  forest: "墨绿",
};

/** 设置页主题卡片上的小色块（背景 / 强调色） */
export const THEME_SWATCHES: Record<ThemeMode, readonly [string, string]> = {
  system: ["linear-gradient(135deg,#f7f7f5 50%,#0d1117 50%)", "#0969da"],
  light: ["#f7f7f5", "#0969da"],
  dark: ["#0d1117", "#4493f8"],
  sepia: ["#f6efe2", "#a16207"],
  nord: ["#0f172a", "#5eead4"],
  violet: ["#1b1230", "#c084fc"],
  forest: ["#10231b", "#4ade80"],
};

/** 后端已知的旧主题值；新增配色只保存在本机，不写入云同步设置 */
export const CLASSIC_THEMES: readonly ThemeMode[] = ["system", "light", "dark"];

/** 深色系主题（用于 color-scheme 与玻璃效果） */
export const DARK_THEMES: readonly ResolvedTheme[] = ["dark", "nord", "violet", "forest"];

/** 当前系统的深浅色偏好；无 matchMedia（测试 / 老浏览器）时按浅色处理 */
export function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** 把用户选择解析为实际主题（纯函数，便于测试） */
export function resolveTheme(mode: ThemeMode, system: "light" | "dark"): ResolvedTheme {
  return mode === "system" ? system : mode;
}

/** 判断某个实际主题是否属于深色系 */
export function isDarkTheme(theme: ResolvedTheme): boolean {
  return DARK_THEMES.includes(theme);
}

/**
 * 把主题写入 <html data-theme>，同时设置 color-scheme
 * （影响滚动条、表单控件等浏览器原生 UI）。返回实际生效的主题。
 */
export function applyTheme(mode: ThemeMode): ResolvedTheme {
  const resolved = resolveTheme(mode, getSystemTheme());
  if (typeof document !== "undefined") {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = isDarkTheme(resolved) ? "dark" : "light";
  }
  return resolved;
}

/**
 * 监听系统深浅色切换，返回取消订阅函数。
 * 仅当用户选择「跟随系统」时调用方需要订阅；回调里重新 applyTheme 即可。
 */
export function watchSystemTheme(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const handler = () => onChange();
  media.addEventListener("change", handler);
  return () => media.removeEventListener("change", handler);
}
