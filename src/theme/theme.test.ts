import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyTheme,
  isDarkTheme,
  resolveTheme,
  THEME_MODES,
  THEME_SWATCHES,
} from "./theme";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveTheme", () => {
  it("跟随系统时取系统偏好", () => {
    expect(resolveTheme("system", "dark")).toBe("dark");
    expect(resolveTheme("system", "light")).toBe("light");
  });

  it("固定主题忽略系统偏好", () => {
    expect(resolveTheme("light", "dark")).toBe("light");
    expect(resolveTheme("nord", "light")).toBe("nord");
    expect(resolveTheme("violet", "light")).toBe("violet");
  });
});

describe("applyTheme", () => {
  it("无 document 环境不抛异常，返回实际生效主题", () => {
    expect(applyTheme("dark")).toBe("dark");
    expect(applyTheme("sepia")).toBe("sepia");
  });

  it("写入 data-theme 与 color-scheme", () => {
    const dataset: Record<string, string> = {};
    const style: Record<string, string> = {};
    vi.stubGlobal("document", { documentElement: { dataset, style } });
    expect(applyTheme("nord")).toBe("nord");
    expect(dataset.theme).toBe("nord");
    expect(style.colorScheme).toBe("dark");
    expect(applyTheme("sepia")).toBe("sepia");
    expect(style.colorScheme).toBe("light");
  });
});

describe("主题配置", () => {
  it("包含跟随系统、浅色、深色与四种扩展主题", () => {
    expect([...THEME_MODES]).toEqual([
      "system",
      "light",
      "dark",
      "sepia",
      "nord",
      "violet",
      "forest",
    ]);
  });

  it("每个主题都有色卡", () => {
    for (const mode of THEME_MODES) {
      expect(THEME_SWATCHES[mode]).toHaveLength(2);
    }
  });

  it("深色系判定正确", () => {
    expect(isDarkTheme("dark")).toBe(true);
    expect(isDarkTheme("nord")).toBe(true);
    expect(isDarkTheme("violet")).toBe(true);
    expect(isDarkTheme("forest")).toBe(true);
    expect(isDarkTheme("light")).toBe(false);
    expect(isDarkTheme("sepia")).toBe(false);
  });
});
