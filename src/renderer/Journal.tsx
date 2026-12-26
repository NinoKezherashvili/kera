import { useEffect, useMemo, useRef, useState } from "react";
import type { Note, Reminder } from "../shared/types";
import { addDays, fromIso, iso, MONTHS, shortDate } from "../shared/dates";
import { whenText } from "../shared/remind";
import { kera } from "./api";

const SAVE_AFTER = 400;
let pending: { date: string; text: string } | null = null;
let timer = 0;
let markSaved: (() => void) | null = null;
/** Writes any unsaved letters straight away. Also called before Kera locks or quits. */
export function flushNote() { clearTimeout(timer); if (pending) { kera.saveNoteNow(pending.date, pending.text); pending = null; markSaved?.(); } }
addEventListener("beforeunload", flushNote);

export function useJournal() {
  const [notes, setNotes] = useState<Map<string, string>>(new Map());
  const [saved, setSaved] = useState(true);
  const [failed, setFailed] = useState("");
  const reload = () => kera.notes().then((n: Note[]) => setNotes(new Map(n.map((x) => [x.date, x.text]))));
  useEffect(() => { void reload(); }, []);
  useEffect(() => { markSaved = () => setSaved(true); return () => { markSaved = null; }; }, []);
  const write = (date: string, text: string) => {
    if (pending && pending.date !== date) flushNote();
    setNotes((m) => new Map(m).set(date, text)); setSaved(false);
    pending = { date, text };
    clearTimeout(timer);
    timer = window.setTimeout(async () => { const p = pending; pending = null; if (!p) return; try { await kera.saveNote(p.date, p.text); setFailed(""); setSaved(true); } catch (e) { pending ??= p; setFailed(String((e as Error).message)); } }, SAVE_AFTER);
  };
  return { notes, write, saved, failed, reload };
}

/** Days a reminder will ring on, for the calendar: its next time only. */
const onDay = (r: Reminder, date: string) => !r.done && r.at !== null && iso(r.at) === date;

export function JournalSide({ notes, reminders, day, setDay }: { notes: Map<string, string>; reminders: Reminder[]; day: string; setDay: (d: string) => void }) {
  const [month, setMonth] = useState(day.slice(0, 7));
  const [query, setQuery] = useState("");
  useEffect(() => setMonth(day.slice(0, 7)), [day]);
  const today = iso(new Date());
  const first = fromIso(month + "-01"), lead = (first.getDay() + 6) % 7, count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const jump = (y: number, m: number) => setMonth(iso(new Date(y, m, 1)).slice(0, 7));
  const shift = (n: number) => jump(first.getFullYear(), first.getMonth() + n);
  // A dot after a year means it has notes. Old diaries can be copied in, so the list goes back a long way.
  const noted = useMemo(() => new Set([...notes].filter(([, t]) => t.trim()).map(([d]) => Number(d.slice(0, 4)))), [notes]);
  const newest = Math.max(new Date().getFullYear() + 1, first.getFullYear(), ...noted), oldest = Math.min(1950, first.getFullYear(), ...noted);
  const years = Array.from({ length: newest - oldest + 1 }, (_, i) => newest - i);
  const q = query.trim().toLowerCase();
  const found = useMemo(() => [...notes].filter(([d, t]) => t.trim() && (q ? t.toLowerCase().includes(q) : d.startsWith(month))).sort((a, b) => (a[0] < b[0] ? 1 : -1)), [notes, q, month]);
  const snippet = (t: string) => { const s = t.replace(/\s+/g, " ").trim(), i = q ? s.toLowerCase().indexOf(q) : 0; return i > 24 ? "…" + s.slice(i - 12) : s; };
  return <>
    <section className="cal" aria-label="Calendar">
      <div className="calhead"><div className="pick">
        <select aria-label="Month" value={first.getMonth()} onChange={(e) => jump(first.getFullYear(), Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i}>{m[0].toUpperCase() + m.slice(1)}</option>)}</select>
        <select aria-label="Year" value={first.getFullYear()} onChange={(e) => jump(Number(e.target.value), first.getMonth())}>{years.map((y) => <option key={y} value={y}>{y}{noted.has(y) ? " •" : ""}</option>)}</select></div><div><button aria-label="Previous month" onClick={() => shift(-1)}>‹</button><button aria-label="Next month" onClick={() => shift(1)}>›</button></div></div>
      <div className="week" aria-hidden="true">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d}>{d}</span>)}</div>
      <div className="days">{Array.from({ length: count }, (_, i) => {
        const d = `${month}-${String(i + 1).padStart(2, "0")}`, has = !!notes.get(d)?.trim(), rem = reminders.some((r) => onDay(r, d));
        return <button key={d} style={i === 0 ? { gridColumnStart: lead + 1 } : undefined} className={d === today ? "today" : d > today ? "future" : ""} aria-pressed={d === day} aria-label={`${shortDate(d)}${has ? ", has a note" : ""}${rem ? ", has a reminder" : ""}`} onClick={() => setDay(d)}>{i + 1}<span className="marks">{has && <i />}{rem && <i className="r" />}</span></button>;
      })}</div>
    </section>
    <input className="search" type="search" placeholder="Search your notes" aria-label="Search your notes" value={query} onChange={(e) => setQuery(e.target.value)} />
    <ul className="list found">{found.map(([d, t]) => <li key={d} className={d === day ? "on" : ""}><button onClick={() => setDay(d)}><b>{fromIso(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</b><span>{snippet(t)}</span></button></li>)}
      {!found.length && <li><p className="fine" style={{ padding: "6px 10px" }}>{q ? "No notes with that word." : "No notes this month yet."}</p></li>}</ul>
  </>;
}

export function JournalPage({ notes, write, saved, failed, reminders, day, setDay, onAsk, openReminders }: ReturnType<typeof useJournal> & { reminders: Reminder[]; day: string; setDay: (d: string) => void; onAsk: () => void; openReminders: () => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const text = notes.get(day) ?? "", today = iso(new Date());
  useEffect(() => { flushNote(); const b = box.current; if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, [day]);
  const list = reminders.filter((r) => onDay(r, day));
  const d = fromIso(day);
  return <div className="page">
    <header><div><p>{day === today ? "Today, " : day === iso(addDays(new Date(), -1)) ? "Yesterday, " : ""}{d.toLocaleDateString("en-GB", { weekday: "long" })}</p><h1>{shortDate(day)}</h1></div>{day !== today && <button className="small" onClick={() => setDay(today)}>Today</button>}</header>
    {!!list.length && <div className="dayrem">{list.map((r) => <button key={r.id} onClick={openReminders}>{r.text}, {whenText({ ...r, repeat: "none" }).split(", ").at(-1)}</button>)}</div>}
    <textarea key={day} ref={box} className="write" aria-label={`Note for ${shortDate(day)}`} placeholder={day === today ? "Write about your day…" : "Nothing written for this day."} value={text} onChange={(e) => write(day, e.target.value)} />
    {failed && <p className="warn" role="alert">This note couldn't be saved: {failed}</p>}
    <div className="bottom"><span className="fine">{!text.trim() ? "Nothing written yet" : saved ? "Saved on this Mac, encrypted" : "Saving…"}</span><button className="primary" onClick={onAsk}>Ask</button></div>
  </div>;
}
