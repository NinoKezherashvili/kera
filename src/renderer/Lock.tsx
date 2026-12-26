import { useEffect, useId, useState, type ReactNode } from "react";
import { EMBER, EMBER_EYES, HOUSE } from "./logo";
import type { Result, Status } from "../shared/types";
import { kera } from "./api";

export function NightMark() {
  return <svg width="140" height="134" viewBox="14 34 374 356" aria-hidden="true"><path d={HOUSE} fillRule="evenodd" fill="var(--nightink)" /><path d={EMBER} fill="var(--spark)" /><path d={EMBER_EYES} fill="var(--night2)" /></svg>;
}
/** Runs a request once at a time and keeps its error for the form. */
export function useAction() {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const run = async (f: () => Promise<Result<unknown>>) => { setBusy(true); setError(""); const r = await f().catch((e): Result<never> => ({ ok: false, error: String(e?.message ?? e) })); setBusy(false); if (!r.ok) setError(r.error); return r.ok; };
  return { busy, error, setError, run };
}
export function PasswordField({ label, value, onChange, autoFocus }: { label: string; value: string; onChange: (s: string) => void; autoFocus?: boolean }) {
  const [show, setShow] = useState(false);
  const id = useId();
  return <div className="pw"><label htmlFor={id}>{label}</label><span>
    <input id={id} className="field" type={show ? "text" : "password"} value={value} autoFocus={autoFocus} autoComplete="off" spellCheck={false} onChange={(e) => onChange(e.target.value)} />
    <button type="button" aria-label={show ? "Hide password" : "Show password"} title={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M1.500 10S4.500 4.500 10 4.500 18.500 10 18.500 10 15.500 15.500 10 15.500 1.500 10 1.500 10z" /><circle cx="10" cy="10" r="2.500" />{show && <path d="M3.500 16.500l13-13" />}</svg>
    </button></span></div>;
}

export const QUESTIONS = [
  "What was the name of your first pet?", "What was your childhood nickname?", "What was your favorite toy as a child?", "Which street did you grow up on?", "Who was your favorite teacher?",
  "Who was your best friend at school?", "What was the first dish you learned to cook?", "What was the first concert you went to?", "Where did you go on your first trip without your parents?",
  "Which book did you love most as a child?", "What did you want to be when you were little?", "What was your first phone?",
];
const OWN = "own";
/** Pick from a list, or write your own. A question already chosen can't be chosen twice. */
export function QuestionFields({ q, a, setQ, setA }: { q: string[]; a: string[]; setQ: (v: string[]) => void; setA: (v: string[]) => void }) {
  const [own, setOwn] = useState([false, false, false]);
  const put = <T,>(l: T[], i: number, v: T) => l.map((x, k) => (k === i ? v : x));
  return <>{["First", "Second", "Third"].map((n, i) => <div className="qa" key={n}>
    <select className="field" aria-label={`${n} question`} value={own[i] ? OWN : q[i]} onChange={(e) => { const mine = e.target.value === OWN; setOwn(put(own, i, mine)); setQ(put(q, i, mine ? "" : e.target.value)); }}>
      <option value="" disabled>Choose a question</option>
      {QUESTIONS.map((x) => <option key={x} value={x} disabled={q.some((y, k) => k !== i && y === x)}>{x}</option>)}
      <option value={OWN}>Write my own question…</option>
    </select>
    {own[i] && <input className="field" aria-label={`${n} question, your own`} placeholder="Your question" value={q[i]} autoFocus onChange={(e) => setQ(put(q, i, e.target.value))} />}
    <input className="field" aria-label={`Answer ${i + 1}`} placeholder="Your answer" autoComplete="off" spellCheck={false} value={a[i]} onChange={(e) => setA(put(a, i, e.target.value))} />
  </div>)}</>;
}
const Night = ({ small, children }: { small?: boolean; children: ReactNode }) => <main className={small ? "night small-form" : "night"}><div className="dragbar" />{children}</main>;

export function Unlock({ status, refresh }: { status: Status; refresh: () => Promise<void> }) {
  const [step, setStep] = useState<"password" | "answers" | "new" | "erase">("password");
  const [p, setP] = useState(""), [p2, setP2] = useState(""), [a, setA] = useState(["", "", ""]);
  const { busy, error, setError, run } = useAction();
  useEffect(() => { setError(""); setP(""); setP2(""); }, [step]);
  if (step === "answers") return <Night><form onSubmit={async (e) => { e.preventDefault(); if (await run(() => kera.checkAnswers(a))) setStep("new"); }}>
    <div><h1>Answer your three questions</h1><p>All three have to be right. Then you choose a new password.</p></div>
    {status.questions.map((q, i) => <label key={i}>{q}<input className="field" autoComplete="off" autoFocus={i === 0} value={a[i]} onChange={(e) => setA(a.map((x, k) => (k === i ? e.target.value : x)))} /></label>)}
    {error && <p className="err" role="alert">{error}</p>}
    <div className="row"><button className="primary" disabled={busy}>{busy ? "Checking…" : "Check my answers"}</button><button type="button" className="link" onClick={() => setStep("password")}>Back to password</button></div>
    <button type="button" className="link" style={{ justifySelf: "start", fontSize: 14 }} onClick={() => setStep("erase")}>I don't remember these either. Start over.</button>
  </form></Night>;
  if (step === "erase") return <Night><form onSubmit={(e) => { e.preventDefault(); void run(() => kera.erase(p)); }}>
    <div><h1>Erase everything and start over?</h1><p>This permanently deletes your journal, chats, documents, reminders, password and settings from this Mac. It can't be undone.</p></div>
    <p>Your backups and the AI model are not touched. If you have a backup, you can restore it afterwards with the password it was made with.</p>
    <label>Type ERASE to confirm<input className="field" autoFocus autoComplete="off" spellCheck={false} value={p} onChange={(e) => setP(e.target.value)} /></label>
    {error && <p className="err" role="alert">{error}</p>}
    <div className="row"><button className="primary danger" disabled={busy || p.trim() !== "ERASE"}>{busy ? "Erasing…" : "Erase everything"}</button><button type="button" className="link" onClick={() => setStep("password")}>Cancel</button></div>
  </form></Night>;
  if (step === "new") return <Night small><form onSubmit={async (e) => { e.preventDefault(); if (p !== p2) return setError("The two passwords are different."); if (await run(() => kera.resetPassword(p))) await refresh(); }}>
    <h1>Choose a new password</h1><PasswordField label="New password, at least 10 characters" value={p} onChange={setP} autoFocus /><PasswordField label="Type it again" value={p2} onChange={setP2} />
    {error && <p className="err" role="alert">{error}</p>}<button className="primary" disabled={busy || !p}>{busy ? "Saving…" : "Save and open Kera"}</button>
  </form></Night>;
  return <Night small><form onSubmit={async (e) => { e.preventDefault(); if (await run(() => kera.unlock(p))) await refresh(); else setP(""); }}>
    <NightMark /><h1 style={{ textAlign: "center" }}>{status.settings.name ? `Hello, ${status.settings.name}` : "Kera is locked"}</h1>
    <PasswordField label="Password" value={p} onChange={setP} autoFocus />
    {error && <p className="err" role="alert">{error}</p>}
    <button className="primary" disabled={busy || !p}>{busy ? "Opening…" : "Unlock"}</button>
    <button type="button" className="link" onClick={() => setStep("answers")}>Forgot your password?</button>
  </form></Night>;
}
