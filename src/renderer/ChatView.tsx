import { memo, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Chat, JournalSources, Message, NoteDraft, PullEvent, ReminderDraft, Sources } from "../shared/types";
import { shortDate } from "../shared/dates";
import { ReminderCard } from "./Reminders";
import { NoteCard } from "./NoteCard";
import { TranslateCard } from "./TranslateCard";
import { MemoryCard } from "./About";
import { modelLabel } from "../shared/models";
import { kera } from "./api";
import { ACCEPT } from "./readDoc";
import { downloading, Mark, Progress } from "./Setup";

// Links and images are shown as text: a click could otherwise carry private details to a website.
const components = {
  a: ({ href, children }: any) => <span className="url">{children}{href && String(children) !== href ? ` (${href})` : ""}</span>,
  img: ({ alt }: any) => <span>{alt}</span>,
  table: (p: any) => <div className="table"><table>{p.children}</table></div>,
};
const Text = memo(({ text }: { text: string }) => <Markdown remarkPlugins={[remarkGfm]} components={components}>{text}</Markdown>);

function SourcesView({ s }: { s: Sources }) {
  const names = s.docs.join(", ");
  if (s.mode === "full") return <p className="src">Read all of {names}</p>;
  const n = s.excerpts.length, parts = `${n} ${n === 1 ? "part" : "parts"}`;
  return (
    <details className="src"><summary>{s.mode === "relevant" ? `Read the ${n === 1 ? "part" : parts} of ${names} that best ${n === 1 ? "matches" : "match"}` : `Read ${parts} spread across ${names}, not all of it`}</summary>
      <ol>{s.excerpts.map((e, i) => <li key={i}><b>{s.docs.length > 1 ? e.doc : ""}{e.page ? ` Page ${e.page}` : s.docs.length > 1 ? "" : `Part ${i + 1}`}</b><p>{e.text}</p></li>)}</ol>
    </details>
  );
}

function JournalView({ j, openDay }: { j: JournalSources; openDay: (d: string) => void }) {
  const [all, setAll] = useState(false);
  if (!j.dates.length) return <p className="src">{j.range ? `No journal notes for ${j.range}` : "Your journal is still empty"}</p>;
  const newest = [...j.dates].reverse(), shown = all ? newest : newest.slice(0, 6);
  return <div className="chips"><span>{j.mode === "spread" ? "Read some of your notes, not all:" : "Notes Kera read:"}</span>{shown.map((d) => <button key={d} onClick={() => openDay(d)}>{shortDate(d)}</button>)}{newest.length > shown.length && <button onClick={() => setAll(true)}>{newest.length - shown.length} more</button>}</div>;
}

function Reply({ m, live, last, onRetry, onContinue, openDay, onSaveReminder, onSaveNote, onPropose, onRemember, onTranslate, onRemind, model }: { onRemind: (id: string) => void; onTranslate: (id: string, to: string) => void; model: string | null; onRemember: (id: string, t: string) => Promise<string | null>; onSaveNote: (id: string, d: NoteDraft) => Promise<string | null>; onPropose: (text: string) => void; m: Message; live: boolean; last: boolean; onRetry: () => void; onContinue: () => void; openDay: (d: string) => void; onSaveReminder: (id: string, d: ReminderDraft) => Promise<string | null> }) {
  const [copied, setCopied] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => { if (!live || m.content) return setSlow(false); const t = setTimeout(() => setSlow(true), 4000); return () => clearTimeout(t); }, [live, !m.content]);
  if (m.translate) return <article className="reply"><TranslateCard names={m.translate.names} model={model} onPick={(to) => onTranslate(m.id, to)} onAnswer={last ? onRetry : null} /></article>;
  if (m.memory) return <article className="reply"><MemoryCard m={m.memory} onSave={(t) => onRemember(m.id, t)} onAnswer={last ? onRetry : null} /></article>;
  if (m.note) return <article className="reply"><NoteCard n={m.note} onSave={(d) => onSaveNote(m.id, d)} openDay={openDay} onAnswer={last ? onRetry : null} /></article>;
  if (m.reminder) return <article className="reply"><ReminderCard r={m.reminder} onSave={(d) => onSaveReminder(m.id, d)} /></article>;
  return (
    <article className="reply">
      {m.journal && <JournalView j={m.journal} openDay={openDay} />}
      {m.sources && <SourcesView s={m.sources} />}
      {m.content ? <div className="md"><Text text={m.content} /></div> : live && !m.progress && <p className="thinking"><i />{m.sources || m.journal ? "Reading and thinking…" : "Thinking…"}{slow && " The first reply takes longer while the model loads."}</p>}
      {live && m.progress && <p className="thinking"><i />Translating part {m.progress[0]} of {m.progress[1]}</p>}
      {!live && m.unsaved && <p className={m.unsaved.claimed ? "warn" : "fine"} role={m.unsaved.claimed ? "alert" : undefined}>{m.unsaved.claimed ? `That's not right: nothing was saved to your ${m.unsaved.what === "reminder" ? "reminders" : "journal"}. ` : "No reminder was saved. "}<button className="link" onClick={() => (m.unsaved!.what === "reminder" ? onRemind(m.id) : onPropose(m.content))}>{m.unsaved.what === "reminder" ? "Set a reminder" : "Add a journal entry"}</button></p>}
      {m.end === "error" && <p className="warn" role="alert">{m.error}</p>}
      {m.end === "stopped" && <p className="fine">You stopped this reply.</p>}
      {m.end === "length" && <p className="fine">This reply reached its length limit.</p>}
      {!live && <div className="tools">
        {m.content && <button className="link quiet" onClick={async () => { await kera.copy(m.content); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? "Copied" : "Copy"}</button>}
        {m.content && <button className="link quiet" onClick={() => onPropose(m.content)}>Add to journal</button>}
        {last && m.end === "length" && <button className="link quiet" onClick={onContinue}>Continue</button>}
        {last && <button className="link quiet" onClick={onRetry}>Try again</button>}
        {m.model && <span>{modelLabel(m.model)}</span>}
      </div>}
    </article>
  );
}

