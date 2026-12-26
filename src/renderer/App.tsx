import { useCallback, useEffect, useRef, useState } from "react";
import type { Chat, ChatSummary, Load, PullEvent, Reminder, Status, Theme } from "../shared/types";
import { errorText, kera } from "./api";
import { readDoc } from "./readDoc";
import { Onboarding } from "./Setup";
import { Settings, type SettingsTab } from "./Settings";
import { ChatView } from "./ChatView";
import { Unlock } from "./Lock";
import { flushNote, JournalPage, JournalSide, useJournal } from "./Journal";
import { RemindersPage } from "./Reminders";
import { LoadNote } from "./LoadNote";
import { Colors } from "./Colors";
import { applyTheme } from "./applyTheme";
import { iso } from "../shared/dates";

/** Decides what can be shown: first setup, choosing a password, the lock screen, or Kera itself. */
export function App() {
  const [status, setStatus] = useState<Status | null>(null);
  const [pull, setPull] = useState<PullEvent | null>(null);
  const refresh = useCallback(async () => { const s = await kera.status(); applyTheme(s.settings.theme); setStatus(s); }, []);
  const [intro, setIntro] = useState<"first" | "replay" | null>(null);
  useEffect(() => {
    void refresh();
    const off = kera.onPull((e) => { setPull(e); if (e.phase === "done") void refresh(); });
    // Tells the auto-lock that someone is here.
    let last = 0;
    const touch = () => { if (Date.now() - last > 5000) { last = Date.now(); kera.touch(); } };
    const events = ["pointerdown", "pointermove", "keydown", "wheel"] as const;
    for (const e of events) addEventListener(e, touch, { passive: true });
    return () => { off(); for (const e of events) removeEventListener(e, touch); };
  }, []);
  // Setup stays up until its last page, even though its middle pages already create the password.
  useEffect(() => { if (status && !intro && status.vault !== "locked" && (status.vault === "none" || !status.settings.setupDone)) setIntro("first"); }, [status]);
  if (!status) return null;
  if (status.vault === "locked") return <Unlock status={status} refresh={refresh} />;
  if (intro) return <Onboarding status={status} pull={pull} refresh={refresh} replay={intro === "replay"} onDone={async () => { await refresh(); setIntro(null); }} />;
  if (status.vault === "none" || !status.settings.setupDone) return null;
  return <Shell status={status} setStatus={setStatus} refresh={refresh} pull={pull} onIntro={() => setIntro("replay")} />;
}

