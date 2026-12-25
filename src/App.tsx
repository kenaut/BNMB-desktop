import { memo, useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { AccountProvider, useAccount } from "./account/AccountProvider";
import { AuthProvider } from "./auth/AuthProvider";
import AccountChooser from "./components/AccountChooser";
import AccountSyncScreen from "./components/AccountSyncScreen";
import ClassifyTraining from "./components/ClassifyTraining";
import FriendsPage from "./components/FriendsPage";
import FormsPage from "./components/FormsPage";
import GrammarTraining from "./components/GrammarTraining";
import LearnHub from "./components/LearnHub";
import LeaderboardPage from "./components/LeaderboardPage";
import SettingsScreen, { ModeSelectModal } from "./components/SettingsScreen";
import ShopPage from "./components/ShopPage";
import SyncConflictModal from "./components/SyncConflictModal";
import { UpdatePromptModal, useWindowsUpdateWatcher } from "./components/UpdateScreen";
import Training, { type PracticeActivity } from "./training/Training";
import VerbTable from "./components/VerbTable";
import { EconomyProvider } from "./economy/EconomyProvider";
import { loadProgress, saveProgress } from "./storage/persistence";
import type { PracticeMode } from "./storage/progress";
import { SyncProvider, useSync } from "./sync/SyncProvider";
import { getDesktopVersion } from "./desktop/bridge";
import { getClassifyStart } from "./training/actions";
import { useAppFont } from "./theme/useAppFont";
import { useGlass } from "./theme/useGlass";
import { useTheme } from "./theme/useTheme";

type Tab =
  | "home"
  | "learn"
  | "forms"
  | "classify"
  | "grammar"
  | "table"
  | "leaderboard"
  | "friends"
  | "shop"
  | "settings";

/** 标签页切换时淡出 / 淡入的时长（毫秒） */
const TAB_FADE_MS = 140;
/** 新页面从右侧滑入的时长（毫秒，需与 CSS 动画一致） */
const TAB_SLIDE_MS = 280;

// 各标签页保持挂载后，缓存组件实例：切换标签时未变化的页面不再重复渲染
const MemoTraining = memo(Training);
const MemoLearnHub = memo(LearnHub);
const MemoClassifyTraining = memo(ClassifyTraining);
const MemoGrammarTraining = memo(GrammarTraining);
const MemoVerbTable = memo(VerbTable);
const MemoLeaderboardPage = memo(LeaderboardPage);
const MemoFriendsPage = memo(FriendsPage);
const MemoShopPage = memo(ShopPage);
const MemoSettingsScreen = memo(SettingsScreen);

/** 应用根：登录状态 → 账户模式 → 云同步（本地模式不触发同步） */
export default function App() {
  return (
    <AuthProvider>
      <AccountProvider>
        <SyncProvider>
          <EconomyProvider>
            <AppGate />
          </EconomyProvider>
        </SyncProvider>
      </AccountProvider>
    </AuthProvider>
  );
}

/** 首次进入门禁：加载中 / 账户选择页 / 登录后首次同步 / 主界面 */
function AppGate() {
  const { entry, type } = useAccount();
  const { initialSyncDone } = useSync();
  // 同步失败或离线时允许用户先进入主界面（本机数据仍可用）
  const [skipSync, setSkipSync] = useState(false);
  // 进入云端模式后加载页至少展示 600ms，避免同步瞬间完成时闪一下就跳走
  const [gateHeldLongEnough, setGateHeldLongEnough] = useState(true);

  useEffect(() => {
    if (type !== "cloud") return;
    setGateHeldLongEnough(false);
    const timer = window.setTimeout(() => setGateHeldLongEnough(true), 600);
    return () => window.clearTimeout(timer);
  }, [type]);

  if (entry === "loading") {
    return (
      <main className="app-shell gate-shell">
        <p style={{ fontSize: 14, color: "var(--text-secondary)" }}>正在检查账户状态…</p>
      </main>
    );
  }
  if (entry === "chooser") return <AccountChooser />;
  // 云端账户登录后先完成首次同步（或处理冲突）再进入主界面
  if (type === "cloud" && !skipSync && (!initialSyncDone || !gateHeldLongEnough)) {
    return (
      <>
        <AccountSyncScreen onSkip={() => setSkipSync(true)} />
        <SyncConflictModal />
      </>
    );
  }
  return <AppShell />;
}

function AppShell() {
  const [tab, setTab] = useState<Tab>("home");
  // 已访问过的标签页保持挂载（keep-alive），避免切换时卸载重渲染造成卡顿
  const [visited, setVisited] = useState<ReadonlySet<Tab>>(() => new Set<Tab>(["home"]));
  // undefined = 用户尚未选择练习模式 → 首次打开弹窗询问
  const [mode, setMode] = useState<PracticeMode | undefined>(
    () => loadProgress().practiceMode,
  );
  // 练习进行中：隐藏左侧菜单，题目区占满窗口
  const [immersive, setImmersive] = useState(false);
  // 全屏练习时的活动类型，用于标题下方展示模式信息
  const [activity, setActivity] = useState<PracticeActivity>("scored");
  const [version, setVersion] = useState("");
  const theme = useTheme();
  const appFont = useAppFont();
  const glass = useGlass();
  /** 标签切换时的淡出 / 淡入过渡（旧页面淡出，新页面滑入） */
  const [fading, setFading] = useState(false);
  /** 新页面入场动画开关：切换完成后重新触发滑入 */
  const [entering, setEntering] = useState(false);
  const tabRef = useRef<Tab>("home");
  tabRef.current = tab;
  const immersiveRef = useRef(immersive);
  immersiveRef.current = immersive;
  const fadingRef = useRef(false);
  const fadeTimerRef = useRef<number | null>(null);
  /** 从「变形」等页面经训练桥启动训练时，记录训练结束后要返回的标签 */
  const returnTabRef = useRef<Tab | null>(null);
  /** 首次从主页启动「形态分辨」时，等形辩页挂载后再触发开局 */
  const pendingClassifyStartRef = useRef(false);

  useEffect(
    () => () => {
      if (fadeTimerRef.current !== null) window.clearTimeout(fadeTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    void getDesktopVersion().then(setVersion);
  }, []);

  /** Windows 启动自动检查更新（6 小时节流）；其它平台不触发 */
  const updateWatcher = useWindowsUpdateWatcher(version);

  useEffect(() => {
    if (tab === "classify" && pendingClassifyStartRef.current) {
      pendingClassifyStartRef.current = false;
      getClassifyStart()?.();
    }
  }, [tab]);

  const handleImmersiveChange = useCallback(
    (value: boolean, nextActivity: PracticeActivity = "scored") => {
      setImmersive(value);
      if (value) {
        setActivity(nextActivity);
        // 变形页通过训练桥启动的训练由 home 面板承载，需切到 home 才能看到题目；
        // 形辩 / 活用训练在各自面板内，不做切换
        if (tabRef.current === "forms") {
          returnTabRef.current = "forms";
          setVisited((prev) => (prev.has("home") ? prev : new Set(prev).add("home")));
          setTab("home");
        }
      } else if (returnTabRef.current !== null) {
        const back = returnTabRef.current;
        returnTabRef.current = null;
        setTab(back);
      }
    },
    [],
  );

  // 切换主标签时先淡出旧页面，再切换到目标页面
  const openTab = useCallback((next: Tab) => {
    if (immersiveRef.current) return;
    if (tabRef.current === next) return;
    if (fadingRef.current) return;
    fadingRef.current = true;
    setFading(true);
    setEntering(false);
    fadeTimerRef.current = window.setTimeout(() => {
      fadeTimerRef.current = null;
      setVisited((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
      setTab(next);
      fadingRef.current = false;
      setFading(false);
      setEntering(true);
      fadeTimerRef.current = window.setTimeout(() => {
        fadeTimerRef.current = null;
        setEntering(false);
      }, TAB_SLIDE_MS);
    }, TAB_FADE_MS);
  }, []);

  /** 信息卡上的「重新登录」跳到设置页 */
  const openSettings = useCallback(() => openTab("settings"), [openTab]);

  const chooseMode = (m: PracticeMode) => {
    saveProgress({ ...loadProgress(), practiceMode: m });
    setMode(m);
  };

  return (
    <div className={immersive ? "desktop-shell desktop-shell-immersive" : "desktop-shell"}>
      {!immersive && <Sidebar tab={tab} onNavigate={openTab} version={version} />}
      <main className={immersive ? "app-shell app-shell-immersive" : "app-shell"}>
        {/* 练习全屏时保留标题，仅隐藏副标题 */}
        <h1 style={immersive ? { fontSize: 22, margin: 0 } : { marginBottom: 4 }}>
          变にまび
        </h1>
        {immersive && (
          <p style={{ margin: "6px 0 14px", fontSize: 13, color: "var(--text-secondary)" }}>
            {activity === "wrong"
              ? "错题练习 · 不计分"
              : activity === "free"
                ? "自由练习 · 不计分"
                : activity === "classify"
                  ? "形辩训练 · 计分训练（XP 50%）"
                  : activity === "grammar"
                    ? "活用训练 · 计分训练"
                    : `${mode === "free" ? "自由模式" : "闯关模式"} · 计分训练`}
          </p>
        )}
        {!immersive && <p className="subtitle">天天变，烦不烦？</p>}

        {/* 页面容器：切换标签时旧页面淡出，新页面滑入，内容仍保持挂载 */}
        <div
          className={entering ? "page-slide-in" : undefined}
          style={{
            opacity: fading ? 0 : 1,
            transition: `opacity ${TAB_FADE_MS}ms var(--ease-out)`,
          }}
        >
          {visited.has("home") && (
            <TabPanel active={tab === "home"}>
              <MemoTraining
                active={tab === "home"}
                onImmersiveChange={handleImmersiveChange}
                onOpenSettings={openSettings}
                onStartClassify={() => {
                  if (getClassifyStart()) {
                    getClassifyStart()?.();
                  } else {
                    pendingClassifyStartRef.current = true;
                  }
                  openTab("classify");
                }}
                onOpenGrammar={() => openTab("grammar")}
              />
            </TabPanel>
          )}
          {visited.has("learn") && (
            <TabPanel active={tab === "learn"}>
              <MemoLearnHub active={tab === "learn"} />
            </TabPanel>
          )}
          {visited.has("forms") && (
            <TabPanel active={tab === "forms"}>
              <FormsPage />
            </TabPanel>
          )}
          {visited.has("classify") && (
            <TabPanel active={tab === "classify"}>
              <MemoClassifyTraining
                active={tab === "classify"}
                onImmersiveChange={handleImmersiveChange}
              />
            </TabPanel>
          )}
          {visited.has("grammar") && (
            <TabPanel active={tab === "grammar"}>
              <MemoGrammarTraining
                active={tab === "grammar"}
                onImmersiveChange={handleImmersiveChange}
              />
            </TabPanel>
          )}
          {visited.has("table") && (
            <TabPanel active={tab === "table"}>
              <MemoVerbTable />
            </TabPanel>
          )}
          {visited.has("leaderboard") && (
            <TabPanel active={tab === "leaderboard"}>
              <MemoLeaderboardPage />
            </TabPanel>
          )}
          {visited.has("friends") && (
            <TabPanel active={tab === "friends"}>
              <MemoFriendsPage />
            </TabPanel>
          )}
          {visited.has("shop") && (
            <TabPanel active={tab === "shop"}>
              <MemoShopPage />
            </TabPanel>
          )}
          {visited.has("settings") && (
            <TabPanel active={tab === "settings"}>
              <MemoSettingsScreen
                themeMode={theme.mode}
                onThemeChange={theme.changeTheme}
                appFont={appFont.font}
                onFontChange={appFont.changeFont}
                fontScale={appFont.fontScale}
                onFontScaleChange={appFont.changeFontScale}
                onResetFont={appFont.resetFont}
                glassEnabled={glass.glass}
                onGlassChange={glass.changeGlass}
                updateWatcher={updateWatcher}
              />
            </TabPanel>
          )}
        </div>

        {mode === undefined && <ModeSelectModal onChoose={chooseMode} />}
        <SyncConflictModal />
        {updateWatcher.info && (
          <UpdatePromptModal
            info={updateWatcher.info}
            downloading={updateWatcher.downloading}
            progress={updateWatcher.progress}
            error={updateWatcher.error}
            onConfirm={() => void updateWatcher.install()}
            onDismiss={(ignore) => updateWatcher.dismiss(ignore)}
          />
        )}
      </main>
    </div>
  );
}

/** 标签页面板：首次访问后保持挂载，仅用 display 控制显隐，避免反复卸载重渲染 */
function TabPanel({ active, children }: { active: boolean; children: ReactNode }) {
  return <div style={{ display: active ? "block" : "none" }}>{children}</div>;
}

/** 左侧菜单栏：按功能分组，桌面端一屏可见全部入口 */
function Sidebar({
  tab,
  onNavigate,
  version,
}: {
  tab: Tab;
  onNavigate: (tab: Tab) => void;
  version: string;
}) {
  const { type, user, identity } = useAccount();
  const accountLabel =
    type === "local"
      ? "本地用户"
      : user?.username ?? identity?.nickname ?? (type === "cloud" ? "云端用户" : "未选择账户");

  return (
    <aside className="desktop-sidebar" aria-label="主导航">
      <div className="desktop-brand">
        <span className="desktop-brand-mark" aria-hidden>変</span>
        <span className="desktop-brand-text">
          <strong>变にまび</strong>
          <small>日语动词活用训练</small>
        </span>
      </div>

      <nav className="desktop-nav">
        {NAV_GROUPS.map((group) => (
          <div className="desktop-nav-group" key={group.title}>
            <div className="desktop-nav-group-title">{group.title}</div>
            {group.items.map((item) => (
              <button
                key={item.tab}
                type="button"
                className={
                  tab === item.tab ? "desktop-nav-button desktop-nav-active" : "desktop-nav-button"
                }
                onClick={() => onNavigate(item.tab)}
                aria-current={tab === item.tab ? "page" : undefined}
                title={item.label}
              >
                <NavIcon name={item.icon} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="desktop-sidebar-footer">
        <div className="desktop-account">
          <span className="desktop-account-dot" aria-hidden />
          <span className="desktop-account-text" title={accountLabel}>{accountLabel}</span>
        </div>
        {version && <div className="desktop-version">BNMB v{version}</div>}
      </div>
    </aside>
  );
}

const NAV_GROUPS: readonly {
  title: string;
  items: readonly { tab: Tab; label: string; icon: NavIconName }[];
}[] = [
  {
    title: "训练",
    items: [
      { tab: "home", label: "首页", icon: "home" },
      { tab: "learn", label: "学习", icon: "learn" },
      { tab: "forms", label: "变形", icon: "forms" },
      { tab: "classify", label: "形辩", icon: "classify" },
      { tab: "grammar", label: "活用", icon: "grammar" },
    ],
  },
  {
    title: "数据与社区",
    items: [
      { tab: "table", label: "动词查询", icon: "search" },
      { tab: "leaderboard", label: "排行榜", icon: "trophy" },
      { tab: "friends", label: "好友", icon: "friends" },
      { tab: "shop", label: "商城", icon: "shop" },
    ],
  },
  {
    title: "系统",
    items: [{ tab: "settings", label: "设置", icon: "settings" }],
  },
] as const;

type NavIconName =
  | "home"
  | "learn"
  | "forms"
  | "classify"
  | "grammar"
  | "search"
  | "settings"
  | "trophy"
  | "friends"
  | "shop";

/** 简约线性图标（跟随 currentColor，适配深浅色主题） */
function NavIcon({ name }: { name: NavIconName }) {
  const props = {
    width: 19,
    height: 19,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "home":
      return (
        <svg {...props}>
          <path d="M3 10.8 12 3l9 7.8" />
          <path d="M5.5 9.8V21h13V9.8" />
        </svg>
      );
    case "learn":
      return (
        <svg {...props}>
          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z" />
          <path d="M4 20.5v-15" />
        </svg>
      );
    case "forms":
      return (
        <svg {...props}>
          <path d="M4 5h16M4 12h16M4 19h16" />
          <circle cx="8" cy="5" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="16" cy="12" r="1.6" fill="currentColor" stroke="none" />
          <circle cx="11" cy="19" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case "classify":
      return (
        <svg {...props}>
          <rect x="3.5" y="4" width="7" height="7" rx="1.6" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
          <path d="M14 6.5h6.5M14 11h4.5M14 16h6.5M14 20.5h4.5" />
        </svg>
      );
    case "grammar":
      return (
        <svg {...props}>
          <path d="M6 3.5h8.5L19 7.5V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" />
          <path d="M14 3.5V8h4.5" />
          <path d="M8.5 12h7M8.5 15.5h5" />
        </svg>
      );
    case "search":
      return (
        <svg {...props}>
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
      );
    case "trophy":
      return (
        <svg {...props}>
          <path d="M7 4h10v5a5 5 0 0 1-10 0Z" />
          <path d="M7 6H4v1a4 4 0 0 0 3 3.9M17 6h3v1a4 4 0 0 1-3 3.9" />
          <path d="M12 14v4M8.5 20h7M9 18h6" />
        </svg>
      );
    case "friends":
      return (
        <svg {...props}>
          <circle cx="9" cy="8" r="3" />
          <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
          <path d="M16 5.5a3 3 0 0 1 0 5.8M17 14.5a5.5 5.5 0 0 1 3.5 4.5" />
        </svg>
      );
    case "shop":
      return (
        <svg {...props}>
          <path d="M4 8h16l-1.2 12H5.2L4 8Z" />
          <path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8" />
        </svg>
      );
    case "settings":
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1" />
        </svg>
      );
  }
}
