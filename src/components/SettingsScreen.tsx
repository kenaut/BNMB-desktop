import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { playSound } from "../audio/sound";
import appIconUrl from "../../favicon.svg";
import AccountSettings from "./AccountSettings";
import LegalDialog from "./LegalDialog";
import type { LegalDocument } from "../legal/documents";
import ProfilePage from "./ProfilePage";
import { loadProgress, saveProgress, SETTINGS_APPLIED_EVENT } from "../storage/persistence";
import type { PracticeMode, Preferences, ThemeMode } from "../storage/progress";
import type { AppFont } from "../theme/font";
import {
  FONT_LABELS,
  FONT_SCALE_DEFAULT,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
  isAppFont,
} from "../theme/font";
import { THEME_LABELS, THEME_MODES, THEME_SWATCHES } from "../theme/theme";
import {
  clearTtsConfig,
  getInitialTtsConfig,
  isTtsReady,
  saveTtsConfig,
  SYSTEM_TTS_CONFIG,
  type TtsConfig,
} from "../tts/config";
import { getTtsProvider, TTS_PROVIDERS, type TtsProviderId } from "../tts/providers";
import { playSpeech } from "../tts/speech";
import { getSystemTtsStatus, type SystemTtsStatus } from "../tts/systemSpeech";
import { checkUpdateAndOpen, getDesktopVersion, listSystemFonts } from "../desktop/bridge";
import { isWindowsDesktop } from "../desktop/updater";
import UpdateScreen, { type UpdateWatcherState } from "./UpdateScreen";

const MODE_INFO: Record<PracticeMode, { title: string; desc: string }> = {
  adventure: {
    title: "闯关模式",
    desc: "从ます・ない・て・た四种基础形态起步，掌握后逐批解锁新形态，循序渐进。",
  },
  free: {
    title: "自由模式",
    desc: "全部 11 种活用形态直接开放，随意练习，适合已掌握大部分形态的学习者。",
  },
};

/** 做题偏好开关定义 */
const PREF_ITEMS: Array<{ key: keyof Preferences; title: string; desc: string }> = [
  {
    key: "showFurigana",
    title: "假名显示",
    desc: "在汉字上方标注振假名；关闭后只显示汉字，更接近真实考试。",
  },
  {
    key: "showFormLabel",
    title: "形态显示",
    desc: "显示本题考查的目标形态徽章（如「て形」）。",
  },
  {
    key: "showVerbType",
    title: "动词属性",
    desc: "显示动词类别（五段 / 一段 / サ变 / カ变）。",
  },
  {
    key: "showSpecialTag",
    title: "特例标签",
    desc: "标注特殊变化（如 行く 的促音便例外、ある 的特殊否定与可能形）。",
  },
  {
    key: "showGrammarTranslation",
    title: "语法句意",
    desc: "在语法活用题中显示句子的中文意思（不泄露填空答案）。",
  },
];

/** 开发者与反馈入口（设置页最底部） */
const DEVELOPER_LINKS: Array<{ label: string; href: string }> = [
  { label: "开发者个人网站", href: "https://kenaut.dev/" },
  { label: "开发者 B 站主页", href: "https://space.bilibili.com/1143704671" },
  { label: "开发者小红书主页", href: "https://xhslink.com/o/AhrmlPRwvla" },
  { label: "爱发电支持", href: "https://afdian.com/a/BNMB-LOVE" },
  { label: "联系邮箱 kenaut1029@outlook.com", href: "mailto:kenaut1029@outlook.com" },
  {
    label: "QQ 群：砚兴名联·Creative Nexus",
    href: "https://qun.qq.com/universal-share/share?ac=1&authKey=Z%2FazzAYK5LgeKYN24QaRHBpUV%2F5o%2FSK9rpyLDEODcI7X6%2BM3MkMmLbJ%2BbZaSBGlq&busi_data=eyJncm91cENvZGUiOiIxMDU0NDU2OTQ0IiwidG9rZW4iOiIvT3E2ajhlWEZ6VkpnWUFqbHhWaWVNTzN5QURXN28zLzBmU2k0RmRBb2VBbEk4WjlRb2xLTTRJUDhETUoxdUZwIiwidWluIjoiMzk3NjgzNDk0NiJ9&data=3iHiWcCRy3izdcMtW0aVZ23mFbhfU0ugOfLATpQgpv55oSHiMmM4kxSNX9Xs_WvHB6py-AC4h9Gun1UlqjmeZA&svctype=4&tempid=h5_group_info",
  },
];

/** 把练习模式写入存档（存储不可用时调用方仍会更新本地状态） */
function persistMode(mode: PracticeMode) {
  saveProgress({ ...loadProgress(), practiceMode: mode });
}

/** 两种模式的选择卡片：设置页与首开弹窗共用 */
function ModeCards({
  current,
  onPick,
}: {
  current: PracticeMode | undefined;
  onPick: (mode: PracticeMode) => void;
}) {
  const modes: PracticeMode[] = ["adventure", "free"];
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {modes.map((mode) => {
        const active = current === mode;
        return (
          <button
            key={mode}
            onClick={() => onPick(mode)}
            style={{
              textAlign: "left",
              cursor: "pointer",
              backgroundColor: active ? "var(--accent-bg)" : "var(--surface)",
              border: active ? "2px solid var(--accent)" : "1px solid var(--border)",
              borderRadius: 8,
              padding: "16px 20px",
              color: "var(--text)",
            }}
          >
            <span style={{ fontSize: 18, fontWeight: 600, marginRight: 8 }}>
              {MODE_INFO[mode].title}
            </span>
            {active && (
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--accent)",
                  border: "1px solid var(--accent)",
                  borderRadius: 10,
                  padding: "1px 8px",
                }}
              >
                当前
              </span>
            )}
            <p style={{ margin: "8px 0 0", fontSize: 14, color: "var(--text-secondary)" }}>
              {MODE_INFO[mode].desc}
            </p>
          </button>
        );
      })}
    </div>
  );
}

