import { useCallback, useEffect, useState } from "react";
import {
  applyFont,
  FONT_SCALE_DEFAULT,
  loadFont,
  loadFontScale,
  saveFont,
  saveFontScale,
  type AppFont,
} from "./font";

/** 字体状态：写入本地存储并立即应用到 <html> 的 CSS 变量 */
export function useAppFont() {
  const [font, setFont] = useState<AppFont>(() => loadFont());
  const [fontScale, setFontScale] = useState(() => loadFontScale());

  useEffect(() => {
    applyFont(font, fontScale);
  }, [font, fontScale]);

  const changeFont = useCallback((next: AppFont) => {
    saveFont(next);
    setFont(next);
  }, []);

  const changeFontScale = useCallback((next: number) => {
    saveFontScale(next);
    setFontScale(next);
  }, []);

  const resetFont = useCallback(() => {
    saveFont("system");
    saveFontScale(FONT_SCALE_DEFAULT);
    setFont("system");
    setFontScale(FONT_SCALE_DEFAULT);
  }, []);

  return { font, fontScale, changeFont, changeFontScale, resetFont };
}
