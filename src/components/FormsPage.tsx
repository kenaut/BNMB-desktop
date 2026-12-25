import { DEFAULT_QUESTION_COUNT } from "../training/session";
import { getTrainingActions } from "../training/actions";
import { VerbTrainingCard } from "./HomeDashboard";
import WrongBook from "./WrongBook";
import RecentPracticeCard from "./RecentPracticeCard";
import StatsScreen from "./StatsScreen";

/** 变形页：原主页的变形管理 + 错题本 + 练习记录 */
export default function FormsPage() {
  const actions = () => getTrainingActions();

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <header>
        <h2 style={{ margin: "0 0 6px", fontSize: 22 }}>变形</h2>
        <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
          动词活用形态管理、错题本与练习记录。
        </p>
      </header>

      <div className="home-card-grid">
        <VerbTrainingCard
          label="变形训练"
          total={DEFAULT_QUESTION_COUNT}
          onStart={() => actions()?.start()}
          onFreePractice={() => actions()?.free()}
          onCustomStart={(forms, levels, directionMode) =>
            actions()?.customStart(forms, levels, directionMode)
          }
          onCustomPractice={(forms, levels, directionMode) =>
            actions()?.customPractice(forms, levels, directionMode)
          }
        />
        <RecentPracticeCard />
      </div>

      <WrongBook onPractice={(entries) => actions()?.wrong(entries)} />

      <StatsScreen />
    </div>
  );
}