/** 首次打开的模式选择弹窗（practiceMode 未设置时显示，必须选择后进入） */
export function ModeSelectModal({ onChoose }: { onChoose: (mode: PracticeMode) => void }) {
  return (
    <div
      className="overlay-fade"
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "var(--overlay)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
        zIndex: 100,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="选择练习模式"
        className="modal-pop"
        style={{
          backgroundColor: "var(--surface)",
          borderRadius: 12,
          padding: 24,
          maxWidth: 480,
          width: "100%",
        }}
      >
        <h2 style={{ margin: "0 0 8px", fontSize: 22 }}>选择练习模式</h2>
        <p style={{ margin: "0 0 16px", fontSize: 14, color: "var(--text-secondary)" }}>
          两种模式随时可以在「设置」页切换，学习进度两种模式通用。
        </p>
        <ModeCards current={undefined} onPick={onChoose} />
      </div>
    </div>
  );
}

/** 各主题的说明文字 */
const THEME_INFO: Record<ThemeMode, string> = {
  system: "跟随设备 / 浏览器的深浅色设置自动切换。",
  light: "始终使用浅色界面。",
  dark: "始终使用深色界面，适合夜间练习。",
  sepia: "暖白纸张配色，长时间阅读更柔和。",
  nord: "冷蓝极光配色，低对比更护眼。",
  violet: "紫色夜色配色，适合夜间练习。",
  forest: "墨绿自然配色，降低视觉疲劳。",
};

/** 主题预览用的固定色（不跟随当前主题，保证每种方案都能看出效果） */
const THEME_PREVIEW: Record<ThemeMode, { bg: string; surface: string; text: string; accent: string }> = {
  system: { bg: "#f7f7f5", surface: "#0d1117", text: "#57606a", accent: "#0969da" },
  light: { bg: "#f7f7f5", surface: "#ffffff", text: "#1f2328", accent: "#0969da" },
  dark: { bg: "#0d1117", surface: "#161b22", text: "#e6edf3", accent: "#4493f8" },
  sepia: { bg: "#f6efe2", surface: "#fffaf0", text: "#3b2f1e", accent: "#a16207" },
  nord: { bg: "#0f172a", surface: "#16213a", text: "#e2e8f0", accent: "#5eead4" },
  violet: { bg: "#1b1230", surface: "#251a3d", text: "#f3e8ff", accent: "#c084fc" },
  forest: { bg: "#10231b", surface: "#162b22", text: "#e7f5ec", accent: "#4ade80" },
};

function ThemePreview({ mode }: { mode: ThemeMode }) {
  const schemes: ThemeMode[] = mode === "system" ? ["light", "dark"] : [mode];
  return (
    <span
      aria-hidden
      style={{
        display: "flex",
        marginTop: 10,
        border: "1px solid #d0d7de",
        borderRadius: 6,
        overflow: "hidden",
        height: 46,
      }}
    >
      {schemes.map((s) => (
        <span
          key={s}
          style={{
            flex: 1,
            backgroundColor: THEME_PREVIEW[s].bg,
            padding: "7px 8px",
            display: "flex",
            flexDirection: "column",
            gap: 5,
          }}
        >
          <span
            style={{
              height: 6,
              width: "60%",
              borderRadius: 3,
              backgroundColor: THEME_PREVIEW[s].text,
              opacity: 0.85,
            }}
          />
          <span
            style={{
              height: 12,
              borderRadius: 3,
              backgroundColor: THEME_PREVIEW[s].surface,
              border: `1px solid ${THEME_PREVIEW[s].accent}`,
            }}
          />
        </span>
      ))}
    </span>
  );
}

/** 主题选择卡片（跟随系统 / 浅色 / 深色） */
function AppearanceCards({
  current,
  onPick,
}: {
  current: ThemeMode;
  onPick: (mode: ThemeMode) => void;
}) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {THEME_MODES.map((mode) => {
        const active = current === mode;
        return (
          <button
            key={mode}
            onClick={() => onPick(mode)}
            aria-pressed={active}
            style={{
              textAlign: "left",
              cursor: "pointer",
              backgroundColor: active ? "var(--accent-bg)" : "var(--surface)",
              border: active ? "2px solid var(--accent)" : "1px solid var(--border)",
              borderRadius: 8,
              padding: "16px 20px",
              color: "var(--text)",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                aria-hidden
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: "50%",
                  background: THEME_SWATCHES[mode][0],
                  border: `2px solid ${THEME_SWATCHES[mode][1]}`,
                  flexShrink: 0,
                }}
              />
              <span style={{ fontSize: 18, fontWeight: 600 }}>{THEME_LABELS[mode]}</span>
              {active && (
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: "var(--accent)",
                    border: "1px solid var(--accent)",
                    borderRadius: 10,
                    padding: "1px 8px",
                  }}
                >
                  当前
                </span>
              )}
            </span>
            <p style={{ margin: "8px 0 0", fontSize: 14, color: "var(--text-secondary)" }}>
              {THEME_INFO[mode]}
            </p>
            <ThemePreview mode={mode} />
          </button>
        );
      })}
    </div>
  );
}

