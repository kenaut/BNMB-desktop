import { useEffect, useRef } from "react";

/** 按钮上的按键提示徽标 */
export function KeyHint({ children }: { children: string }) {
  return (
    <kbd
      style={{
        display: "inline-block",
        marginLeft: 6,
        padding: "1px 5px",
        fontSize: 11,
        lineHeight: 1.4,
        fontFamily: "inherit",
        fontWeight: 600,
        borderRadius: 4,
        border: "1px solid currentColor",
        opacity: 0.65,
        verticalAlign: "middle",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </kbd>
  );
}

/** 快捷键是否应忽略：IME 组词、修饰键、弹窗打开、焦点在可编辑控件 */
function shouldIgnoreChoiceKey(e: KeyboardEvent): boolean {
  if (e.isComposing || e.keyCode === 229) return true;
  if (e.ctrlKey || e.altKey || e.metaKey) return true;
  if (document.querySelector('[role="dialog"]')) return true;
  const target = e.target as HTMLElement | null;
  if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) {
    return true;
  }
  return false;
}

/**
 * 练习中按 Esc 打开退出确认弹窗。
 * 弹窗打开后由 ConfirmDialog 自身接管 Esc（取消），这里通过 dialog 检查避免重复触发。
 */
export function useEscapeToExit(onEscape: () => void, enabled = true): void {
  const callbackRef = useRef(onEscape);
  callbackRef.current = onEscape;

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      callbackRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}

interface ChoiceKeyOptions {
  /** 选项数量，只接受 1..count */
  count: number;
  /** 数字键直接作答某一项（0 起），与鼠标点击效果完全一致 */
  onSelect: (index: number) => void;
  /** 判分后回车进入下一题 */
  onContinue: () => void;
  enabled?: boolean;
}

/**
 * 选择题键盘操作：数字键 1..N 立即判分，无需再按 Enter；
 * 判分后 Enter 继续下一题，焦点在其它按钮上时保留原生点击行为。
 */
export function useChoiceKeys({
  count,
  onSelect,
  onContinue,
  enabled = true,
}: ChoiceKeyOptions): void {
  const optionsRef = useRef({ count, onSelect, onContinue });
  optionsRef.current = { count, onSelect, onContinue };

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (shouldIgnoreChoiceKey(e)) return;
      const { count: total, onSelect: select, onContinue: next } = optionsRef.current;
      if (/^[1-9]$/.test(e.key)) {
        const index = Number(e.key) - 1;
        if (index >= total) return;
        e.preventDefault();
        select(index);
        return;
      }
      if (e.key === "Enter") {
        const target = e.target as HTMLElement | null;
        // 焦点在「下一题」按钮时由本钩子统一继续，阻止原生点击造成二次跳题；
        // 焦点在其它按钮（提示 / 看答案 / 退出训练）时保留原生点击行为
        if (target && target.tagName === "BUTTON" && target.dataset.keyContinue !== "true") {
          return;
        }
        e.preventDefault();
        next();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}

interface ActionKeyOptions {
  /** T：切换提示 */
  onHint?: () => void;
  /** K：看答案 */
  onReveal?: () => void;
  /** R：朗读题面 / 答案 */
  onSpeak?: () => void;
  enabled?: boolean;
}

/** 练习辅助快捷键：T 提示、K 看答案、R 朗读（均避开 IME 组词与输入框） */
export function usePracticeActionKeys({
  onHint,
  onReveal,
  onSpeak,
  enabled = true,
}: ActionKeyOptions): void {
  const actionsRef = useRef({ onHint, onReveal, onSpeak });
  actionsRef.current = { onHint, onReveal, onSpeak };

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      // 填空时焦点在输入框，此处不跳过输入框（否则 T/K/R 失效）；
      // 但 IME 组词中的按键必须放行给输入法，避免打断假名输入
      if (e.isComposing || e.keyCode === 229) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      const key = e.key.toLowerCase();
      const action = actionsRef.current;
      if (key === "t" && action.onHint) {
        e.preventDefault();
        action.onHint();
      } else if (key === "k" && action.onReveal) {
        e.preventDefault();
        action.onReveal();
      } else if (key === "r" && action.onSpeak) {
        e.preventDefault();
        action.onSpeak();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled]);
}
