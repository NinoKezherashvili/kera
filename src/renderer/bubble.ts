import "./bubble.css";
import type { Theme } from "../shared/types";
import { applyTheme } from "./applyTheme";
interface Bubble { down(): void; move(): void; up(): void; menu(): void; toggle(): void; onBusy(cb: (b: boolean) => void): void; onTheme(cb: (t: Theme) => void): void }
const api = (window as unknown as { bubble: Bubble }).bubble;
const b = document.getElementById("b")!;
let held = false;
b.addEventListener("pointerdown", (e) => { if (e.button !== 0 || e.ctrlKey) return; held = true; b.setPointerCapture(e.pointerId); api.down(); });
b.addEventListener("pointermove", () => { if (held) api.move(); });
const release = () => { if (held) { held = false; api.up(); } };
b.addEventListener("pointerup", release);
b.addEventListener("pointercancel", release);
b.addEventListener("contextmenu", (e) => { e.preventDefault(); api.menu(); });
b.addEventListener("click", (e) => { if (e.detail === 0) api.toggle(); }); // VoiceOver and keyboard
api.onBusy((v) => b.classList.toggle("busy", v));
api.onTheme(applyTheme);
