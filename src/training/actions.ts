/**
 * 训练入口的跨页面调用桥。
 * 主页 / 变形页 / 错题本都需要启动训练，但各训练会话由对应组件持有；
 * 这里注册当前会话的启动函数，避免把 session 状态提升到 App。
 */
import type { ConjugatableFormId } from "../domain/conjugate";
import type { VerbLevel } from "../domain/types";
import type { DirectionMode } from "../quiz/quiz";
import type { WrongEntry } from "../storage/wrongbook";

export interface TrainingActions {
  start: () => void;
  free: () => void;
  customStart: (
    forms: ConjugatableFormId[],
    levels: VerbLevel[],
    directionMode: DirectionMode,
  ) => void;
  customPractice: (
    forms: ConjugatableFormId[],
    levels: VerbLevel[],
    directionMode: DirectionMode,
  ) => void;
  wrong: (entries: WrongEntry[]) => void;
}

let current: TrainingActions | null = null;
let classifyStart: (() => void) | null = null;

/** Training 挂载时注册，卸载时注销 */
export function registerTrainingActions(actions: TrainingActions): () => void {
  current = actions;
  return () => {
    if (current === actions) current = null;
  };
}

export function getTrainingActions(): TrainingActions | null {
  return current;
}

/** ClassifyTraining 挂载时注册「全部等级开始」入口 */
export function registerClassifyStart(start: () => void): () => void {
  classifyStart = start;
  return () => {
    if (classifyStart === start) classifyStart = null;
  };
}

export function getClassifyStart(): (() => void) | null {
  return classifyStart;
}
