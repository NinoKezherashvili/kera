import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PullEvent, Status } from "../shared/types";
import { DISK_MARGIN_GB, MODELS, modelLabel } from "../shared/models";
import { kera } from "./api";
import { Progress } from "./Setup";
import { Personalization } from "./About";
import { PasswordField, QuestionFields, useAction } from "./Lock";

export type SettingsTab = "account" | "look" | "model" | "about" | "reminders" | "backup";
const icon = (d: string) => <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const TABS: { id: SettingsTab; name: string; icon: string }[] = [
  { id: "account", name: "Account", icon: "M4.500 8.500h9v6.500h-9zM6.500 8.500V6a2.500 2.500 0 0 1 5 0v2.500" },
  { id: "look", name: "Appearance", icon: "M9 2.500S4.500 7.200 4.500 10.700a4.500 4.500 0 0 0 9 0C13.500 7.200 9 2.500 9 2.500z" },
  { id: "model", name: "Model", icon: "M5 5h8v8H5zM7 2.500V5M11 2.500V5M7 13v2.500M11 13v2.500M2.500 7H5M2.500 11H5M13 7h2.500M13 11h2.500" },
  { id: "about", name: "Personalization", icon: "M9 8.500a2.800 2.800 0 1 0 0-5.600 2.800 2.800 0 0 0 0 5.600zM3.500 15.500c.6-3 2.700-4.500 5.500-4.500s4.900 1.500 5.500 4.500" },
  { id: "reminders", name: "Reminders", icon: "M9 15.500a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM9 6.300v3.400l2.200 1.300" },
  { id: "backup", name: "Backup", icon: "M3 10.500v4h12v-4M9 3v8M6 8.200L9 11l3-2.800" },
];