type Section = "journal" | "reminders" | "chats";
function Shell({ status, setStatus, refresh, pull, onIntro }: { onIntro: () => void; status: Status; setStatus: (s: Status) => void; refresh: () => Promise<void>; pull: PullEvent | null }) {
  const [section, setSection] = useState<Section>("journal");
  const [day, setDay] = useState(iso(new Date()));
  const journal = useJournal();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [coloring, setColoring] = useState(false);
  const [newJournal, setNewJournal] = useState(false);
  const [load, setLoad] = useState<Load | null>(null), [hideLoad, setHideLoad] = useState(false);
  /** A message or retry that was held back, and how to run it again. */
  const [held, setHeld] = useState<{ chatId: string; load: Load; again: (force: boolean) => void } | null>(null);
  const themeTimer = useRef(0);
  const [list, setList] = useState<ChatSummary[]>([]);
  const [chat, setChat] = useState<Chat | null>(null);
  const [live, setLive] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [reading, setReading] = useState<string | null>(null);
  const [settings, setSettings] = useState<SettingsTab | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const current = useRef<string | null>(null);

  const reload = useCallback(async () => setList(await kera.chats()), []);
  const open = useCallback(async (id: string | null) => {
    current.current = id; setNotice("");
    const c = id ? await kera.chat(id) : null;
    if (current.current === id) setChat(c);
  }, []);

  useEffect(() => {
    const loadReminders = () => void kera.reminders().then(setReminders).catch(() => {});
    loadReminders(); void reload(); void kera.activeChats().then((a) => setLive(new Set(a)));
    const offs = [
      kera.onReminders(loadReminders),
      kera.onLoad((l) => { setLoad(l); if (l.state === "ok") setHideLoad(false); }),
      kera.onFlush(() => { flushNote(); kera.flushed(); }),
      kera.onCommand((c) => { if (c === "settings") return setSettings("account"); setSettings(null); if (c === "reminders") setSection("reminders"); else newChat(false); }),
      kera.onChat((e) => {
        if (e.type === "message" && e.message.role === "assistant") setLive((s) => new Set(s).add(e.chatId));
        if (e.type === "end") { setLive((s) => { const n = new Set(s); n.delete(e.chatId); return n; }); void reload(); }
        if (e.type === "message") void reload();
        if (e.chatId !== current.current) return;
        setChat((c) => {
          if (!c || c.id !== e.chatId) return c;
          const at = c.messages.findIndex((m) => m.id === (e.type === "delta" ? e.messageId : e.message.id));
          const messages = [...c.messages];
          if (e.type === "delta") { if (at >= 0) messages[at] = { ...messages[at], content: messages[at].content + e.text }; }
          else if (at >= 0) messages[at] = e.message; else messages.push(e.message);
          return { ...c, messages };
        });
      }),
    ];
    return () => offs.forEach((f) => f());
  }, []);
  // If the journal was left on today's page overnight, move to the new day.
  useEffect(() => { let today = iso(new Date()); const f = () => { const n = iso(new Date()); if (n !== today) { setDay((d) => (d === today ? n : d)); today = n; } }; addEventListener("focus", f); return () => removeEventListener("focus", f); }, []);

  const newChat = (withJournal: boolean) => { setNewJournal(withJournal); setSection("chats"); void open(null); };
  const setTheme = (theme: Theme) => { applyTheme(theme); setStatus({ ...status, settings: { ...status.settings, theme } }); clearTimeout(themeTimer.current); themeTimer.current = window.setTimeout(() => void kera.saveSettings({ theme }), 200); };
  const go = (s: Section) => { flushNote(); setSection(s); };
  const openDay = (d: string) => { setDay(d); setSection("journal"); };
  const draftsNow = useRef(drafts); draftsNow.current = drafts;
  const key = chat?.id ?? "new";
  const setDraft = (k: string, v: string) => setDrafts((d) => ({ ...d, [k]: v }));
  const ensure = async () => {
    if (chat) return chat;
    const c = await kera.createChat(newJournal);
    current.current = c.id; setChat(c); void reload();
    return c;
  };
  const send = async (text: string, force = false) => {
    setNotice(""); setHeld(null);
    setDraft(key, "");
    const c = await ensure();
    const r = await kera.send(c.id, text, force);
    if (!r.ok) { setDraft(c.id, text); if (current.current === c.id) { await open(c.id); if (r.memory) setHeld({ chatId: c.id, load: r.memory, again: (f) => void send(draftsNow.current[c.id] || text, f) }); else setNotice(r.error); } }
  };
  const retry = async (force = false) => {
    if (!chat) return;
    setHeld(null);
    const id = chat.id;
    setChat({ ...chat, messages: chat.messages.slice(0, chat.messages.findLastIndex((m) => m.role === "user") + 1) });
    const r = await kera.retry(id, force);
    if (!r.ok && current.current === id) { await open(id); if (r.memory) setHeld({ chatId: id, load: r.memory, again: (f) => void retry(f) }); else setNotice(r.error); }
  };
  const translate = async (messageId: string, to: string, force = false) => {
    if (!chat) return;
    const id = chat.id;
    setHeld(null); setNotice("");
    const before = chat;
    setChat({ ...chat, messages: chat.messages.filter((m) => m.id !== messageId) });
    const r = await kera.translate(id, messageId, to, force);
    if (!r.ok && current.current === id) { setChat(before); if (r.memory) setHeld({ chatId: id, load: r.memory, again: (f) => void translate(messageId, to, f) }); else setNotice(r.error); }
  };
  const attach = async (files: File[]) => {
    if (!files.length) return;
    if (reading) { setNotice(`Still reading ${reading}. Attach the next file when it's done.`); return; }
    setNotice("");
    let id = chat?.id ?? null;
    const problems: string[] = [];
    for (const f of files) {
      setReading(f.name);
      try {
        const pages = await readDoc(f);
        if (!id) { const draft = drafts.new ?? ""; id = (await ensure()).id; setDrafts((d) => ({ ...d, new: "", [id!]: draft })); }
        const r = await kera.addDoc(id, f.name, pages);
        if (!r.ok) problems.push(r.error);
        else { const doc = r.value; setChat((c) => (c && c.id === id ? { ...c, docs: [...c.docs.filter((d) => d.id !== doc.id), doc] } : c)); }
      } catch (e) { problems.push(errorText(e)); }
    }
    setReading(null); void reload();
    if (problems.length) setNotice(problems.join(" "));
  };
  const remove = async (id: string) => { if (await kera.deleteChat(id)) { if (current.current === id) void open(null); void reload(); } };
  const rename = async (id: string, title: string) => { setRenaming(null); await kera.renameChat(id, title); void reload(); };

  const due = reminders.filter((r) => r.due).length;
  return (
    <div className={["app", dropping && "dropping", coloring && "coloring"].filter(Boolean).join(" ")}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDropping(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropping(false); }}
      onDrop={(e) => { e.preventDefault(); setDropping(false); setSection("chats"); void attach([...e.dataTransfer.files]); }}>
      <div className="side">
        <div className="dragbar" />
        <nav className="sections" aria-label="Sections">{([["journal", "Personal journal"], ["reminders", "Reminders"], ["chats", "Chats"]] as const).map(([id, name]) =>
          <button key={id} aria-current={section === id ? "page" : undefined} onClick={() => go(id)}>{name}{id === "reminders" && due > 0 && <span className="count" aria-label={`${due} now`}>{due}</span>}</button>)}</nav>
        {section === "journal" && <JournalSide notes={journal.notes} reminders={reminders} day={day} setDay={setDay} />}
        {section === "reminders" && <p className="fine" style={{ flex: 1, padding: "0 10px" }}>Reminders also show on their day in the calendar, as a small square.</p>}
        {section === "chats" && <><button className="new" onClick={() => newChat(false)}>New chat</button>
          <ul className="list">{list.map((c) => (
            <li key={c.id} className={c.id === chat?.id ? "on" : ""}>
              {renaming === c.id
                ? <input autoFocus defaultValue={c.title} aria-label="Chat name" onFocus={(e) => e.target.select()} onBlur={(e) => rename(c.id, e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.currentTarget.value = c.title; e.currentTarget.blur(); } }} />
                : <button className="name" aria-current={c.id === chat?.id} title={c.title} onClick={() => open(c.id)} onDoubleClick={() => setRenaming(c.id)}>{live.has(c.id) && <i className="dot" />}{c.title}</button>}
              {renaming !== c.id && <button className="del" aria-label={`Delete ${c.title}`} onClick={() => remove(c.id)}>×</button>}
            </li>))}
          </ul></>}
        <div className="feet"><button onClick={() => setSettings("account")}>Settings</button><button onClick={() => kera.lock()}>Lock Kera</button></div>
      </div>
      <div className="main"><div className="dragbar" />
        {section === "journal" && <JournalPage {...journal} reminders={reminders} day={day} setDay={setDay} onAsk={() => newChat(true)} openReminders={() => go("reminders")} />}
        {section === "reminders" && <RemindersPage list={reminders} />}
        {section === "chats" && <ChatView chat={chat} live={!!chat && live.has(chat.id)} reading={reading} notice={notice} draft={drafts[key] ?? ""} setDraft={(v) => setDraft(key, v)} model={status.settings.model} pull={pull}
          journal={chat ? !!chat.journal : newJournal} openDay={openDay}
          setJournal={async (on) => { if (!chat) return setNewJournal(on); await kera.setChatJournal(chat.id, on); setChat((c) => c && { ...c, journal: on }); }}
          onRemember={async (id, t) => { if (!chat) return null; const r = await kera.saveChatMemory(chat.id, id, t); return r.ok ? null : r.error; }}
          onTranslate={(id, to) => void translate(id, to)}
          onRemind={(id) => { if (chat) void kera.proposeReminder(chat.id, id); }}
          onPropose={(text) => chat && kera.proposeNote(chat.id, text)}
          onSaveNote={async (id, d) => { if (!chat) return null; flushNote(); const r = await kera.saveChatNote(chat.id, id, d); await journal.reload(); return r.ok ? null : r.error; }}
          onSaveReminder={async (id, d) => { if (!chat) return null; const r = await kera.saveChatReminder(chat.id, id, d); return r.ok ? null : r.error; }}
          onSend={(t) => void send(t)} onFiles={attach} onRetry={() => void retry()}
          warning={held && held.chatId === chat?.id ? <LoadNote load={held.load} blocked onRetry={() => held.again(false)} onForce={() => held.again(true)} onHide={() => {}} /> : load && load.state !== "ok" && !hideLoad ? <LoadNote load={load} blocked={false} onRetry={() => {}} onForce={() => {}} onHide={() => setHideLoad(true)} /> : null} openSettings={() => setSettings("model")}
          onRemoveDoc={async (id) => { if (!chat) return; await kera.removeDoc(chat.id, id); setChat({ ...chat, docs: chat.docs.filter((d) => d.id !== id) }); }} />}
      </div>
      {dropping && <div className="drop">Drop to attach</div>}
      {coloring && <Colors theme={status.settings.theme} setTheme={setTheme} onClose={() => setColoring(false)} />}
      {settings && <Settings start={settings} status={status} pull={pull} setStatus={setStatus} refresh={refresh} onIntro={() => { flushNote(); onIntro(); }} onColors={() => setColoring(true)} onClose={() => setSettings(null)} />}
    </div>
  );
}