interface Props { onRemind: (id: string) => void; onTranslate: (id: string, to: string) => void; warning: ReactNode; onRemember: (id: string, t: string) => Promise<string | null>; onSaveNote: (id: string, d: NoteDraft) => Promise<string | null>; onPropose: (text: string) => void; journal: boolean; setJournal: (on: boolean) => void; openDay: (d: string) => void; onSaveReminder: (id: string, d: ReminderDraft) => Promise<string | null>; chat: Chat | null; live: boolean; reading: string | null; notice: string; draft: string; setDraft: (s: string) => void; onSend: (t: string) => void; onFiles: (f: File[]) => void; onRemoveDoc: (id: string) => void; onRetry: () => void; model: string | null; pull: PullEvent | null; openSettings: () => void }

export function ChatView({ journal, setJournal, openDay, onSaveReminder, onSaveNote, onPropose, onRemember, onTranslate, onRemind, warning, chat, live, reading, notice, draft, setDraft, onSend, onFiles, onRemoveDoc, onRetry, model, pull, openSettings }: Props) {
  const scroller = useRef<HTMLDivElement>(null), box = useRef<HTMLTextAreaElement>(null), picker = useRef<HTMLInputElement>(null);
  const stick = useRef(true);
  const messages = chat?.messages ?? [];
  useEffect(() => { stick.current = true; box.current?.focus(); }, [chat?.id]);
  useLayoutEffect(() => { const s = scroller.current; if (s && stick.current) s.scrollTop = s.scrollHeight; });
  useLayoutEffect(() => { const b = box.current; if (b) { b.style.height = "0"; b.style.height = Math.min(b.scrollHeight, 200) + "px"; } }, [draft]);
  const can = !!draft.trim() && !live && !reading && !!model;
  const submit = () => { if (can) { stick.current = true; onSend(draft); } };
  return (
    <section className="chat">
      <div className="scroll" ref={scroller} onScroll={(e) => { const s = e.currentTarget; stick.current = s.scrollHeight - s.scrollTop - s.clientHeight < 60; }}>
        {messages.length === 0 ? <div className="empty"><Mark size={44} /><h1>{chat?.docs.length ? "Ask about your document" : journal ? "Ask" : "What do you need?"}</h1><p>{chat?.docs.length ? "Try “Summarize this” or ask for one specific detail." : journal ? "Kera looks through your journal to answer. Try “What did I do last week?” or “When did I last take photos?”" : "Ask a question, attach a PDF, Word or text file, or type “Add to my journal: …” or “Remind me tomorrow at 10 to…”. Everything stays on this Mac."}</p></div>
          : <div className="thread">{messages.map((m, i) => m.role === "user" ? <div key={m.id} className="mine">{m.content}</div>
            : <Reply key={m.id} m={m} live={live && i === messages.length - 1} last={i === messages.length - 1} onRetry={onRetry} onContinue={() => onSend("Continue")} openDay={openDay} onSaveReminder={onSaveReminder} onSaveNote={onSaveNote} onRemember={onRemember} onTranslate={onTranslate} onRemind={(id) => { stick.current = true; onRemind(id); }} model={model} onPropose={(t) => { stick.current = true; onPropose(t); }} />)}</div>}
      </div>
      <div className="composer">
        {warning}
        {notice && <p className="warn" role="alert">{notice}</p>}
        {!model && downloading(pull) && <div><p className="fine" style={{ textAlign: "left" }}>The model is still downloading. Chats start working when it's done.</p><Progress pull={pull!} onCancel={() => kera.cancelPull()} /></div>}
        {!model && !downloading(pull) && <p className="warn">{pull?.phase === "error" ? `${pull.error} ` : "No model is selected. "}<button className="link" onClick={openSettings}>Choose one in Settings</button></p>}
        {(!!chat?.docs.length || reading) && <ul className="docs">
          {chat?.docs.map((d) => <li key={d.id}><span title={d.name}>{d.name}</span><small>{d.pages > 1 ? `${d.pages} pages` : ""}</small><button aria-label={`Remove ${d.name}`} disabled={live} onClick={() => onRemoveDoc(d.id)}>×</button></li>)}
          {reading && <li><span>Reading {reading}…</span></li>}
        </ul>}
        <label className="check fine2"><input type="checkbox" checked={journal} disabled={live} onChange={(e) => setJournal(e.target.checked)} />Let Kera read my journal in this chat</label>
        <div className="box">
          <button className="attach" aria-label="Attach a document" title="Attach a document" disabled={!!reading} onClick={() => picker.current?.click()}><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M9 3v12M3 9h12" /></svg></button>
          <input ref={picker} type="file" multiple accept={ACCEPT} hidden onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = ""; }} />
          <textarea ref={box} rows={1} value={draft} placeholder={journal ? "Ask about your notes" : "Message"} aria-label="Message" onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
          {live ? <button className="primary" onClick={() => chat && kera.stop(chat.id)}>Stop</button> : <button className="primary" disabled={!can} onClick={submit}>Send</button>}
        </div>
        <p className="fine">Small models make mistakes. Check anything important.</p>
      </div>
    </section>
  );
}