export function Settings({ start, status, pull, setStatus, refresh, onColors, onIntro, onClose }: { start: SettingsTab; onIntro: () => void; status: Status; pull: PullEvent | null; setStatus: (s: Status) => void; refresh: () => Promise<void>; onColors: () => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(start), [error, setError] = useState(""), [exported, setExported] = useState("");
  useEffect(() => { ref.current?.showModal(); void refresh(); }, []);
  useEffect(() => setTab(start), [start]);
  const s = status.settings;
  const save = async (p: Parameters<typeof kera.saveSettings>[0]) => setStatus(await kera.saveSettings(p));
  const busy = pull && (pull.phase === "downloading" || pull.phase === "finishing") ? pull : null;
  const others = status.models.filter((m) => !MODELS.some((x) => x.name === m));
  const get = async (m: string) => { setError(""); const r = await kera.pull(m); if (!r.ok) setError(r.error); await refresh(); };
  const del = async (m: string) => { setError(""); const r = await kera.deleteModel(m); if (!r.ok) setError(r.error); await refresh(); };
  const row = (name: string, about: string, size?: number) => {
    const have = status.models.includes(name);
    return <li key={name}>
      <label><input type="radio" name="active" disabled={!have} checked={s.model === name} onChange={() => save({ model: name })} /><span>{modelLabel(name)}<small>{about}</small></span></label>
      {busy?.model === name ? null : have ? <button className="link quiet" onClick={() => del(name)}>Delete</button>
        : size && <button className="small" disabled={!!busy || status.engine !== "running" || size + DISK_MARGIN_GB > status.freeGB} onClick={() => get(name)}>Download, {size.toFixed(1)} GB</button>}
      {busy?.model === name && <Progress pull={busy} onCancel={() => kera.cancelPull()} />}
    </li>;
  };
  const toggle = (label: string, on: boolean, f: (v: boolean) => void, disabled = false) =>
    <label className="check"><input type="checkbox" checked={on} disabled={disabled} onChange={(e) => f(e.target.checked)} />{label}</label>;
  const close = () => ref.current?.close();

  const pages: Record<SettingsTab, () => ReactNode> = {
    account: () => <>
      <div className="line"><label htmlFor="nm">Your name</label><input id="nm" className="field" maxLength={40} defaultValue={s.name} onBlur={(e) => { if (e.target.value !== s.name) void save({ name: e.target.value }); }} /></div>
      <ChangeSecret />
      <h2>Lock</h2>
      <div className="line"><label htmlFor="idle">Lock when I haven't used Kera for</label><select id="idle" className="field" value={s.lockMinutes} onChange={(e) => save({ lockMinutes: Number(e.target.value) })}>{[5, 10, 30].map((m) => <option key={m} value={m}>{m} minutes</option>)}</select></div>
      {toggle("Lock when my Mac sleeps or its screen locks", s.lockOnSleep, (lockOnSleep) => save({ lockOnSleep }))}
      <h2>Start over</h2><Erase hasBackup={!!s.backupLast} />
    </>,
    look: () => <>
      <div className="line"><span>Colors, light or dark</span><button className="small" onClick={() => { close(); onColors(); }}>Choose your colors</button></div>
      <div className="line"><span>Setup screens</span><button className="small" onClick={() => { close(); onIntro(); }}>See the introduction again</button></div>
      <h2>Floating button</h2>
      {toggle("Show the floating button", s.bubble, (bubble) => save({ bubble }))}
      {toggle("Keep it above other windows", s.bubbleOnTop, (bubbleOnTop) => save({ bubbleOnTop }), !s.bubble)}
      {toggle("Open Kera when I log in", status.openAtLogin, (openAtLogin) => save({ openAtLogin }))}
      <p className="fine">You can also press Control + Option + K to open or hide Kera.</p>
    </>,
    model: () => <>
      {status.engine !== "running" && <p className="warn">Ollama isn't running, so models can't be shown or downloaded. It starts by itself when you send a message.</p>}
      <ul className="models">{MODELS.map((m) => row(m.name, m.about, m.sizeGB))}{others.map((m) => row(m, "Added through Ollama"))}</ul>
      {error && <p className="warn" role="alert">{error}</p>}
      <h2>Memory</h2>
      <div className="line"><label htmlFor="fr">Free the model's memory after<small style={{ display: "block" }}>Also freed when you hide, lock or quit Kera. The next reply then takes a few seconds longer to start.</small></label><select id="fr" className="field" value={s.freeAfter} onChange={(e) => save({ freeAfter: Number(e.target.value) })}>{[1, 2, 10].map((m) => <option key={m} value={m}>{m} {m === 1 ? "minute" : "minutes"}</option>)}</select></div>
      <div className="line"><span>{status.loaded ? "The model is using memory now" : "The model isn't using any memory now"}</span>{status.loaded && <button className="small" onClick={async () => setStatus(await kera.freeModel())}>Free it now</button>}</div>
      <p className="fine">This Mac has {status.memGB} GB of memory and {Math.floor(status.freeGB)} GB of free disk space.</p>
    </>,
    about: () => <Personalization />,
    reminders: () => <>
      {toggle("Play two beeps with a reminder", s.sound, (sound) => save({ sound }))}
      <div className="line"><span>See and hear what a reminder is like</span><button className="small" onClick={() => kera.previewAlert()}>Preview the alert</button></div>
    </>,
    backup: () => <>
      {s.backupDir ? toggle("Back up every day", s.backupOn, (backupOn) => save({ backupOn })) : <p className="fine">There's only one copy of your journal, on this Mac. Choose a folder, ideally on an external drive, and Kera copies it there every day.</p>}
      <div className="line"><span>{s.backupDir ? s.backupDir.split("/").pop() : "No folder chosen"}{s.backupLast && <small style={{ display: "block" }}>Last backup {new Date(s.backupLast).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</small>}</span>
        <span className="btns">{s.backupDir && <button className="small" onClick={async () => setStatus(await kera.backupNow())}>Back up now</button>}<button className="small" onClick={async () => setStatus(await kera.chooseBackup())}>Choose folder</button></span></div>
      {s.backupError && <p className="warn" role="alert">The last backup didn't work. {s.backupError}</p>}
      {status.damaged > 0 && <p className="warn">{status.damaged} saved {status.damaged === 1 ? "file" : "files"} couldn't be read and may be damaged. A backup may have a good copy.</p>}
      <p className="fine">Backups are encrypted. Each one opens with the password you had when it was made. The last seven days are kept.</p>
      <h2>Take your journal with you</h2>
      <div className="line"><small style={{ flex: "1 1 260px" }}>{exported || "Saves one readable text file for each day. These files are not encrypted, so keep them somewhere safe."}</small><button className="small" onClick={async () => { const r = await kera.exportJournal(); if (!r.ok) setExported(r.error); else if (r.value) setExported(`Saved in “${r.value.split("/").pop()}”.`); }}>Export notes</button></div>
    </>,
  };
  return (
    <dialog ref={ref} className="settings" onClose={onClose} aria-label="Settings">
      <nav aria-label="Settings sections"><b>Settings</b>{TABS.map((t) => <button key={t.id} aria-current={tab === t.id ? "page" : undefined} onClick={() => setTab(t.id)}>{icon(t.icon)}{t.name}</button>)}</nav>
      <section><header><h1>{TABS.find((t) => t.id === tab)!.name}</h1><button className="small" onClick={close}>Done</button></header><div className="body" key={tab}>{pages[tab]()}</div></section>
    </dialog>
  );
}

function ChangeSecret() {
  const [what, setWhat] = useState<"password" | "questions" | null>(null), [done, setDone] = useState("");
  const [cur, setCur] = useState(""), [p, setP] = useState(""), [p2, setP2] = useState(""), [q, setQ] = useState(["", "", ""]), [a, setA] = useState(["", "", ""]);
  const { busy, error, setError, run } = useAction();
  const open = (w: "password" | "questions" | null) => { setWhat(w); setDone(""); setError(""); setCur(""); setP(""); setP2(""); setQ(["", "", ""]); setA(["", "", ""]); };
  if (!what) return <div className="line"><span className="btns"><button className="small" onClick={() => open("password")}>Change password</button><button className="small" onClick={() => open("questions")}>Change my three questions</button></span>{done && <small role="status">{done}</small>}</div>;
  return <form className="stack" onSubmit={async (e) => {
    e.preventDefault();
    if (what === "password" && p !== p2) return setError("The two passwords are different.");
    if (await run(() => (what === "password" ? kera.changePassword(cur, p) : kera.changeQuestions(cur, q, a)))) { open(null); setDone(what === "password" ? "Password changed." : "Questions changed."); }
  }}>
    <PasswordField label="Current password" value={cur} onChange={setCur} autoFocus />
    {what === "password" ? <><PasswordField label="New password, at least 10 characters" value={p} onChange={setP} /><PasswordField label="Type it again" value={p2} onChange={setP2} /></> : <QuestionFields q={q} a={a} setQ={setQ} setA={setA} />}
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="btns"><button className="primary" disabled={busy || !cur}>{busy ? "Saving…" : "Save"}</button><button type="button" className="small" onClick={() => open(null)}>Cancel</button></div>
  </form>;
}

function Erase({ hasBackup }: { hasBackup: boolean }) {
  const [open, setOpen] = useState(false), [p, setP] = useState("");
  const { busy, error, run } = useAction();
  if (!open) return <div className="line"><small style={{ flex: "1 1 260px" }}>Deletes everything Kera saved on this Mac. Do this before removing the app if you don't want to leave anything behind.</small><button className="small" onClick={() => setOpen(true)}>Erase everything</button></div>;
  return <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(() => kera.erase(p)); }}>
    <p className="warn">This permanently deletes your journal, chats, documents, reminders, password and settings. It can't be undone. {hasBackup ? "Your backups and the AI model are not touched." : "You have no backup, so your notes will be gone for good. The AI model is not touched."}</p>
    <PasswordField label="Your password" value={p} onChange={setP} autoFocus />
    {error && <p className="warn" role="alert">{error}</p>}
    <div className="btns"><button className="primary danger" disabled={busy || !p}>{busy ? "Erasing…" : "Erase everything"}</button><button type="button" className="small" onClick={() => { setOpen(false); setP(""); }}>Cancel</button></div>
  </form>;
}
