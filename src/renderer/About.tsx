import { useEffect, useRef, useState } from "react";
import type { About } from "../shared/types";
import { AGES, countries, EMPTY_ABOUT, EXTRA_MAX, HOBBIES, OCCUPATIONS, PROFESSIONS, REASONS } from "../shared/about";
import { kera } from "./api";

const COUNTRIES = countries();

/** Loads what Kera knows and saves each change by itself. */
export function useAbout() {
  const [about, setAbout] = useState<About>(EMPTY_ABOUT);
  const ready = useRef(false); // nothing is saved until the stored answers have arrived, so they can't be overwritten with blanks
  const timer = useRef(0), latest = useRef<About | null>(null);
  const flush = () => { clearTimeout(timer.current); if (latest.current) { void kera.saveAbout(latest.current); latest.current = null; } };
  const load = () => kera.about().then((a) => { ready.current = true; setAbout(a); }).catch(() => {});
  useEffect(() => flush, []);
  const change = (p: Partial<About>) => ready.current && setAbout((a) => { const n = { ...a, ...p }; latest.current = n; clearTimeout(timer.current); timer.current = window.setTimeout(flush, 300); return n; });
  return { about, change, load, flush };
}
type Props = { about: About; change: (p: Partial<About>) => unknown };

function Pick({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return <label className="stackl">{label}<select className="field" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}><option value="">Prefer not to say</option>{options.map((o) => <option key={o}>{o}</option>)}</select></label>;
}
function Chips({ label, value, options, onChange }: { label: string; value: string[]; options: string[]; onChange: (v: string[]) => void }) {
  return <div className="stackl" role="group" aria-label={label}><span>{label}</span><div className="pills">{options.map((o) => { const on = value.includes(o); return <button type="button" key={o} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== o) : [...value, o])}>{o}</button>; })}</div></div>;
}
export const AboutBasics = ({ about: a, change }: Props) => <>
  <div className="two"><Pick label="Age" value={a.age} options={AGES} onChange={(age) => change({ age })} /><Pick label="Where you live" value={a.country} options={COUNTRIES} onChange={(country) => change({ country })} /></div>
  <div className="two"><Pick label="Occupation" value={a.occupation} options={OCCUPATIONS} onChange={(occupation) => change({ occupation })} /><Pick label="Profession" value={a.profession} options={PROFESSIONS} onChange={(profession) => change({ profession })} /></div>
  <Chips label="What do you want to write a journal for?" value={a.reasons} options={REASONS} onChange={(reasons) => change({ reasons })} />
</>;
export const AboutMore = ({ about: a, change }: Props) => <>
  <Chips label="Hobbies" value={a.hobbies} options={HOBBIES} onChange={(hobbies) => change({ hobbies })} />
  <label className="stackl">Anything else Kera should know?<textarea aria-label="Anything else Kera should know?" className="field area" rows={3} maxLength={EXTRA_MAX} placeholder="Your city, the people you write about, how you like answers…" value={a.extra} onChange={(e) => change({ extra: e.target.value })} /></label>
</>;

export function Personalization() {
  const { about, change, load, flush } = useAbout();
  useEffect(() => { void load(); }, []);
  return <div className="stack">
    <label className="check"><input type="checkbox" checked={about.use} onChange={(e) => change({ use: e.target.checked })} /><span>Use this in chats<small style={{ display: "block" }}>Turn it off and the model gets none of it. Your answers stay saved.</small></span></label>
    <AboutBasics about={about} change={change} /><AboutMore about={about} change={change} />
    <h2>Things you asked Kera to remember</h2>
    {about.memories.length ? <ul className="rems">{[...about.memories].reverse().map((m) => <li key={m.id}><span>{m.text}</span><button className="link quiet" aria-label={`Forget: ${m.text}`} onClick={async () => { flush(); await kera.forget(m.id); await load(); }}>Forget</button></li>)}</ul>
      : <p className="fine">Nothing yet. In a chat, type “Remember that…” followed by anything, for example “Remember that I'm vegetarian”.</p>}
    <p className="fine">Encrypted on this Mac, like your journal.</p>
  </div>;
}

export function MemoryCard({ m, onSave, onAnswer }: { m: { text: string; saved: boolean }; onSave: (t: string) => Promise<string | null>; onAnswer: (() => void) | null }) {
  const [text, setText] = useState(m.text), [error, setError] = useState("");
  if (m.saved) return <><p>I'll remember that.</p><div className="remcard"><b>{m.text}</b><p className="fine">You can remove it in Settings, under Personalization.</p></div></>;
  return <><p>Remember this in every chat?</p><form className="remcard" onSubmit={async (e) => { e.preventDefault(); setError((await onSave(text)) ?? ""); }}>
    <input className="field" aria-label="What to remember" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
    {error && <p className="warn" role="alert">{error}</p>}
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}><button className="primary">Remember</button>{onAnswer && <button type="button" className="link quiet" onClick={onAnswer}>Just answer instead</button>}</div>
  </form></>;
}
