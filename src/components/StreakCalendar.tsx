import { useEffect, useMemo, useState } from "react";
import { PROGRESS_CHANGED_EVENT, loadProgress } from "../storage/persistence";
import { loadCheckins } from "../storage/checkins";
import { toLocalDate } from "../training/streak";
import {
  buildMonthGrid,
  countMonthCheckins,
  currentStreakDates,
  parseMonthOf,
  shiftMonth,
  WEEKDAY_LABELS,
} from "../training/streakCalendar";

interface StreakCalendarProps {
  /** 当前连续学习天数 */
  current: number;
  /** 历史最长连续天数 */
  longest: number;
  /** 最后学习日（YYYY-MM-DD） */
  lastStudyDate: string | null;
  /** 弹窗模式必须提供；内联展示时省略 */
  onClose?: () => void;
  /** 主页内联展示：不套遮罩、不显示关闭按钮 */
  inline?: boolean;
}

/**
 * 连胜日历：按月展示打卡记录。
 * - 火焰色：当前连胜区间
 * - 蓝色：本月其他已学习日期
 * - 描边：今天
 */
export default function StreakCalendar({
  current,
  longest,
  lastStudyDate,
  onClose,
  inline = false,
}: StreakCalendarProps) {
  const today = toLocalDate(Date.now());
  const [view, setView] = useState(() => parseMonthOf(today));
  const checkins = useMemo(() => new Set(loadCheckins()), []);
  const streakDates = useMemo(
    () => currentStreakDates(lastStudyDate, current),
    [lastStudyDate, current],
  );
  const cells = useMemo(() => buildMonthGrid(view.year, view.month), [view]);
  const monthCount = countMonthCheckins(checkins, view.year, view.month);
  const todayMonth = parseMonthOf(today);
  /** 不允许翻到未来月份 */
  const atCurrentMonth = view.year === todayMonth.year && view.month === todayMonth.month;

  useEffect(() => {
    if (inline || !onClose) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [inline, onClose]);

  const body = (
    <>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: inline ? 15 : 18 }}>连胜日历</h2>
        {!inline && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            style={{
              border: "none",
              background: "none",
              color: "var(--text-secondary)",
              cursor: "pointer",
              fontSize: 20,
              lineHeight: 1,
              padding: 4,
            }}
          >
            ×
          </button>
        )}
      </div>
      <p style={{ margin: inline ? "2px 0 0" : "4px 0 0", fontSize: inline ? 12 : 13, color: "var(--text-secondary)" }}>
        {inline
          ? `🔥 ${current} 天 · 最长 ${longest} 天 · 本月 ${monthCount} 天`
          : `🔥 当前 ${current} 天 · 最长 ${longest} 天 · 累计打卡 ${checkins.size} 天`}
      </p>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginTop: inline ? 6 : 16,
        }}
      >
        <button
          type="button"
          onClick={() => setView((v) => shiftMonth(v.year, v.month, -1))}
          aria-label="上个月"
          style={inline ? { ...navBtnStyle, width: 24, height: 24, fontSize: 15 } : navBtnStyle}
        >
          ‹
        </button>
        <span style={{ fontSize: inline ? 13 : 15, fontWeight: 600 }}>
          {view.year} 年 {view.month + 1} 月
        </span>
        <button
          type="button"
          onClick={() => setView((v) => shiftMonth(v.year, v.month, 1))}
          aria-label="下个月"
          disabled={atCurrentMonth}
          style={{
            ...(inline ? { ...navBtnStyle, width: 24, height: 24, fontSize: 15 } : navBtnStyle),
            opacity: atCurrentMonth ? 0.35 : 1,
          }}
        >
          ›
        </button>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, 1fr)",
          gap: inline ? 2 : 4,
          marginTop: inline ? 6 : 10,
        }}
      >
        {WEEKDAY_LABELS.map((label) => (
          <span
            key={label}
            style={{
              textAlign: "center",
              fontSize: inline ? 11 : 12,
              color: "var(--text-tertiary)",
              padding: inline ? "2px 0" : "4px 0",
            }}
          >
            {label}
          </span>
        ))}
        {cells.map((date, index) => {
          if (!date) return <span key={`blank-${index}`} />;
          const inStreak = streakDates.has(date);
          const checked = checkins.has(date);
          const isToday = date === today;
          return (
            <span
              key={date}
              title={date}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: inline ? 24 : undefined,
                height: inline ? 24 : undefined,
                aspectRatio: inline ? undefined : "1 / 1",
                justifySelf: "center",
                borderRadius: "50%",
                fontSize: inline ? 11 : 13,
                fontWeight: checked ? 700 : 400,
                color: inStreak
                  ? "#fff"
                  : checked
                    ? "var(--accent)"
                    : "var(--text-tertiary)",
                backgroundColor: inStreak
                  ? "var(--flame-outer)"
                  : checked
                    ? "var(--accent-bg)"
                    : "transparent",
                border: isToday
                  ? `${inline ? 1 : 1.5}px solid var(--accent)`
                  : `${inline ? 1 : 1.5}px solid transparent`,
              }}
            >
              {Number(date.slice(8))}
            </span>
          );
        })}
      </div>

      {!inline && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            marginTop: 12,
            fontSize: 12,
            color: "var(--text-secondary)",
            flexWrap: "wrap",
          }}
        >
          <span>本月学习 {monthCount} 天</span>
          <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Legend color="var(--flame-outer)" label="当前连胜" />
            <Legend color="var(--accent-bg)" label="已学习" />
            <Legend color="transparent" label="今天" ring />
          </span>
        </div>
      )}
    </>
  );

  if (inline) {
    return (
      <section
        aria-label="连胜日历"
        style={{
          backgroundColor: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 10,
          padding: "10px 12px",
          minWidth: 0,
          height: "100%",
        }}
      >
        {body}
      </section>
    );
  }

  return (
    <div
      className="overlay-fade"
      onClick={onClose}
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
        aria-label="连胜日历"
        className="modal-pop"
        onClick={(event) => event.stopPropagation()}
        style={{
          backgroundColor: "var(--surface)",
          borderRadius: 12,
          padding: 20,
          maxWidth: 420,
          width: "100%",
        }}
      >
        {body}
      </div>
    </div>
  );
}

/** 主页内联卡片：随学习进度变化自动刷新 */
export function HomeStreakCalendar() {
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

  return (
    <StreakCalendar
      inline
      current={progress.streak.current}
      longest={progress.streak.longest}
      lastStudyDate={progress.streak.lastStudyDate}
    />
  );
}

function Legend({ color, label, ring }: { color: string; label: string; ring?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <span
        style={{
          width: 10,
          height: 10,
          borderRadius: "50%",
          backgroundColor: color,
          border: ring ? "1.5px solid var(--accent)" : "none",
          display: "inline-block",
        }}
      />
      {label}
    </span>
  );
}

const navBtnStyle: React.CSSProperties = {
  border: "1px solid var(--border)",
  background: "var(--surface)",
  color: "var(--text)",
  borderRadius: 6,
  width: 32,
  height: 32,
  cursor: "pointer",
  fontSize: 18,
  lineHeight: 1,
};
