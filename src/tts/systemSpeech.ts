/**
 * 系统语音朗读：优先使用 WebView 的 Web Speech API；
 * 如果该 WebView 没有语音合成能力，则回退到 Rust 调用系统命令（Linux / macOS / Windows）。
 */
import { isTauri } from "@tauri-apps/api/core";
import { invoke } from "@tauri-apps/api/core";

export interface SystemTtsStatus {
  available: boolean;
  /** 当前选中的日语语音；未找到日语语音时为 null */
  voice: string | null;
  /** 全部可用语音数，便于提示安装语音包 */
  voiceCount: number;
  reason?: string;
}

function webSpeechAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window
  );
}

/** 日语优先：匹配 ja-JP / ja 等语言标签，其次匹配名称里的 Japanese / 日本 */
function pickJapaneseVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  return (
    voices.find((v) => /^ja([-_]|$)/i.test(v.lang)) ??
    voices.find((v) => /japan|日本語/i.test(v.name))
  );
}

function collectVoices(): Promise<SpeechSynthesisVoice[]> {
  return new Promise((resolve) => {
    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      resolve(voices);
      return;
    }
    // 部分 WebView 首次调用返回空数组，等 voiceschanged 事件
    let done = false;
    const finish = (list: SpeechSynthesisVoice[]) => {
      if (done) return;
      done = true;
      window.speechSynthesis.removeEventListener("voiceschanged", onChange);
      window.clearTimeout(timer);
      resolve(list);
    };
    const onChange = () => finish(window.speechSynthesis.getVoices());
    window.speechSynthesis.addEventListener("voiceschanged", onChange);
    const timer = window.setTimeout(() => finish(window.speechSynthesis.getVoices()), 1500);
  });
}

/** 读取系统语音状态，供设置页展示；不会抛异常 */
export async function getSystemTtsStatus(): Promise<SystemTtsStatus> {
  if (webSpeechAvailable()) {
    try {
      const voices = await collectVoices();
      const voice = pickJapaneseVoice(voices);
      return {
        available: true,
        voice: voice?.name ?? null,
        voiceCount: voices.length,
        reason: voice ? undefined : "系统未安装日语语音，朗读可能使用默认语言。",
      };
    } catch {
      return { available: true, voice: null, voiceCount: 0 };
    }
  }
  if (isTauri()) {
    return {
      available: true,
      voice: null,
      voiceCount: 0,
      reason: "当前 WebView 不支持语音合成，已启用系统命令回退。",
    };
  }
  return { available: false, voice: null, voiceCount: 0, reason: "当前环境不支持系统语音。" };
}

/** 同时只朗读一段，新的朗读会打断上一段 */
let currentUtterance: SpeechSynthesisUtterance | null = null;

async function speakWithWebSpeech(text: string, volume: number): Promise<void> {
  const voices = await collectVoices();
  const voice = pickJapaneseVoice(voices);

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ja-JP";
  utterance.volume = Math.min(1, Math.max(0, volume));
  utterance.rate = 1;
  utterance.pitch = 1;
  if (voice) utterance.voice = voice;
  currentUtterance = utterance;

  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      utterance.onend = null;
      utterance.onerror = null;
      if (currentUtterance === utterance) currentUtterance = null;
      resolve();
    };
    utterance.onend = finish;
    utterance.onerror = (event) => {
      utterance.onend = null;
      utterance.onerror = null;
      if (currentUtterance === utterance) currentUtterance = null;
      reject(new Error(`系统朗读失败：${event.error || "未知错误"}`));
    };
    window.speechSynthesis.speak(utterance);
  });
}

/** 朗读文本；Promise 在朗读结束后完成（试听按钮可据此恢复状态） */
export async function speakWithSystem(text: string, volume: number): Promise<void> {
  if (text.trim() === "") return;
  if (webSpeechAvailable()) {
    try {
      await speakWithWebSpeech(text, volume);
      return;
    } catch (error) {
      // WebView 有接口但没有可用语音时，桌面端再尝试系统命令
      if (!isTauri()) throw error;
    }
  }
  if (isTauri()) {
    await invoke("speak_system", { text, volume });
    return;
  }
  throw new Error("当前环境不支持系统语音，请在设置中改用云端 TTS。");
}
