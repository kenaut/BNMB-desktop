import { useCallback, useEffect, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { openExternal } from "../desktop/bridge";
import {
  checkWindowsUpdate,
  downloadAndLaunchUpdate,
  isWindowsDesktop,
  markUpdateChecked,
  setIgnoreUpdateVersion,
  shouldAutoCheckUpdate,
  type WindowsUpdateInfo,
} from "../desktop/updater";

const cardStyle: CSSProperties = {
  backgroundColor: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "16px 20px",
};

const btnPrimary: CSSProperties = {
  minHeight: 38,
  padding: "7px 16px",
  fontSize: 14,
  borderRadius: 6,
  border: "1px solid var(--accent)",
  backgroundColor: "var(--accent)",
  color: "#fff",
  cursor: "pointer",
};

const btnSecondary: CSSProperties = {
  minHeight: 38,
  padding: "7px 16px",
  fontSize: 14,
  borderRadius: 6,
  border: "1px solid var(--border)",
  backgroundColor: "var(--surface-subtle)",
  color: "var(--text)",
  cursor: "pointer",
};

/** 轻量 Markdown 渲染：标题、列表、加粗、行内代码、链接、引用、分隔线 */
function renderMarkdown(text: string): ReactNode[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  return lines.map((line, index) => {
    const key = `md-${index}`;
    if (/^#{1,6}\s+/.test(line)) {
      return (
        <h4 key={key} style={{ margin: "10px 0 4px", fontSize: 15 }}>
          {inline(line.replace(/^#{1,6}\s+/, ""), key)}
        </h4>
      );
    }
    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      return (
        <div key={key} style={{ margin: "2px 0 2px 12px" }}>
          {inline(line.replace(/^\s*(?:[-*+]|\d+\.)\s+/, ""), key)}
        </div>
      );
    }
    if (/^>\s?/.test(line)) {
      return (
        <p key={key} style={{ margin: "4px 0", color: "var(--text-secondary)", borderLeft: "2px solid var(--border)", paddingLeft: 8 }}>
          {inline(line.replace(/^>\s?/, ""), key)}
        </p>
      );
    }
    if (/^---+$/.test(line.trim())) {
      return <hr key={key} style={{ border: "none", borderTop: "1px solid var(--border)", margin: "10px 0" }} />;
    }
    if (!line.trim()) return <div key={key} style={{ height: 6 }} />;
    return <p key={key} style={{ margin: "3px 0" }}>{inline(line, key)}</p>;
  });
}

function inline(text: string, prefix: string): ReactNode[] {
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|`([^`]+)`/g;
  const nodes: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  pattern.lastIndex = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const key = `${prefix}-${match.index}`;
    if (match[1] !== undefined) {
      nodes.push(
        <a key={key} href={match[2]} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>
          {match[1]}
        </a>,
      );
    } else if (match[3] !== undefined) {
      nodes.push(<strong key={key}>{match[3]}</strong>);
    } else if (match[4] !== undefined) {
      nodes.push(<code key={key}>{match[4]}</code>);
    }
    last = pattern.lastIndex;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

export interface UpdateWatcherState {
  info: WindowsUpdateInfo | null;
  checking: boolean;
  downloading: boolean;
  progress: number;
  error: string | null;
  check: (force?: boolean) => Promise<void>;
  install: () => Promise<void>;
  dismiss: (ignore: boolean) => void;
}

/** Windows 启动自动检查（6 小时节流）；非 Windows 不触发任何请求 */
export function useWindowsUpdateWatcher(currentVersion: string): UpdateWatcherState {
  const [info, setInfo] = useState<WindowsUpdateInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(
    async (force = false) => {
      if (!(await isWindowsDesktop())) return;
      if (!force && !shouldAutoCheckUpdate()) return;
      markUpdateChecked();
      setChecking(true);
      setError(null);
      try {
        const found = await checkWindowsUpdate(currentVersion, !force);
        setInfo(found);
      } catch {
        if (force) setError("检查更新失败，请检查网络后重试。");
      } finally {
        setChecking(false);
      }
    },
    [currentVersion],
  );

  useEffect(() => {
    void check(false);
  }, [check]);

  const install = useCallback(async () => {
    if (!info) return;
    setDownloading(true);
    setProgress(0);
    setError(null);
    try {
      await downloadAndLaunchUpdate(info.asset, setProgress);
    } catch {
      setError("下载或安装更新失败，请稍后重试。");
      setDownloading(false);
    }
  }, [info]);

  const dismiss = useCallback((ignore: boolean) => {
    setIgnoreUpdateVersion(ignore && info ? info.release.version : null);
    setInfo(null);
  }, [info]);

  return { info, checking, downloading, progress, error, check, install, dismiss };
}

/** 发现新版本时的确认弹窗：用户同意后自动下载、静默安装并重启 */
export function UpdatePromptModal({
  info,
  downloading,
  progress,
  error,
  onConfirm,
  onDismiss,
}: {
  info: WindowsUpdateInfo;
  downloading: boolean;
  progress: number;
  error: string | null;
  onConfirm: () => void;
  onDismiss: (ignore: boolean) => void;
}) {
  const [ignore, setIgnore] = useState(false);
  const changelog = (info.release.body ?? "").trim().split("\n").slice(0, 10).join("\n");

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="发现新版本"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1000,
        backgroundColor: "rgba(0, 0, 0, 0.6)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
    >
      <div className="result-pop" style={{ ...cardStyle, width: "100%", maxWidth: 460, padding: 24 }}>
        <h2 style={{ margin: "0 0 8px", fontSize: 18 }}>发现新版本 v{info.release.version}</h2>
        {changelog ? (
          <div
            style={{
              maxHeight: 220,
              overflowY: "auto",
              padding: "10px 12px",
              borderRadius: 6,
              backgroundColor: "var(--surface-subtle)",
              fontSize: 13,
              lineHeight: 1.6,
              color: "var(--text-secondary)",
            }}
          >
            {renderMarkdown(changelog)}
          </div>
        ) : (
          <p style={{ fontSize: 13, color: "var(--text-secondary)" }}>更新内容请查看 GitHub 发布说明。</p>
        )}
        {downloading && (
          <div style={{ marginTop: 14 }}>
            <p style={{ margin: "0 0 6px", fontSize: 13, color: "var(--text-secondary)" }}>
              正在下载安装包… {progress}%
            </p>
            <div style={{ height: 8, borderRadius: 4, backgroundColor: "var(--border-muted)", overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${progress}%`, backgroundColor: "var(--accent)" }} />
            </div>
          </div>
        )}
        {error && <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--danger)" }}>{error}</p>}
        {!downloading && (
          <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 14, fontSize: 13, color: "var(--text-secondary)" }}>
            <input type="checkbox" checked={ignore} onChange={(e) => setIgnore(e.target.checked)} />
            下次不要提示此版本
          </label>
        )}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 18 }}>
          <button type="button" disabled={downloading} onClick={() => onDismiss(ignore)} style={btnSecondary}>
            稍后
          </button>
          <button type="button" disabled={downloading} onClick={onConfirm} style={btnPrimary}>
            {downloading ? "更新中…" : "立即更新并重启"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Windows 独有的「检查更新」页面（与启动自动检查共用同一个 watcher 状态） */
export default function UpdateScreen({
  currentVersion,
  watcher,
}: {
  currentVersion: string;
  watcher: UpdateWatcherState;
}) {
  return (
    <div style={{ display: "grid", gap: 16 }}>
      <section style={cardStyle}>
        <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>检查更新</h2>
        <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
          当前版本 v{currentVersion} · 检测到新版本后可一键自动更新并重启
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
          <button
            type="button"
            disabled={watcher.checking || watcher.downloading}
            onClick={() => void watcher.check(true)}
            style={btnSecondary}
          >
            {watcher.checking ? "正在检查…" : "检查新版本"}
          </button>
          <button type="button" onClick={() => void openExternal("https://github.com/kenaut/BNMB-desktop/releases")} style={btnSecondary}>
            打开发布页
          </button>
        </div>
        {watcher.checking && (
          <p role="status" style={{ margin: "12px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
            正在检查最新版本…
          </p>
        )}
        {watcher.info && (
          <p role="status" style={{ margin: "12px 0 0", fontSize: 13, color: "var(--accent)" }}>
            发现新版本 v{watcher.info.release.version}，请在确认弹窗中选择是否立即更新。
          </p>
        )}
        {!watcher.checking && !watcher.info && !watcher.error && (
          <p role="status" style={{ margin: "12px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
            已是最新版本。
          </p>
        )}
        {watcher.error && (
          <p role="status" style={{ margin: "12px 0 0", fontSize: 13, color: "var(--danger)" }}>
            {watcher.error}
          </p>
        )}
      </section>
    </div>
  );
}
