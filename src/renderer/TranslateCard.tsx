import { useState } from "react";
import { LANGUAGES } from "../shared/translate";

export function TranslateCard({ names, model, onPick, onAnswer }: { names: string; model: string | null; onPick: (to: string) => void; onAnswer: (() => void) | null }) {
  const [to, setTo] = useState("");
  return <><p>Which language should I translate {names} into?</p><form className="remcard" onSubmit={(e) => { e.preventDefault(); if (to) onPick(to); }}>
    <select className="field" aria-label="Language" value={to} onChange={(e) => setTo(e.target.value)}><option value="" disabled>Choose a language</option>{LANGUAGES.map((l) => <option key={l}>{l}</option>)}</select>
    {to === "Georgian" && !/:(?:27|35|122)b$/.test(model ?? "") && <p className="fine">Small models are weak in Georgian. Use this as a rough draft and check every line.</p>}
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}><button className="primary" disabled={!to}>Translate</button>{onAnswer && <button type="button" className="link quiet" onClick={onAnswer}>Just answer instead</button>}</div>
  </form></>;
}
