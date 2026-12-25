import { useEffect, useMemo, useState } from "react";
import { useAccount } from "../account/AccountProvider";
import { accountDisplayName, type AccountType } from "../account/mode";
import { useAuth } from "../auth/AuthProvider";
import { syncStatusLabel } from "../sync/status";
import { useSync } from "../sync/SyncProvider";
import { FORM_LABELS, type ConjugatableFormId } from "../domain/conjugate";
import type { VerbLevel } from "../domain/types";
import type { DirectionMode } from "../quiz/quiz";
import { filterVerbsByLevels, VERB_LEVELS, verbs } from "../data/verbs";
import { loadProgress, PROGRESS_CHANGED_EVENT, saveProgress } from "../storage/persistence";
import type { UserProgress } from "../storage/progress";
import { containsSensitiveWord } from "../profile/sensitive";
import {
  getAvailableForms,
  countMasteredForms,
  FORM_BATCHES,
} from "../training/mastery";
import { formatClock, formatPercent } from "../training/format";
import { toLocalDate } from "../training/streak";
import { HomeStreakCalendar } from "./StreakCalendar";
import PracticeHeatmap from "./PracticeHeatmap";
import { Avatar } from "./Avatar";
import { AvatarPicker, StreakFlame } from "./ProfileCard";
import { DIRECTION_OPTIONS } from "./HomeScreen";
import DataSettings from "./DataSettings";

interface HomeDashboardProps {
  total: number;
  onStart: () => void;
  onFreePractice: () => void;
  onCustomStart: (
    forms: ConjugatableFormId[],
    levels: VerbLevel[],
    directionMode: DirectionMode,
  ) => void;
  onCustomPractice: (
    forms: ConjugatableFormId[],
    levels: VerbLevel[],
    directionMode: DirectionMode,
  ) => void;
  onStartClassify?: () => void;
  onOpenGrammar?: () => void;
  onOpenSettings?: () => void;
}