interface SettingsScreenProps {
  themeMode: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  /** 当前应用字体（系统默认 / 内置思源宋体 / 本机字体） */
  appFont: AppFont;
  onFontChange: (font: AppFont) => void;
  /** 界面字号缩放百分比（85~130） */
  fontScale: number;
  onFontScaleChange: (scale: number) => void;
  onResetFont: () => void;
  /** 液态玻璃外观（默认关闭，关闭时使用原外观） */
  glassEnabled: boolean;
  onGlassChange: (enabled: boolean) => void;
  /** Windows 自动更新 watcher（由 App 顶层统一持有，避免重复检查与弹窗） */
  updateWatcher?: UpdateWatcherState;
}

/** TTS 表单字段样式 */
const ttsLabelStyle = { display: "grid", gap: 4, fontSize: 14 } as const;
/** TTS 页次要按钮（重新检测 / 系统设置 / 清除配置共用） */
const secondaryBtnStyle = {
  padding: "8px 16px",
  fontSize: 14,
  borderRadius: 6,
  border: "1px solid var(--border)",
  backgroundColor: "var(--surface)",
  color: "var(--text)",
  cursor: "pointer",
} as const;
const ttsInputStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 12px",
  fontSize: 14,
  border: "1px solid var(--border)",
  borderRadius: 6,
  outline: "none",
  backgroundColor: "var(--surface)",
  color: "var(--text)",
} as const;

/** 设置页统一卡片容器 */
const cardStyle: React.CSSProperties = {
  backgroundColor: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  padding: 20,
};

const sectionTitleStyle: React.CSSProperties = { margin: "0 0 4px", fontSize: 18 };
const sectionDescStyle: React.CSSProperties = {
  margin: "0 0 16px",
  fontSize: 13,
  color: "var(--text-secondary)",
  lineHeight: 1.6,
};

/** 关于页内的法律条款入口行 */
const legalRowStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 10,
  width: "100%",
  minHeight: 48,
  padding: "10px 2px",
  background: "none",
  border: "none",
  cursor: "pointer",
  color: "var(--text)",
  fontSize: 14,
  textAlign: "left",
};

/** 列表入口图标底座 */
function RowIcon({ children }: { children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      style={{
        width: 38,
        height: 38,
        borderRadius: 10,
        backgroundColor: "var(--accent-bg)",
        color: "var(--accent)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {children}
    </span>
  );
}

/** 列表入口：左侧图标、标题与说明，右侧状态与箭头 */
function SettingsRow({
  icon,
  title,
  desc,
  trailing,
  trailingAccent,
  divider,
  onClick,
}: {
  icon?: React.ReactNode;
  title: string;
  desc?: string;
  trailing?: string;
  /** 右侧文字是否强调显示（如「发现新版本」） */
  trailingAccent?: boolean;
  divider?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        width: "100%",
        minHeight: 56,
        padding: "12px 16px",
        background: "none",
        border: "none",
        borderTop: divider ? "1px solid var(--border-muted)" : "none",
        cursor: "pointer",
        textAlign: "left",
        color: "var(--text)",
      }}
    >
      {icon}
      <span style={{ flex: 1, minWidth: 0, display: "grid", gap: 2 }}>
        <span style={{ fontSize: 15, fontWeight: 600 }}>{title}</span>
        {desc && (
          <span
            style={{
              fontSize: 12,
              color: "var(--text-secondary)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {desc}
          </span>
        )}
      </span>
      {trailing && (
        <span
          style={{
            fontSize: 13,
            flexShrink: 0,
            ...(trailingAccent
              ? { color: "var(--accent)", fontWeight: 600 }
              : { color: "var(--text-tertiary)" }),
          }}
        >
          {trailing}
        </span>
      )}
      <span aria-hidden style={{ fontSize: 16, color: "var(--text-tertiary)", flexShrink: 0 }}>
        ›
      </span>
    </button>
  );
}

/** 二级页面标题与返回 */
function PageHeader({
  title,
  desc,
  backLabel,
  onBack,
}: {
  title: string;
  desc?: string;
  backLabel?: string;
  onBack: () => void;
}) {
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <button
        onClick={onBack}
        style={{
          justifySelf: "start",
          border: "none",
          background: "none",
          color: "var(--accent)",
          cursor: "pointer",
          fontSize: 14,
          padding: 0,
        }}
      >
        ← {backLabel ?? "返回设置"}
      </button>
      <h2 style={{ margin: "6px 0 0", fontSize: 22 }}>{title}</h2>
      {desc && (
        <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.6 }}>
          {desc}
        </p>
      )}
    </div>
  );
}

