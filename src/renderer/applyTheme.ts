import type { Theme } from "../shared/types";
import { DEFAULT_THEME, themeVars } from "../shared/theme";
let current: Theme = DEFAULT_THEME;
const dark = matchMedia("(prefers-color-scheme: dark)");
export function applyTheme(t: Theme = current) { current = t; for (const [k, v] of Object.entries(themeVars(t, dark.matches))) document.documentElement.style.setProperty(k, v); }
dark.addEventListener("change", () => applyTheme());
applyTheme();
