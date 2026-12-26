import type { Theme } from "./types";

type Color = [number, number];
export const PALETTES: { name: string; colors: Color[] }[] = [
  { name: "Lime", colors: [[128, 60], [122, 100], [62, 90]] },
  { name: "Hearth", colors: [[165, 55], [165, 30], [45, 95]] },
  { name: "Plum", colors: [[330, 70], [320, 60], [85, 90]] },
  { name: "Sea", colors: [[245, 75], [225, 65], [30, 85]] },
  { name: "Rose", colors: [[12, 80], [10, 60], [150, 60]] },
  { name: "Sun", colors: [[60, 65], [90, 95], [25, 95]] },
  { name: "Graphite", colors: [[260, 8], [260, 4], [260, 40]] },
];
export const DEFAULT_THEME: Theme = { mode: "auto", colors: PALETTES[0].colors as [number, number][] };
export const validTheme = (t: any): t is Theme =>
  ["light", "dark", "auto"].includes(t?.mode) && Array.isArray(t.colors) && t.colors.length === 3 &&
  t.colors.every((c: any) => Array.isArray(c) && c.length === 2 && c.every((n: any) => typeof n === "number" && n >= 0 && n <= 360) && c[1] <= 100);

/** People choose hue and strength. Lightness is fixed here, which is what keeps text readable in every palette. */
const ok = (l: number, max: number, [h, s]: Color) => `oklch(${l} ${((max * s) / 100).toFixed(4)} ${h})`;

export function themeVars(t: Theme, systemDark: boolean): Record<string, string> {
  const dark = t.mode === "dark" || (t.mode === "auto" && systemDark);
  const [btn, back, dot] = t.colors;
  const v = (l: number, lm: number, d: number, dm: number) => (dark ? ok(d, dm, back) : ok(l, lm, back));
  return {
    "color-scheme": dark ? "dark" : "light",
    "--bg": v(0.965, 0.035, 0.21, 0.045), "--side": v(0.915, 0.075, 0.17, 0.05), "--deep": v(0.86, 0.09, 0.27, 0.065), "--panel": v(0.99, 0.012, 0.25, 0.05),
    "--line": v(0.82, 0.06, 0.38, 0.05), "--ink": v(0.23, 0.04, 0.94, 0.02), "--soft": v(0.42, 0.05, 0.78, 0.04),
    "--accent": dark ? ok(0.82, 0.16, btn) : ok(0.42, 0.18, btn), "--on": dark ? "#111" : "#fff", "--mine": dark ? ok(0.33, 0.07, btn) : ok(0.91, 0.06, btn),
    "--ember": dark ? ok(0.76, 0.19, dot) : ok(0.53, 0.2, dot),
    // Soft light behind the setup screens.
    "--glow1": dark ? ok(0.38, 0.13, btn) : ok(0.87, 0.12, btn), "--glow2": dark ? ok(0.33, 0.12, back) : ok(0.92, 0.12, back), "--glow3": dark ? ok(0.4, 0.13, dot) : ok(0.87, 0.13, dot),
    "--warn": dark ? "#ffb08d" : "#8a2c0e", "--warnbg": dark ? "#3a2218" : "#fdebe2",
    // The lock screen, floating button and reminder card are always dark.
    "--night": ok(0.32, 0.11, btn), "--night2": ok(0.22, 0.08, btn), "--nightink": ok(0.95, 0.03, btn), "--nightsoft": ok(0.86, 0.05, btn), "--nightline": ok(0.6, 0.07, btn), "--spark": ok(0.74, 0.2, dot),
  };
}
export const swatches = (c: Color[]) => [ok(0.42, 0.18, c[0]), ok(0.86, 0.09, c[1]), ok(0.53, 0.2, c[2])];