/** 设置页：练习模式 + 界面外观 + 音量控制 + AI 接入 + 做题偏好（立即生效） */
export default function SettingsScreen({
  themeMode,
  onThemeChange,
  appFont,
  onFontChange,
  fontScale,
  onFontScaleChange,
  onResetFont,
  glassEnabled,
  onGlassChange,
  updateWatcher,
}: SettingsScreenProps) {
  const [isWindows, setIsWindows] = useState(false);

  useEffect(() => {
    void isWindowsDesktop().then(setIsWindows);
  }, []);
  const [page, setPage] = useState<
    | "main"
    | "profile"
    | "practice"
    | "general"
    | "appearance"
    | "volume"
    | "tts"
    | "about"
    | "update"
  >("main");
  // 子页面切换：先淡出当前页，再切换并淡入新页面（与网页端一致）
  const [pageFading, setPageFading] = useState(false);
  const pageFadeTimerRef = useRef<number | null>(null);
  const goPage = useCallback(
    (next: typeof page) => {
      if (next === page) return;
      setPageFading(true);
      if (pageFadeTimerRef.current !== null) window.clearTimeout(pageFadeTimerRef.current);
      pageFadeTimerRef.current = window.setTimeout(() => {
        pageFadeTimerRef.current = null;
        setPage(next);
        setPageFading(false);
      }, 120);
    },
    [page],
  );
  useEffect(
    () => () => {
      if (pageFadeTimerRef.current !== null) window.clearTimeout(pageFadeTimerRef.current);
    },
    [],
  );
  /** 各子页面统一的根样式：切换时淡出 / 淡入 */
  const pageStyle: CSSProperties = {
    display: "grid",
    gap: 16,
    opacity: pageFading ? 0 : 1,
    transition: "opacity 120ms var(--ease-out)",
  };
  /** 关于页内打开的用户协议 / 隐私政策 */
  const [legalDoc, setLegalDoc] = useState<LegalDocument["id"] | null>(null);
  const [mode, setMode] = useState<PracticeMode | undefined>(
    () => loadProgress().practiceMode,
  );
  const [prefs, setPrefs] = useState<Preferences>(() => loadProgress().preferences);
  const [soundVolume, setSoundVolume] = useState(() => loadProgress().soundVolume);
  const [tts, setTts] = useState<TtsConfig>(() => getInitialTtsConfig());
  const [systemTtsStatus, setSystemTtsStatus] = useState<SystemTtsStatus | null>(null);
  const [ttsTesting, setTtsTesting] = useState(false);
  const [ttsMessage, setTtsMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [version, setVersion] = useState("");
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [systemFonts, setSystemFonts] = useState<string[]>([]);
  useEffect(() => {
    void getDesktopVersion().then(setVersion);
  }, []);

  useEffect(() => {
    void getSystemTtsStatus().then(setSystemTtsStatus);
  }, []);

  useEffect(() => {
    void listSystemFonts().then(setSystemFonts);
  }, []);

  const handleCheckUpdate = async () => {
    if (isWindows) {
      goPage("update");
      return;
    }
    setUpdateMessage("正在检查更新…");
    const release = await checkUpdateAndOpen(version);
    setUpdateMessage(
      release
        ? `发现新版本 v${release.version}，已打开发布页。`
        : "已是最新版本，已打开发布页。",
    );
  };

  // 云同步写入远端设置后刷新本页展示（不触发上传）
  useEffect(() => {
    const onApplied = () => {
      const p = loadProgress();
      setMode(p.practiceMode);
      setPrefs(p.preferences);
      setSoundVolume(p.soundVolume);
    };
    window.addEventListener(SETTINGS_APPLIED_EVENT, onApplied);
    return () => window.removeEventListener(SETTINGS_APPLIED_EVENT, onApplied);
  }, []);

  const pick = (m: PracticeMode) => {
    persistMode(m);
    setMode(m);
  };

  const togglePref = (key: keyof Preferences, value: boolean) => {
    const next = { ...prefs, [key]: value };
    saveProgress({ ...loadProgress(), preferences: next });
    setPrefs(next);
  };

  const changeVolume = (value: number) => {
    saveProgress({ ...loadProgress(), soundVolume: value });
    setSoundVolume(value);
  };

  /** 切换服务商：自动带出预设；系统语音无需验证即可启用 */
  const changeProvider = (id: TtsProviderId) => {
    const preset = getTtsProvider(id);
    const next: TtsConfig = {
      ...tts,
      provider: id,
      baseUrl: preset.baseUrl,
      model: preset.model,
      voice: preset.voice,
      verified: preset.local === true,
    };
    setTts(next);
    saveTtsConfig(next);
    setTtsMessage(null);
  };

  /** 修改连接字段后必须重新测试，旧的「可用」状态作废 */
  const patchTtsField = (
    patch: Partial<Pick<TtsConfig, "baseUrl" | "apiKey" | "model" | "voice">>,
  ) => {
    const next = { ...tts, ...patch, verified: false };
    setTts(next);
    saveTtsConfig(next);
    setTtsMessage(null);
  };

  const patchTtsVolume = (volume: number) => {
    const next = { ...tts, volume };
    setTts(next);
    saveTtsConfig(next);
  };

  /** 测试连接：成功则启用朗读并试听，失败保留输入但保持未启用 */
  const testTts = async () => {
    if (tts.provider === "system") {
      setTtsTesting(true);
      setTtsMessage(null);
      try {
        await playSpeech("書きます", tts);
        setTtsMessage({ ok: true, text: "系统语音已启用。" });
      } catch (err) {
        setTtsMessage({
          ok: false,
          text: err instanceof Error ? err.message : "系统朗读失败，请检查语音引擎。",
        });
      } finally {
        setTtsTesting(false);
      }
      return;
    }
    if (
      tts.baseUrl.trim() === "" ||
      tts.apiKey.trim() === "" ||
      tts.model.trim() === "" ||
      tts.voice.trim() === ""
    ) {
      setTtsMessage({ ok: false, text: "请先填写接口地址、API Key、模型与音色。" });
      return;
    }
    setTtsTesting(true);
    setTtsMessage(null);
    try {
      await playSpeech("書きます", tts);
      const next = { ...tts, verified: true };
      setTts(next);
      saveTtsConfig(next);
      setTtsMessage({ ok: true, text: "连接成功，朗读已启用。" });
    } catch (err) {
      const next = { ...tts, verified: false };
      setTts(next);
      saveTtsConfig(next);
      setTtsMessage({
        ok: false,
        text: err instanceof Error ? err.message : "连接失败，请检查配置。",
      });
    } finally {
      setTtsTesting(false);
    }
  };

  const resetTts = () => {
    clearTtsConfig();
    setTts(SYSTEM_TTS_CONFIG);
    setTtsMessage(null);
  };

  if (page === "profile") {
    return (
      <div style={pageStyle}>
        <PageHeader
          title="个人中心"
          desc="账户与云同步、个人资料与学习统计；资料会随云端账号同步到其他设备。"
          onBack={() => goPage("main")}
        />
        <AccountSettings />
        <ProfilePage />
      </div>
    );
  }

  if (page === "practice") {
    return (
      <div style={pageStyle}>
        <PageHeader
          title="练习偏好设置"
          desc="练习模式与题目显示选项，修改后立即生效。"
          onBack={() => goPage("main")}
        />
        <section style={cardStyle}>
          <h2 style={sectionTitleStyle}>练习模式</h2>
          <p style={sectionDescStyle}>
            点击即可切换，历史成绩与形态掌握进度不受影响。
          </p>
          <ModeCards current={mode} onPick={pick} />
        </section>

        <section style={cardStyle}>
          <h2 style={sectionTitleStyle}>做题偏好</h2>
          <p style={sectionDescStyle}>
            控制题目界面显示的提示，默认全部开启；修改后从主页重新进入练习即生效。
          </p>
          {PREF_ITEMS.map((item) => (
            <label
              key={item.key}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 12,
                padding: "12px 0",
                borderTop: "1px solid var(--border-muted)",
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={prefs[item.key]}
                onChange={(e) => togglePref(item.key, e.target.checked)}
                style={{
                  marginTop: 3,
                  width: 18,
                  height: 18,
                  accentColor: "var(--accent)",
                  cursor: "pointer",
                }}
              />
              <span>
                <span style={{ fontSize: 15, fontWeight: 600 }}>{item.title}</span>
                <span
                  style={{
                    display: "block",
                    fontSize: 13,
                    color: "var(--text-secondary)",
                    marginTop: 2,
                  }}
                >
                  {item.desc}
                </span>
              </span>
            </label>
          ))}
        </section>
      </div>
    );
  }

  if (page === "update" && updateWatcher) {
    return (
      <div style={pageStyle}>
        <PageHeader
          title="检查更新"
          desc="Windows 端检测到新版本后可一键自动更新并重启。"
          onBack={() => goPage("main")}
        />
        <UpdateScreen currentVersion={version} watcher={updateWatcher} />
      </div>
    );
  }

  if (page === "general") {
    return (
      <div style={pageStyle}>
        <PageHeader
          title="通用设置"
          desc="界面外观、字体、声音与朗读设置。"
          onBack={() => goPage("main")}
        />
        <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
          <SettingsRow
            icon={
              <RowIcon>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M12 3.5v17" stroke="currentColor" strokeWidth="1.8" opacity=".35" />
                  <path
                    d="M12 3.5a8.5 8.5 0 0 1 0 17z"
                    fill="currentColor"
                    opacity=".18"
                  />
                </svg>
              </RowIcon>
            }
            title="界面外观"
            desc="7 种配色、字体字号与液态玻璃"
            trailing={THEME_LABELS[themeMode]}
            onClick={() => goPage("appearance")}
          />
          <SettingsRow
            divider
            icon={
              <RowIcon>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M4 9h10M18 9h2M4 15h4M12 15h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  <circle cx="16" cy="9" r="2.2" stroke="currentColor" strokeWidth="1.8" />
                  <circle cx="10" cy="15" r="2.2" stroke="currentColor" strokeWidth="1.8" />
                </svg>
              </RowIcon>
            }
            title="声音"
            desc="答题反馈提示音与音量"
            trailing={soundVolume === 0 ? "静音" : `${Math.round(soundVolume * 100)}%`}
            onClick={() => goPage("volume")}
          />
          <SettingsRow
            divider
            icon={
              <RowIcon>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path
                    d="M4 9.5v5a1 1 0 0 0 1 1h2.6L12 19V5L7.6 8.5H5a1 1 0 0 0-1 1z"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  <path d="M15.5 8.5a5 5 0 0 1 0 7M18 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                </svg>
              </RowIcon>
            }
            title="朗读（TTS）"
            desc="本地离线朗读或云端 AI 语音"
            trailing={isTtsReady(tts) ? "已启用" : "未启用"}
            onClick={() => goPage("tts")}
          />
        </section>

        <p style={{ margin: 0, fontSize: 12, color: "var(--text-tertiary)", textAlign: "center" }}>
          变にまび{version ? ` v${version}` : ""}
        </p>
      </div>
    );
  }

  if (page === "about") {
    return (
      <div style={pageStyle}>
        <PageHeader title="关于" onBack={() => goPage("main")} />

        <section
          style={{
            ...cardStyle,
            display: "grid",
            justifyItems: "center",
            textAlign: "center",
            gap: 6,
            padding: "24px 20px",
          }}
        >
          <img
            src={appIconUrl}
            alt="应用图标"
            width={64}
            height={64}
            style={{ borderRadius: 16, display: "block" }}
          />
          <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>变にまび</div>
          <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>天天变，烦不烦？</div>
          {version && (
            <span
              style={{
                marginTop: 4,
                fontSize: 12,
                color: "var(--text-secondary)",
                border: "1px solid var(--border)",
                borderRadius: 999,
                padding: "2px 12px",
              }}
            >
              版本 v{version}
            </span>
          )}
        </section>

        <section style={cardStyle}>
          <h2 style={sectionTitleStyle}>开发者与反馈</h2>
          <p style={sectionDescStyle}>关注开发者、反馈问题或加入交流群。</p>
          <div style={{ display: "grid" }}>
            {DEVELOPER_LINKS.map((link, index) => (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "12px 2px",
                  borderTop: index ? "1px solid var(--border-muted)" : "none",
                  textDecoration: "none",
                  color: "var(--text)",
                  fontSize: 14,
                }}
              >
                <span style={{ minWidth: 0, wordBreak: "break-word" }}>{link.label}</span>
                <span style={{ color: "var(--text-tertiary)", flexShrink: 0 }}>↗</span>
              </a>
            ))}
          </div>
        </section>

        <section style={cardStyle}>
          <h2 style={sectionTitleStyle}>法律条款</h2>
          <div style={{ display: "grid", marginTop: 8 }}>
            <button
              type="button"
              onClick={() => setLegalDoc("terms")}
              style={legalRowStyle}
            >
              <span>用户协议</span>
              <span style={{ color: "var(--text-tertiary)" }}>›</span>
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc("privacy")}
              style={{ ...legalRowStyle, borderTop: "1px solid var(--border-muted)" }}
            >
              <span>隐私政策</span>
              <span style={{ color: "var(--text-tertiary)" }}>›</span>
            </button>
          </div>
        </section>

        {legalDoc && <LegalDialog doc={legalDoc} onClose={() => setLegalDoc(null)} />}
      </div>
    );
  }

  if (page === "appearance") {
    return (
      <div style={pageStyle}>
        <PageHeader
          title="界面外观"
          desc="选择应用配色，修改立即生效；「跟随系统」会随设备深浅色设置自动切换。"
          backLabel="返回通用设置"
          onBack={() => goPage("general")}
        />
        <section style={cardStyle}>
          <h2 style={sectionTitleStyle}>颜色模式</h2>
          <p style={sectionDescStyle}>三种方案随时切换，预览仅用于展示效果。</p>
          <AppearanceCards current={themeMode} onPick={onThemeChange} />
        </section>

        <section style={cardStyle}>
          <h2 style={sectionTitleStyle}>液态玻璃</h2>
          <p style={sectionDescStyle}>
            iOS 26 风格液态玻璃：卡片、导航与弹窗变为半透明磨砂质感，带柔和高光与圆角；关闭则使用原外观。默认关闭。
          </p>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              cursor: "pointer",
              fontSize: 15,
            }}
          >
            <input
              type="checkbox"
              checked={glassEnabled}
              onChange={(e) => onGlassChange(e.target.checked)}
              style={{ width: 18, height: 18, accentColor: "var(--accent)", cursor: "pointer" }}
            />
            <span>启用液态玻璃</span>
            <span style={{ marginLeft: "auto", color: "var(--text-secondary)", fontSize: 13 }}>
              {glassEnabled ? "已开启" : "已关闭"}
            </span>
          </label>
        </section>

        <section style={cardStyle}>
          <h2 style={sectionTitleStyle}>字体与字号</h2>
          <p style={sectionDescStyle}>
            可选内置思源宋体或本机已安装的任意字体；字号设置会立即应用到整个软件。
          </p>

          <label style={{ display: "grid", gap: 6, fontSize: 14 }}>
            <span>字体</span>
            <select
              value={appFont}
              onChange={(e) => {
                const next = e.target.value;
                if (isAppFont(next)) onFontChange(next);
              }}
              style={ttsInputStyle}
            >
              <option value="system">{FONT_LABELS.system}</option>
              <option value="serif">{FONT_LABELS.serif}</option>
              {systemFonts.length > 0 && (
                <optgroup label="本机字体">
                  {systemFonts.map((name) => (
                    <option key={name} value={`custom:${name}`}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              )}
              {appFont.startsWith("custom:") && !systemFonts.includes(appFont.slice(7)) && (
                <option value={appFont}>{appFont.slice(7)}（当前）</option>
              )}
            </select>
          </label>

          <label style={{ display: "grid", gap: 8, fontSize: 14, marginTop: 16 }}>
            <span>
              界面字号 <strong>{fontScale}%</strong>
            </span>
            <input
              type="range"
              min={FONT_SCALE_MIN}
              max={FONT_SCALE_MAX}
              step={5}
              value={fontScale}
              onChange={(e) => onFontScaleChange(Number(e.target.value))}
              style={{ width: "100%", accentColor: "var(--accent)", cursor: "pointer" }}
            />
            <span style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-tertiary)" }}>
              <span>{FONT_SCALE_MIN}%</span>
              <span>默认 {FONT_SCALE_DEFAULT}%</span>
              <span>{FONT_SCALE_MAX}%</span>
            </span>
          </label>

          <div
            style={{
              marginTop: 16,
              padding: "12px 14px",
              border: "1px solid var(--border)",
              borderRadius: 6,
              backgroundColor: "var(--surface-subtle)",
              lineHeight: 1.7,
            }}
          >
            <div style={{ fontWeight: 600 }}>書きます · 変にまび</div>
            <div style={{ color: "var(--text-secondary)" }}>
              今日も一緒に日本語を練習しましょう。The quick brown fox jumps over the lazy dog.
            </div>
          </div>

          <button
            onClick={onResetFont}
            style={{ ...secondaryBtnStyle, marginTop: 16 }}
          >
            恢复默认字体与字号
          </button>
        </section>
      </div>
    );
  }

  if (page === "volume") {
    const percent = Math.round(soundVolume * 100);
    return (
      <div style={pageStyle}>
        <PageHeader
          title="声音"
          desc="控制答对、答错与完成训练时的提示音音量，修改立即生效。"
          backLabel="返回通用设置"
          onBack={() => goPage("general")}
        />
        <section style={cardStyle}>
          <h2 style={sectionTitleStyle}>提示音音量</h2>
          <p style={sectionDescStyle}>拖到最左边即静音，设置会保存在本机。</p>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={percent}
              onChange={(e) => changeVolume(Number(e.target.value) / 100)}
              aria-label="提示音音量"
              style={{
                flex: 1,
                accentColor: "var(--accent)",
                cursor: "pointer",
              }}
            />
            <span
              style={{
                minWidth: 52,
                textAlign: "right",
                fontVariantNumeric: "tabular-nums",
                fontWeight: 600,
              }}
            >
              {percent === 0 ? "静音" : `${percent}%`}
            </span>
          </div>
          <button
            onClick={() => playSound("correct", soundVolume)}
            disabled={soundVolume === 0}
            style={{
              marginTop: 16,
              padding: "8px 20px",
              fontSize: 14,
              borderRadius: 6,
              border: "1px solid var(--border)",
              backgroundColor: "var(--surface-subtle)",
              color: "var(--text)",
              cursor: soundVolume === 0 ? "not-allowed" : "pointer",
              opacity: soundVolume === 0 ? 0.5 : 1,
            }}
          >
            试听答对音
          </button>
        </section>
      </div>
    );
  }

  if (page === "tts") {
    const enabled = isTtsReady(tts);
    const preset = getTtsProvider(tts.provider);
    const isLocal = preset.local === true;
    return (
      <div style={pageStyle}>
        <PageHeader
          title="朗读（TTS）"
          desc="题目出现时自动朗读题面一次，答对后再朗读正确答案。"
          backLabel="返回通用设置"
          onBack={() => goPage("general")}
        />
        <section style={cardStyle}>
          <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.6 }}>
            默认使用系统语音，无需任何配置即可朗读；也可切换 OpenAI 兼容接口或 ElevenLabs / MiniMax / 通义千问等云端 AI 服务。
          </p>

          <div style={{ display: "grid", gap: 12 }}>
            <label style={ttsLabelStyle}>
              <span>服务商</span>
              <select
                value={tts.provider}
                onChange={(e) => changeProvider(e.target.value as TtsProviderId)}
                style={ttsInputStyle}
              >
                {TTS_PROVIDERS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            {preset.note && (
              <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.6 }}>
                {preset.note}
                {preset.docsUrl && (
                  <>
                    {" "}
                    <a
                      href={preset.docsUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: "var(--accent)" }}
                    >
                      查看文档
                    </a>
                  </>
                )}
              </p>
            )}
            {preset.warning && (
              <p style={{ margin: 0, fontSize: 12, color: "var(--danger)", lineHeight: 1.6 }}>
                {preset.warning}
              </p>
            )}
            {isLocal && (
              <div
                style={{
                  padding: "12px 14px",
                  borderRadius: 6,
                  border: "1px solid var(--border)",
                  backgroundColor: "var(--surface-subtle)",
                  fontSize: 13,
                  lineHeight: 1.7,
                }}
              >
                {systemTtsStatus === null ? (
                  <span style={{ color: "var(--text-secondary)" }}>正在检测系统语音引擎…</span>
                ) : systemTtsStatus.voice ? (
                  <span style={{ color: "var(--success)" }}>
                    已找到日语语音：{systemTtsStatus.voice}（系统共 {systemTtsStatus.voiceCount} 种语音）
                  </span>
                ) : (
                  <span style={{ color: "var(--warning-text)" }}>
                    {systemTtsStatus.reason ?? "未检测到日语语音，将尝试系统默认语音。"}
                  </span>
                )}
              </div>
            )}
            {!isLocal && (
              <>
            <label style={ttsLabelStyle}>
              <span>接口地址</span>
              <input
                value={tts.baseUrl}
                onChange={(e) => patchTtsField({ baseUrl: e.target.value })}
                placeholder={preset.baseUrl}
                style={ttsInputStyle}
              />
            </label>
            <label style={ttsLabelStyle}>
              <span>API Key</span>
              <input
                type="password"
                value={tts.apiKey}
                autoComplete="off"
                onChange={(e) => patchTtsField({ apiKey: e.target.value })}
                placeholder="sk-..."
                style={ttsInputStyle}
              />
            </label>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                gap: 12,
              }}
            >
              <label style={ttsLabelStyle}>
                <span>模型</span>
                <input
                  value={tts.model}
                  onChange={(e) => patchTtsField({ model: e.target.value })}
                  placeholder={preset.model}
                  style={ttsInputStyle}
                />
              </label>
              <label style={ttsLabelStyle}>
                <span>{preset.voiceLabel ?? "音色"}</span>
                <input
                  value={tts.voice}
                  onChange={(e) => patchTtsField({ voice: e.target.value })}
                  placeholder={preset.voice}
                  style={ttsInputStyle}
                />
              </label>
            </div>
              </>
            )}
            <label style={ttsLabelStyle}>
              <span>朗读音量</span>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(tts.volume * 100)}
                  onChange={(e) => patchTtsVolume(Number(e.target.value) / 100)}
                  aria-label="朗读音量"
                  style={{ flex: 1, accentColor: "var(--accent)", cursor: "pointer" }}
                />
                <span
                  style={{
                    minWidth: 52,
                    textAlign: "right",
                    fontVariantNumeric: "tabular-nums",
                    fontWeight: 600,
                  }}
                >
                  {Math.round(tts.volume * 100)}%
                </span>
              </div>
            </label>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              marginTop: 20,
              flexWrap: "wrap",
            }}
          >
            <button
              onClick={() => void testTts()}
              disabled={ttsTesting}
              className="btn-primary"
              style={{ minWidth: 140 }}
            >
              {ttsTesting ? "播放中…" : isLocal ? "试听" : "测试并启用"}
            </button>
            <button onClick={resetTts} style={secondaryBtnStyle}>
              清除配置
            </button>
            <span
              style={{
                fontSize: 13,
                color: enabled ? "var(--success)" : "var(--text-secondary)",
              }}
            >
              {enabled ? "当前已启用" : "当前未启用"}
            </span>
          </div>

          {ttsMessage && (
            <p
              style={{
                margin: "12px 0 0",
                fontSize: 13,
                color: ttsMessage.ok ? "var(--success)" : "var(--danger)",
              }}
            >
              {ttsMessage.text}
            </p>
          )}

          {!isLocal && (
            <p
              style={{
                margin: "16px 0 0",
                fontSize: 12,
                color: "var(--text-tertiary)",
                lineHeight: 1.6,
              }}
            >
              API Key 仅保存在本设备，不会写入学习进度备份；朗读请求会直接发送到你填写的服务，请注意额度消耗。
            </p>
          )}
        </section>
      </div>
    );
  }

  const nickname = loadProgress().profile.nickname;

  return (
    <div style={pageStyle}>
      <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
        <SettingsRow
          icon={
            <RowIcon>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="12" cy="8" r="3.4" stroke="currentColor" strokeWidth="1.8" />
                <path
                  d="M5 19.5c0-3.3 3.1-5.3 7-5.3s7 2 7 5.3"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </RowIcon>
          }
          title="个人中心"
          desc="账户与云同步 · 个人资料与学习统计"
          trailing={nickname}
          onClick={() => goPage("profile")}
        />
        <SettingsRow
          divider
          icon={
            <RowIcon>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M4 7h4.5M13.5 7H20M4 12h8.5M17.5 12H20M4 17h2.5M11.5 17H20"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <circle cx="11" cy="7" r="2" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="15" cy="12" r="2" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="9" cy="17" r="2" stroke="currentColor" strokeWidth="1.8" />
              </svg>
            </RowIcon>
          }
          title="练习偏好设置"
          desc="练习模式 · 做题偏好"
          onClick={() => goPage("practice")}
        />
        <SettingsRow
          divider
          icon={
            <RowIcon>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.8" />
                <path
                  d="M12 3.5v2.2M12 18.3v2.2M4.9 7.6l1.9 1.1M17.2 15.3l1.9 1.1M4.9 16.4l1.9-1.1M17.2 8.7l1.9-1.1"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </RowIcon>
          }
          title="通用设置"
          desc="界面外观 · 声音 · 朗读（TTS）"
          onClick={() => goPage("general")}
        />
      </section>

      <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
        <SettingsRow
          icon={
            <RowIcon>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path d="M20 12a8 8 0 1 1-2.3-5.6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <path d="M20 4.5V9h-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </RowIcon>
          }
          title="检查更新"
          desc={isWindows ? "检测新版本并一键自动更新重启" : "查询 GitHub 最新版本并打开发布页"}
          trailingAccent={Boolean(isWindows && updateWatcher?.info)}
          trailing={version ? `当前 v${version}` : undefined}
          onClick={() => void handleCheckUpdate()}
        />
      </section>

      {updateMessage && (
        <p role="status" style={{ margin: "10px 2px 0", fontSize: 13, color: "var(--text-secondary)" }}>
          {updateMessage}
        </p>
      )}

      <section style={{ ...cardStyle, padding: 0, overflow: "hidden" }}>
        <SettingsRow
          icon={
            <RowIcon>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
                <path d="M12 11v5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                <circle cx="12" cy="8" r="1" fill="currentColor" />
              </svg>
            </RowIcon>
          }
          title="关于"
          desc="开发者与反馈 · 用户协议与隐私政策"
          trailing={version ? `v${version}` : undefined}
          onClick={() => goPage("about")}
        />
      </section>
    </div>
  );
}

