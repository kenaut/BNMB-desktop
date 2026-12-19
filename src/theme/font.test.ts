import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyFont,
  FONT_LABELS,
  fontFamilyCss,
  FONT_SCALE_DEFAULT,
  isAppFont,
  loadFont,
  loadFontScale,
  saveFont,
  saveFontScale,
} from "./font";

function fakeStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    map,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("字体偏好", () => {
  it("无本地存储时默认使用系统字体与 100% 字号", () => {
    expect(loadFont()).toBe("system");
    expect(loadFontScale()).toBe(FONT_SCALE_DEFAULT);
  });

  it("保存思源宋体与自定义字体后可读回", () => {
    const s = fakeStorage();
    vi.stubGlobal("localStorage", s);
    saveFont("serif");
    expect(loadFont()).toBe("serif");
    saveFont("custom:Noto Sans CJK SC");
    expect(loadFont()).toBe("custom:Noto Sans CJK SC");
  });

  it("非法字体值回退系统默认", () => {
    const s = fakeStorage({ "bnmb-font": "custom:", "bnmb-font-scale": "999" });
    vi.stubGlobal("localStorage", s);
    expect(loadFont()).toBe("system");
    expect(loadFontScale()).toBe(130);
  });

  it("字号收敛到 85~130，非法值回退 100", () => {
    const s = fakeStorage({ "bnmb-font-scale": "oops" });
    vi.stubGlobal("localStorage", s);
    expect(loadFontScale()).toBe(FONT_SCALE_DEFAULT);
    saveFontScale(60);
    expect(loadFontScale()).toBe(85);
    saveFontScale(200);
    expect(loadFontScale()).toBe(130);
  });

  it("isAppFont 只接受合法值", () => {
    expect(isAppFont("system")).toBe(true);
    expect(isAppFont("serif")).toBe(true);
    expect(isAppFont("custom:SimSun")).toBe(true);
    expect(isAppFont("custom:")).toBe(false);
    expect(isAppFont("Arial")).toBe(false);
  });

  it("fontFamilyCss 正确转义自定义字体名", () => {
    expect(fontFamilyCss("serif")).toContain("Noto Serif SC");
    expect(fontFamilyCss('custom:Foo " Bar')).toContain('"Foo \\" Bar"');
    expect(fontFamilyCss("system")).toContain("system-ui");
  });

  it("applyFont 写入字体族与字号变量，无 document 时不抛异常", () => {
    const dataset: Record<string, string> = {};
    const props: Record<string, string> = {};
    vi.stubGlobal("document", {
      documentElement: {
        dataset,
        style: { setProperty: (k: string, v: string) => { props[k] = v; } },
      },
    });
    applyFont("custom:SimSun", 120);
    expect(dataset.font).toBe("custom");
    expect(props["--app-font-family"]).toContain('"SimSun"');
    expect(props["--font-scale"]).toBe("1.2");
    vi.unstubAllGlobals();
    expect(() => applyFont("system", 100)).not.toThrow();
  });

  it("字体标签包含思源宋体", () => {
    expect(FONT_LABELS.serif).toBe("思源宋体（内置）");
  });
});