/** 桌面主页：统计概览 + 今日训练 + 连胜日历 + 错题 / 最近练习 */
export default function HomeDashboard({
  total,
  onStart,
  onFreePractice,
  onCustomStart,
  onCustomPractice,
  onStartClassify,
  onOpenGrammar,
  onOpenSettings,
}: HomeDashboardProps) {
  const [progress, setProgress] = useState(() => loadProgress());

  useEffect(() => {
    const refresh = () => setProgress(loadProgress());
    window.addEventListener(PROGRESS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PROGRESS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const today = toLocalDate(Date.now());
  const todayCount = progress.recentResults.filter((r) => r.date.startsWith(today)).length;

  return (
    <div className="home-dashboard">
      <AccountHeader
        progress={progress}
        onProgressChange={setProgress}
        onOpenSettings={onOpenSettings}
      />

      <div className="home-stat-grid">
        <StatCard label="收录动词" value={String(verbs.length)} sub="词库总量" />
        <StatCard label="今日练习" value={String(todayCount)} sub="今日完成题数" />
        <StatCard label="连续学习" value={`${progress.streak.current} 天`} sub={`最长 ${progress.streak.longest} 天`} />
      </div>

      <div className="home-card-grid">
        <VerbTrainingCard
          label="今日训练"
          showKindSelect
          total={total}
          onStart={onStart}
          onFreePractice={onFreePractice}
          onCustomStart={onCustomStart}
          onCustomPractice={onCustomPractice}
          onStartClassify={onStartClassify}
          onOpenGrammar={onOpenGrammar}
        />
        <HomeStreakCalendar />
      </div>

      <PracticeHeatmap />

      <DataSettings onChanged={() => setProgress(loadProgress())} />
    </div>
  );
}

interface VerbTrainingCardProps {
  total: number;
  /** 卡片左上角标签；首页「今日训练」、变形页「变形训练」 */
  label?: string;
  /** 首页显示训练类型下拉，变形页固定动词变形 */
  showKindSelect?: boolean;
  onStart: () => void;
  onFreePractice: () => void;
  onCustomStart: (
    forms: ConjugatableFormId[],
    levels: VerbLevel[],
    directionMode: DirectionMode,
  ) => void;
  onCustomPractice: (
    forms: ConjugatableFormId[],
    levels: VerbLevel[],
    directionMode: DirectionMode,
  ) => void;
  onStartClassify?: () => void;
  onOpenGrammar?: () => void;
}

/** 动词变形训练卡：首页与变形页共用，保证两处视觉与交互一致 */
export function VerbTrainingCard({
  total,
  label = "今日训练",
  showKindSelect = false,
  onStart,
  onFreePractice,
  onCustomStart,
  onCustomPractice,
  onStartClassify,
  onOpenGrammar,
}: VerbTrainingCardProps) {
  const [progress, setProgress] = useState(() => loadProgress());
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<ConjugatableFormId[]>([]);
  const [levels, setLevels] = useState<VerbLevel[]>([...VERB_LEVELS]);
  const [directionMode, setDirectionMode] = useState<DirectionMode>("both");
  const [trainingKind, setTrainingKind] = useState<"verb" | "classify" | "grammar">("verb");

  useEffect(() => {
    const refresh = () => setProgress(loadProgress());
    window.addEventListener(PROGRESS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PROGRESS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const availableForms = useMemo(() => getAvailableForms(progress), [progress]);
  const mastered = countMasteredForms(progress);
  const totalForms = FORM_BATCHES.flat().length;
  const isFree = progress.practiceMode === "free";
  const canStart = selected.length > 0 && levels.length > 0;
  const allPicked = selected.length === availableForms.length;
  const allLevelsPicked = levels.length === VERB_LEVELS.length;
  const levelPoolCount = filterVerbsByLevels(levels).length;
  const handleStart = () => {
    if (trainingKind === "classify") {
      onStartClassify?.();
      return;
    }
    if (trainingKind === "grammar") {
      onOpenGrammar?.();
      return;
    }
    onStart();
  };

  const toggleForm = (f: ConjugatableFormId) =>
    setSelected((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]));
  const toggleLevel = (lv: VerbLevel) =>
    setLevels((prev) => (prev.includes(lv) ? prev.filter((x) => x !== lv) : [...prev, lv]));

  return (
    <section style={{ ...cardStyle, height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>{label}</span>
        {showKindSelect && (
          <select
            value={trainingKind}
            onChange={(e) => setTrainingKind(e.target.value as typeof trainingKind)}
            aria-label="训练类型"
            style={{
              fontSize: 13,
              padding: "4px 8px",
              borderRadius: 6,
              border: "1px solid var(--border)",
              backgroundColor: "var(--surface)",
              color: "var(--text)",
            }}
          >
            <option value="verb">动词变形</option>
            <option value="classify">形态分辨</option>
            <option value="grammar">语法活用</option>
          </select>
        )}
      </div>
      <h2 style={{ margin: "8px 0 6px", fontSize: 28, lineHeight: 1.2 }}>
        {trainingKind === "verb" ? "动词变形" : trainingKind === "classify" ? "形态分辨" : "语法活用"}
      </h2>
      <p style={{ margin: "0 0 16px", fontSize: 14, color: "var(--text-secondary)" }}>
        {trainingKind === "verb"
          ? `每回合 ${total} 题，随机考查动词与活用形态。`
          : trainingKind === "classify"
            ? "判断动词类型，巩固五段・一段・サ变・カ变的分辨。"
            : "按语法集练习动词接续、语感与易错点。"}
      </p>
      {trainingKind === "verb" ? (
        <div className="home-mode-grid">
          <button onClick={handleStart} className="btn-primary mode-primary" style={modeButtonStyle}>
            <strong>闯关模式</strong>
            <span>计分 · 逐步解锁</span>
          </button>
          <button onClick={onFreePractice} style={{ ...modeButtonStyle, ...modeButtonSecondaryStyle }}>
            <strong>自由模式</strong>
            <span>不计分 · 不限题数</span>
          </button>
          <button
            onClick={() => setPicking((v) => !v)}
            style={{ ...modeButtonStyle, ...modeButtonSecondaryStyle }}
          >
            <strong>自选变形</strong>
            <span>指定形态与等级</span>
          </button>
        </div>
      ) : (
        <button onClick={handleStart} className="btn-primary mode-primary" style={{ width: "100%", padding: "10px 16px", fontSize: 15 }}>
          开始训练
        </button>
      )}
      <p style={{ margin: "14px 0 0", fontSize: 12, color: "var(--text-tertiary)" }}>
        已掌握 {mastered} / {totalForms} 种形态
        {isFree ? " · 自由模式全部形态开放" : ""}
      </p>

      {picking && (
        <div style={{ marginTop: 14, borderTop: "1px solid var(--border-muted)", paddingTop: 14 }}>
          <p style={{ margin: "0 0 6px", fontSize: 13, color: "var(--text-secondary)" }}>
            单词等级（当前 {levelPoolCount} 词）
          </p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {VERB_LEVELS.map((lv) => (
              <ChipButton
                key={lv}
                active={levels.includes(lv)}
                onClick={() => toggleLevel(lv)}
                label={lv}
              />
            ))}
            <button onClick={() => setLevels(allLevelsPicked ? [] : [...VERB_LEVELS])} style={linkBtnStyle}>
              {allLevelsPicked ? "清空" : "全选"}
            </button>
          </div>
          <p style={{ margin: "12px 0 6px", fontSize: 13, color: "var(--text-secondary)" }}>
            变形形态
          </p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {availableForms.map((f) => (
              <ChipButton
                key={f}
                active={selected.includes(f)}
                onClick={() => toggleForm(f)}
                label={FORM_LABELS[f]}
              />
            ))}
            <button onClick={() => setSelected(allPicked ? [] : [...availableForms])} style={linkBtnStyle}>
              {allPicked ? "清空" : "全选"}
            </button>
          </div>
          <p style={{ margin: "12px 0 6px", fontSize: 13, color: "var(--text-secondary)" }}>
            出题方向
          </p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {DIRECTION_OPTIONS.map((option) => (
              <ChipButton
                key={option.value}
                active={directionMode === option.value}
                onClick={() => setDirectionMode(option.value)}
                label={option.label}
              />
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 14, flexWrap: "wrap" }}>
            <button
              onClick={() => onCustomStart(selected, levels, directionMode)}
              disabled={!canStart}
              className="btn-primary mode-primary"
              style={{ opacity: canStart ? 1 : 0.5 }}
            >
              计分训练（{total} 题）
            </button>
            <button
              onClick={() => onCustomPractice(selected, levels, directionMode)}
              disabled={!canStart}
              style={{
                ...cardButtonStyle,
                opacity: canStart ? 1 : 0.5,
                cursor: canStart ? "pointer" : "default",
              }}
            >
              自由练习（不计分）
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/** 主页完整帐号头：头像 / 昵称 / 账户身份 / 同步状态 / 学习总览 */
function AccountHeader({
  progress,
  onProgressChange,
  onOpenSettings,
}: {
  progress: UserProgress;
  onProgressChange: (next: UserProgress) => void;
  onOpenSettings?: () => void;
}) {
  const { type, user, identity } = useAccount();
  const { refresh } = useAuth();
  const { status } = useSync();
  const [reconnecting, setReconnecting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const isCloud = type === "cloud" || type === "cloud-offline" || type === "cloud-expired";
  const username = user?.username ?? identity?.username;
  const accountLabel = accountTypeLabel(type);
  const accountDetail = isCloud
    ? username
      ? `@${username}${user?.id ? ` · ID ${user.id.slice(0, 8)}` : ""}`
      : "未获取到云端用户名"
    : type === "local"
      ? "数据仅保存在本机"
      : accountDisplayName(type);
  const statusText =
    type === "cloud"
      ? syncStatusLabel(status)
      : type === "cloud-offline"
        ? syncStatusLabel("offline")
        : type === "cloud-expired"
          ? syncStatusLabel("needs-login")
          : null;
  const accuracy = progress.totalQuestions > 0
    ? Math.round((progress.correctAnswers / progress.totalQuestions) * 100)
    : 0;
  const bestAccuracy = progress.recentResults.reduce((m, r) => Math.max(m, r.accuracy), 0);

  const reconnect = async () => {
    if (reconnecting) return;
    setReconnecting(true);
    try {
      await refresh();
    } finally {
      setReconnecting(false);
    }
  };

  const saveNickname = () => {
    const nickname = draft.trim().slice(0, 24) || "学习者";
    if (containsSensitiveWord(nickname)) {
      setNicknameError("昵称包含不适宜的内容，请修改后再保存。");
      return;
    }
    const next = { ...progress, profile: { ...progress.profile, nickname } };
    if (saveProgress(next)) onProgressChange(next);
    setNicknameError(null);
    setEditing(false);
  };

  const saveAvatar = (avatar?: string) => {
    const next = { ...progress, profile: { ...progress.profile, avatar } };
    if (saveProgress(next)) onProgressChange(next);
    setPicking(false);
  };

  return (
    <>
      <section style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button
            onClick={() => setPicking(true)}
            aria-label="更换头像"
            title="更换头像"
            style={{
              border: "none",
              background: "none",
              padding: 0,
              cursor: "pointer",
              borderRadius: "50%",
              lineHeight: 0,
              flexShrink: 0,
            }}
          >
            <Avatar avatar={progress.profile.avatar} size={44} />
          </button>

          <div style={{ minWidth: 0, flex: "1 1 180px", display: "grid", gap: 3 }}>
            {editing ? (
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  autoFocus
                  value={draft}
                  maxLength={24}
                  onChange={(e) => {
                    setDraft(e.target.value);
                    setNicknameError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveNickname();
                    if (e.key === "Escape") {
                      setNicknameError(null);
                      setEditing(false);
                    }
                  }}
                  style={{
                    fontSize: 15,
                    padding: "4px 8px",
                    border: "1px solid var(--accent)",
                    borderRadius: 6,
                    outline: "none",
                    minWidth: 0,
                    maxWidth: 200,
                  }}
                />
                <button onClick={saveNickname} style={linkBtnStyle}>保存</button>
                <button onClick={() => setEditing(false)} style={linkBtnStyle}>取消</button>
              </span>
            ) : (
              <button
                onClick={() => {
                  setDraft(progress.profile.nickname);
                  setNicknameError(null);
                  setEditing(true);
                }}
                title="点击修改昵称"
                style={{
                  border: "none",
                  background: "none",
                  padding: 0,
                  cursor: "pointer",
                  color: "var(--text)",
                  textAlign: "left",
                  fontSize: 17,
                  fontWeight: 700,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {progress.profile.nickname}
              </button>
            )}
            <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span className={`account-type-badge account-type-${type}`}>{accountLabel}</span>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{accountDetail}</span>
            </span>
            {nicknameError && (
              <span style={{ fontSize: 12, color: "var(--danger)" }}>{nicknameError}</span>
            )}
          </div>

          {statusText && <span style={statusChipStyle}>{statusText}</span>}
          <StreakFlame
            compact
            current={progress.streak.current}
            longest={progress.streak.longest}
            lastStudyDate={progress.streak.lastStudyDate}
          />
          {type === "cloud-offline" && (
            <button onClick={() => void reconnect()} disabled={reconnecting} style={smallButtonStyle}>
              {reconnecting ? "连接中…" : "重新连接"}
            </button>
          )}
          {type === "cloud-expired" && onOpenSettings && (
            <button onClick={onOpenSettings} style={smallButtonStyle}>重新登录</button>
          )}
          {onOpenSettings && (
            <button onClick={onOpenSettings} style={{ ...linkBtnStyle, marginLeft: "auto" }}>
              个人中心
            </button>
          )}
        </div>

        <div className="account-stat-row">
          <HeaderStat label="累计 XP" value={String(progress.xp)} />
          <HeaderStat label="完成局数" value={String(progress.totalSessions)} />
          <HeaderStat label="答题总数" value={String(progress.totalQuestions)} />
          <HeaderStat label="正确率" value={`${accuracy}%`} />
          <HeaderStat label="最佳单局" value={formatPercent(bestAccuracy)} />
          <HeaderStat label="累计用时" value={formatClock(progress.totalElapsedMs)} />
          <HeaderStat label="连续学习" value={`${progress.streak.current} 天`} sub={`最长 ${progress.streak.longest} 天`} />
        </div>
      </section>

      {picking && (
        <AvatarPicker
          current={progress.profile.avatar}
          onPick={saveAvatar}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

function accountTypeLabel(type: AccountType): string {
  switch (type) {
    case "local":
      return "本地用户";
    case "cloud":
      return "云端用户 · 在线";
    case "cloud-offline":
      return "云端用户 · 离线";
    case "cloud-expired":
      return "云端用户 · 需重新登录";
    default:
      return "未选择账户";
  }
}

function HeaderStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: 11, color: "var(--text-tertiary)", marginTop: 2 }}>{label}</div>
      {sub && <div style={{ fontSize: 11, color: "var(--text-tertiary)" }}>{sub}</div>}
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <section style={cardStyle}>
      <div style={{ fontSize: 26, fontWeight: 700, lineHeight: 1.2 }}>{value}</div>
      <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>{label}</div>
      <div style={{ fontSize: 11, color: "var(--text-tertiary)", marginTop: 2 }}>{sub}</div>
    </section>
  );
}

function ChipButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      style={{
        cursor: "pointer",
        fontSize: 13,
        padding: "5px 12px",
        borderRadius: 14,
        backgroundColor: active ? "var(--accent-bg)" : "var(--surface)",
        color: active ? "var(--accent)" : "var(--text)",
        border: active ? "2px solid var(--accent)" : "1px solid var(--border)",
      }}
    >
      {label}
    </button>
  );
}

const cardStyle: React.CSSProperties = {
  backgroundColor: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "16px 18px",
  minWidth: 0,
};

const linkBtnStyle: React.CSSProperties = {
  border: "none",
  background: "none",
  color: "var(--accent)",
  cursor: "pointer",
  fontSize: 14,
  padding: 0,
};

const modeButtonStyle: React.CSSProperties = {
  display: "grid",
  gap: 4,
  padding: "10px 12px",
  borderRadius: 8,
  cursor: "pointer",
  textAlign: "left",
  fontSize: 14,
};

const modeButtonSecondaryStyle: React.CSSProperties = {
  border: "1px solid var(--border)",
  backgroundColor: "var(--surface-subtle)",
  color: "var(--text)",
};

const statusChipStyle: React.CSSProperties = {
  padding: "2px 10px",
  borderRadius: 999,
  fontSize: 12,
  color: "var(--text-secondary)",
  border: "1px solid var(--border-muted)",
  whiteSpace: "nowrap",
};

const smallButtonStyle: React.CSSProperties = {
  minHeight: 28,
  padding: "2px 10px",
  fontSize: 12,
  borderRadius: 6,
  border: "1px solid var(--border)",
  backgroundColor: "var(--surface)",
  color: "var(--text)",
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const cardButtonStyle: React.CSSProperties = {
  fontSize: 14,
  padding: "8px 16px",
  borderRadius: 6,
  border: "1px solid var(--border)",
  backgroundColor: "var(--surface-subtle)",
  color: "var(--text)",
};
