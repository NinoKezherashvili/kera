import { useState, type PointerEvent } from "react";
import type { Theme } from "../shared/types";
import { PALETTES, swatches } from "../shared/theme";

const FIELD = `linear-gradient(to top, #9b9b9b, rgb(155 155 155 / 0)), linear-gradient(to right, ${Array.from({ length: 13 }, (_, i) => `oklch(.68 .17 ${i * 30})`).join(", ")})`;
const VARS = ["var(--accent)", "var(--side)", "var(--ember)"];

export function Colors({ theme, setTheme, onClose }: { theme: Theme; setTheme: (t: Theme) => void; onClose: () => void }) {
  return <aside className="colors" aria-label="Your colors"><div className="row"><h1>Your colors</h1><button className="small" onClick={onClose}>Done</button></div><ColorControls theme={theme} setTheme={setTheme} /></aside>;
}

export function ColorControls({ theme, setTheme }: { theme: Theme; setTheme: (t: Theme) => void }) {
  const [part, setPart] = useState(0);
  const [h, s] = theme.colors[part];
  const set = (hue: number, strength: number) => setTheme({ ...theme, colors: theme.colors.map((c, i) => (i === part ? [hue, strength] : c)) as Theme["colors"] });
  const pick = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(), k = (n: number) => Math.min(1, Math.max(0, n)); set(Math.round(k((e.clientX - r.left) / r.width) * 360), Math.round((1 - k((e.clientY - r.top) / r.height)) * 100)); };
  return <>
    <div className="seg" role="group" aria-label="Light or dark">{(["light", "dark", "auto"] as const).map((m) => <button key={m} aria-pressed={theme.mode === m} onClick={() => setTheme({ ...theme, mode: m })}>{m[0].toUpperCase() + m.slice(1)}</button>)}</div>
    <div className="parts" role="group" aria-label="What to color">{["Buttons", "Background", "Note dots"].map((n, i) => <button key={n} aria-pressed={part === i} onClick={() => setPart(i)}><i style={{ background: VARS[i] }} />{n}</button>)}</div>
    <div className="pad" aria-hidden="true" style={{ background: FIELD }} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); pick(e); }} onPointerMove={(e) => { if (e.buttons) pick(e); }}>{theme.colors.map((c, i) => <i key={i} className={i === part ? "on" : ""} style={{ left: `${c[0] / 3.6}%`, top: `${100 - c[1]}%`, background: VARS[i] }} />)}</div>
    <div className="sliders"><label htmlFor="hue">Color</label><input id="hue" type="range" min={0} max={360} value={h} onChange={(e) => set(+e.target.value, s)} /><label htmlFor="str">Strength</label><input id="str" type="range" min={0} max={100} value={s} onChange={(e) => set(h, +e.target.value)} /></div>
    <p className="fine">Or start from one of these</p>
    <div className="palettes">{PALETTES.map((p) => <button key={p.name} onClick={() => setTheme({ ...theme, colors: p.colors })}><span aria-hidden="true">{swatches(p.colors).map((c, i) => <i key={i} style={{ background: c }} />)}</span>{p.name}</button>)}</div>
  </>;
}
