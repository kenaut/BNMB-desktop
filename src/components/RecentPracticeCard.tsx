import { useEffect, useState } from "react";
import { loadProgress, PROGRESS_CHANGED_EVENT } from "../storage/persistence";
import StatsScreen from "./StatsScreen";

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

/** 练习记录卡：最近一局概览 + 展开完整统计 */
export default function RecentPracticeCard() {
  const [progress, setProgress] = useState(() => loadProgress());
  const [showStats, setShowStats] = useState(false);

  useEffect(() => {
    const refresh = () => setProgress(loadProgress());
    window.addEventListener(PROGRESS_CHANGED_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(PROGRESS_CHANGED_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const latest = progress.recentResults[0];

  return (
    <>
      <section style={cardStyle}>
        <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>练习记录</div>
        <h2 style={{ margin: "6px 0 4px", fontSize: 28, lineHeight: 1.2 }}>
          {latest ? `${Math.round(latest.accuracy * 100)}%` : "暂无记录"}
        </h2>
        <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
          {latest
            ? `${latest.date} · ${latest.correctAnswers}/${latest.totalQuestions} 题正确`
            : "完成训练后显示学习记录"}
        </p>
        <button onClick={() => setShowStats((v) => !v)} style={{ ...linkBtnStyle, marginTop: 16 }}>
          {showStats ? "收起完整统计" : "查看完整统计"}
        </button>
      </section>
      {showStats && <StatsScreen />}
    </>
  );
}
