import { useState } from "react";
import type { NoteDraft } from "../shared/types";
import { shortDate } from "../shared/dates";
import { isFuture } from "../shared/journalNote";

export function NoteCard({ n, onSave, openDay, onAnswer }: { n: NoteDraft & { saved: boolean }; onSave: (d: NoteDraft) => Promise<string | null>; openDay: (d: string) => void; onAnswer: (() => void) | null }) {
  const [text, setText] = useState(n.text), [date, setDate] = useState(n.date), [other, setOther] = useState(false), [error, setError] = useState("");
  if (n.saved) return <><p>Added to your journal.</p><div className="remcard"><div><b>{shortDate(n.date)}</b><p className="fine clip">{n.text}</p></div><div><button className="small" onClick={() => openDay(n.date)}>Open this day</button></div></div></>;
  return <><p>{n.text ? "Add this to your journal?" : "What should I add to your journal?"}</p><form className="remcard" onSubmit={async (e) => { e.preventDefault(); setError((await onSave({ date, text })) ?? ""); }}>
    <input className="field" type="date" aria-label="Day" value={date} onChange={(e) => setDate(e.target.value)} />
    <textarea className="field area" aria-label="Journal entry" placeholder="Write your entry…" autoFocus={!n.text} rows={Math.min(8, Math.max(3, text.split("\n").length + Math.floor(text.length / 55)))} value={text} onChange={(e) => setText(e.target.value)} />
    {n.alt && <button type="button" className="link" style={{ justifySelf: "start" }} onClick={() => { setText(other ? n.text : n.alt!); setOther(!other); }}>{other ? "Use my message instead" : "Use Kera's reply instead"}</button>}
    {date && isFuture(date) && <p className="fine">This is a note, so it won't alert you. For an alert, type “Remind me…”.</p>}
    {error && <p className="warn" role="alert">{error}</p>}
    <div style={{ display: "flex", gap: 8, alignItems: "center" }}><button className="primary">Add to journal</button>{onAnswer && <button type="button" className="link quiet" onClick={onAnswer}>Just answer instead</button>}</div>
  </form></>;
}
