import { useState, type FormEvent } from "react";
import type { Reminder, ReminderDraft, Repeat } from "../shared/types";
import { addDays, iso, pad } from "../shared/dates";
import { linkIn, whenText } from "../shared/remind";
import { kera } from "./api";

export const toInput = (t: number) => { const d = new Date(t); return `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const tomorrowAt10 = () => { const d = addDays(new Date(), 1); d.setHours(10, 0, 0, 0); return d.getTime(); };

/** Date, repeat and "when I open my Mac" in one place, used here and in the chat card. */
export function WhenFields({ value, onChange }: { value: ReminderDraft; onChange: (v: ReminderDraft) => void }) {
  const kind = value.onOpen ? "open" : value.repeat;
  return <>
    <select className="field" aria-label="How often" value={kind} onChange={(e) => { const k = e.target.value; onChange(k === "open" ? { ...value, onOpen: true, repeat: "none", at: null } : { ...value, onOpen: false, repeat: k as Repeat, at: value.at ?? tomorrowAt10() }); }}>
      <option value="none">Once</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="open">When I open my Mac</option>
    </select>
    {!value.onOpen && <input className="field" type="datetime-local" aria-label="Date and time" value={value.at === null ? "" : toInput(value.at)} onChange={(e) => { const t = new Date(e.target.value).getTime(); onChange({ ...value, at: Number.isFinite(t) ? t : null }); }} />}
  </>;
}

export function RemindersPage({ list }: { list: Reminder[] }) {
  const fresh = (): ReminderDraft => ({ text: "", at: tomorrowAt10(), repeat: "none", onOpen: false });
  const [d, setD] = useState(fresh), [error, setError] = useState("");
  const add = async (e: FormEvent) => { e.preventDefault(); const r = await kera.addReminder(d); if (r.ok) { setD(fresh()); setError(""); } else setError(r.error); };
  return <div className="page">
    <header><h1>Reminders</h1><button className="small" onClick={() => kera.previewAlert()}>Preview the alert</button></header>
    <form className="addrem" onSubmit={add}>
      <input className="field" aria-label="What to remember" placeholder="Remind me to…" value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} />
      <WhenFields value={d} onChange={setD} /><button className="primary">Add</button>
    </form>
    {error && <p className="warn" role="alert">{error}</p>}
    {list.length ? <ul className="rems">{list.map((r) => <li key={r.id} className={r.done ? "done" : ""}>
      <input type="checkbox" aria-label={`Done: ${r.text}`} checked={r.done} onChange={(e) => kera.finishReminder(r.id, e.target.checked)} />
      <span>{r.text}</span><small className={r.due ? "due" : ""}>{r.due ? "Now" : whenText(r)}</small>{linkIn(r.text) && <button className="link" onClick={() => kera.openReminderLink(r.id)}>Open link</button>}<button className="link quiet" aria-label={`Delete ${r.text}`} onClick={() => kera.deleteReminder(r.id)}>Delete</button></li>)}</ul>
      : <p className="fine">No reminders yet. You can also type “Remind me tomorrow at 10 to call the bank” in a chat.</p>}
    <p className="fine">Kera has to be running to remind you, but it can be hidden or locked. If your Mac is asleep, the reminder waits until you open it.</p>
  </div>;
}

export function ReminderCard({ r, onSave }: { r: ReminderDraft & { saved: boolean }; onSave: (d: ReminderDraft) => Promise<string | null> }) {
  const [d, setD] = useState<ReminderDraft>({ text: r.text, at: r.at, repeat: r.repeat, onOpen: r.onOpen }), [edit, setEdit] = useState(!r.text), [error, setError] = useState("");
  const save = async () => setError((await onSave(d)) ?? "");
  if (r.saved) return <><p>Saved. I'll remind you.</p><div className="remcard"><div><b>{r.text}</b><p className="fine">{whenText(r)}</p></div></div></>;
  return <><p>{r.text ? "Is this right?" : "What should I remind you about?"}</p><div className="remcard">
    {edit ? <><input className="field" aria-label="What to remember" placeholder="Remind me to…" value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} /><WhenFields value={d} onChange={setD} /></> : <div><b>{d.text}</b><p className="fine">{whenText(d)}</p></div>}
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="btns" style={{ display: "flex", gap: 8 }}><button className="primary" onClick={save}>Save reminder</button>{!edit && <button className="small" onClick={() => setEdit(true)}>Change</button>}</div>
  </div></>;
}
