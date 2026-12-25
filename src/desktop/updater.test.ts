import { beforeEach, describe, expect, it } from "vitest";
import {
  isUpdateIgnored,
  isWindowsDesktop,
  markUpdateChecked,
  setIgnoreUpdateVersion,
  shouldAutoCheckUpdate,
  UPDATE_CHECK_THROTTLE_MS,
} from "./updater";
import { isNewerVersion } from "./bridge";

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  clear() {
    this.data.clear();
  }
}

describe("Windows 自动更新偏好与节流", () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, "localStorage", {
      value: new MemoryStorage(),
      configurable: true,
    });
  });

  it("非 Tauri 环境下不启用 Windows 自动更新", async () => {
    await expect(isWindowsDesktop()).resolves.toBe(false);
  });

  it("6 小时内不重复自动检查，超过后重新检查", () => {
    expect(shouldAutoCheckUpdate()).toBe(true);
    markUpdateChecked();
    expect(shouldAutoCheckUpdate()).toBe(false);
    const originalNow = Date.now;
    Object.defineProperty(Date, "now", {
      value: () => originalNow() + UPDATE_CHECK_THROTTLE_MS + 1,
      configurable: true,
    });
    try {
      expect(shouldAutoCheckUpdate()).toBe(true);
    } finally {
      Object.defineProperty(Date, "now", { value: originalNow, writable: true, configurable: true });
    }
  });

  it("可记住并清除忽略的版本", () => {
    expect(isUpdateIgnored("1.1.0")).toBe(false);
    setIgnoreUpdateVersion("1.1.0");
    expect(isUpdateIgnored("1.1.0")).toBe(true);
    expect(isUpdateIgnored("1.2.0")).toBe(false);
    setIgnoreUpdateVersion(null);
    expect(isUpdateIgnored("1.1.0")).toBe(false);
  });

  it("版本号比较正确", () => {
    expect(isNewerVersion("1.0.0", "1.0.1")).toBe(true);
    expect(isNewerVersion("1.0.0", "1.1.0")).toBe(true);
    expect(isNewerVersion("1.0.0", "2.0.0")).toBe(true);
    expect(isNewerVersion("1.1.0", "1.0.9")).toBe(false);
    expect(isNewerVersion("1.1.0", "1.1.0")).toBe(false);
  });
});
