import { useEffect, useMemo, useState } from "react";
import { loadProgress, PROGRESS_CHANGED_EVENT } from "../storage/persistence";
import { loadClassifyProgress } from "../storage/classifyProgress";
import { loadGrammarProgress } from "../storage/grammarProgress";
import { toLocalDate } from "../training/streak";

type HeatmapKind = "all" | "verb" | "classify" | "grammar";

const KIND_LABELS: Record<HeatmapKind, string> = {
  all: "总览",
  verb: "动词变形",
  classify: "形态分辨",
  grammar: "语法活用",
};

const LEVEL_COLORS = [
  "var(--heat-0)",
  "var(--heat-1)",
  "var(--heat-2)",
  "var(--heat-3)",
  "var(--heat-4)",
];

function levelOf(count: number): number {
  if (count <= 0) return 0;
  if (count <= 4) return 1;
  if (count <= 9) return 2;
  if (count <= 19) return 3;
  return 4;
}

/** 最近 365 天，按周日为每周起点补齐全周格子 */
function buildDays(): (string | null)[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const end = new Date(today);
  // 补到本周周六，保证最后一列完整
  end.setDate(end.getDate() + (6 - end.getDay()));
  const start = new Date(end);
  start.setDate(start.getDate() - 364);

  const days: (string | null)[] = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    days.push(toLocalDate(cursor.getTime()));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function readCounts(kind: HeatmapKind): Map<string, number> {
  const map = new Map<string, number>();
  const add = (date: string, count: number) => {
    if (!/^\d{4}-\d{2}-\d{2}/.test(date) || count <= 0) return;
    const key = date.slice(0, 10);
    map.set(key, (map.get(key) ?? 0) + count);
  };

  if (kind === "all" || kind === "verb") {
    for (const r of loadProgress().recentResults) add(r.date, r.totalQuestions);
  }
  if (kind === "all" || kind === "classify") {
    for (const r of loadClassifyProgress().recentResults) add(r.date, r.totalQuestions);
  }
  if (kind === "all" || kind === "grammar") {
    for (const r of loadGrammarProgress().recentResults) add(r.date, r.totalQuestions);
  }
  return map;
}

/** GitHub 风格练习热力图：总览与三种训练模式按时段切换 */
export default function PracticeHeatmap() {
  const [kind, setKind] = useState<HeatmapKind>("all");
  const [revision, setRevision] = useState(0);
  const days = useMemo(() => buildDays(), []);
  const counts = useMemo(() => readCounts(kind), [kind, revision]);

  useEffect(() => {
    const refresh = () => setRevision((v) => v + 1);
    window.addEventListener(PROGRESS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PROGRESS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const activeDays = [...counts.values()].filter((n) => n > 0).length;
  const totalQuestions = [...counts.values()].reduce((sum, n) => sum + n, 0);

  // 按周分列（周日 → 周六）
  const weeks: string[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7) as string[]);

  const monthLabels: { index: number; label: string }[] = [];
  weeks.forEach((week, index) => {
    const date = new Date(`${week[0]}T00:00:00`);
    if (index === 0 || date.getMonth() !== new Date(`${weeks[index - 1][0]}T00:00:00`).getMonth()) {
      monthLabels.push({ index, label: `${date.getMonth() + 1}月` });
    }
  });

  return (
    <section style={cardStyle}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>练习热力图</h2>
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
          近一年 · 练习 {activeDays} 天 · {totalQuestions} 题
        </span>
      </div>

      <div className="heatmap-tabs" role="tablist" aria-label="热力图模式">
        {(Object.keys(KIND_LABELS) as HeatmapKind[]).map((item) => (
          <button
            key={item}
            role="tab"
            aria-selected={kind === item}
            onClick={() => setKind(item)}
            className={kind === item ? "heatmap-tab heatmap-tab-active" : "heatmap-tab"}
          >
            {KIND_LABELS[item]}
          </button>
        ))}
      </div>

      <p style={{ margin: "12px 0 0", fontSize: 12, color: "var(--text-tertiary)" }}>
        {days[0]} — {days[days.length - 1]}
      </p>

      <div className="heatmap-scroll">
        <div className="heatmap-months" style={{ minWidth: 700 }}>
          {monthLabels.map(({ index, label }) => (
            <span key={`${index}-${label}`} style={{ left: index * 14 }}>{label}</span>
          ))}
        </div>
        <div className="heatmap-grid">
          {weeks.map((week, weekIndex) => (
            <div className="heatmap-week" key={weekIndex}>
              {week.map((date, dayIndex) => {
                const count = counts.get(date) ?? 0;
                return (
                  <span
                    key={date}
                    className="heatmap-cell"
                    style={{ backgroundColor: LEVEL_COLORS[levelOf(count)] }}
                    title={`${date} · ${count} 题`}
                    aria-label={`${date} · ${count} 题`}
                    data-day={dayIndex}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10, fontSize: 11, color: "var(--text-tertiary)" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
          少
          {LEVEL_COLORS.map((color) => (
            <span key={color} style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: color, display: "inline-block" }} />
          ))}
          多
        </span>
        <span>周日</span>
      </div>
    </section>
  );
}

const cardStyle: React.CSSProperties = {
  backgroundColor: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: "16px 18px",
  minWidth: 0,
};
