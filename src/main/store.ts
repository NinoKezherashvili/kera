import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { About, Chat, ChatSummary, DocMeta, DocText, Note, Settings } from "../shared/types";
import { DEFAULT_THEME, validTheme } from "../shared/theme";
import { isDate } from "../shared/dates";
import { cleanAbout, EMPTY_ABOUT, MEMORY_MAX } from "../shared/about";
import { Vault, writeSafe } from "./vault";

const DEFAULTS: Settings = {
  freeAfter: 2, setupDone: false, name: "", uses: [], model: null, bubble: true, bubbleOnTop: true, bubblePos: null, theme: DEFAULT_THEME, lockMinutes: 10, lockOnSleep: true, sound: true,
  backupOn: false, backupDir: null, backupLast: null, backupError: null, wrong: 0, waitUntil: 0,
};
const ID = /^[0-9a-f-]{36}$/;
const FOLDERS = ["chats", "docs", "journal"];

/** Settings are plain. Chats, documents, journal and reminder texts are only readable while the vault is open. */
export class Store {
  settings: Settings;
  damaged = 0;
  private chats = new Map<string, Chat>();
  private notes = new Map<string, string>();
  constructor(readonly dir: string, private vault: Vault) {
    this.ensureFolders();
    let saved: Partial<Settings> = {};
    try { saved = JSON.parse(readFileSync(join(dir, "settings.json"), "utf8")); } catch {}
    this.settings = { ...DEFAULTS, ...saved };
    if (!validTheme(this.settings.theme)) this.settings.theme = DEFAULT_THEME;
  }
  ensureFolders() { for (const d of FOLDERS) mkdirSync(join(this.dir, d), { recursive: true, mode: 0o700 }); }
  saveSettings(patch: Partial<Settings>) { this.settings = { ...this.settings, ...patch }; writeSafe(join(this.dir, "settings.json"), JSON.stringify(this.settings)); }

  /** Names use forward slashes, for example "journal/2026-12-24". */
  write(name: string, v: unknown) { writeSafe(join(this.dir, name + ".kera"), this.vault.seal(name, v)); }
  read<T>(name: string): T | null {
    const p = join(this.dir, name + ".kera");
    if (!existsSync(p)) return null;
    try { return this.vault.open<T>(name, readFileSync(p)); } catch { this.damaged++; return null; }
  }
  private names(folder: string, ext: string) { return readdirSync(join(this.dir, folder)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)); }

  /** Version 1 saved readable files. Encrypt each one, read it back, and only then remove the original. */
  private encryptOldFiles() {
    for (const folder of ["chats", "docs"]) for (const id of this.names(folder, ".json")) {
      const old = join(this.dir, folder, id + ".json"), name = `${folder}/${id}`;
      let v: unknown;
      try { v = JSON.parse(readFileSync(old, "utf8")); } catch { renameSync(old, old + ".unreadable"); continue; }
      if (!existsSync(join(this.dir, name + ".kera"))) this.write(name, v);
      if (JSON.stringify(this.read(name)) === JSON.stringify(v)) rmSync(old);
    }
  }
  load() {
    this.damaged = 0;
    this.encryptOldFiles();
    for (const id of this.names("chats", ".kera")) { const c = this.read<Chat>("chats/" + id); if (c && ID.test(c.id) && Array.isArray(c.messages) && Array.isArray(c.docs)) this.chats.set(c.id, c); }
    // A chat that never got a message isn't worth keeping.
    for (const c of [...this.chats.values()]) if (!c.messages.length && !c.docs.length) this.delete(c.id);
    for (const d of this.names("journal", ".kera")) { const n = isDate(d) ? this.read<Note>("journal/" + d) : null; if (n?.text) this.notes.set(d, n.text); }
  }
  /** Deletes everything Kera saved on this Mac. The key goes first, so even an interrupted erase leaves nothing readable. */
  erase() {
    this.clear();
    rmSync(join(this.dir, "vault.json"), { force: true });
    rmSync(this.dir, { recursive: true, force: true });
    this.ensureFolders();
    this.settings = { ...DEFAULTS };
    this.damaged = 0;
  }
  clear() { this.chats.clear(); this.notes.clear(); }

  about(): About { const a = this.read<About>("about"); return a ? { ...cleanAbout(a), memories: Array.isArray(a.memories) ? a.memories : [] } : EMPTY_ABOUT; }
  /** Memories are added and removed one at a time, so saving the form never overwrites them. */
  saveAbout(a: unknown) { this.write("about", { ...cleanAbout(a), memories: this.about().memories }); }
  remember(text: string) { const a = this.about(); this.write("about", { ...a, memories: [...a.memories, { id: randomUUID(), text: text.slice(0, MEMORY_MAX), at: Date.now() }].slice(-200) }); }
  forget(id: string) { const a = this.about(); this.write("about", { ...a, memories: a.memories.filter((m) => m.id !== id) }); }

  journal(): Note[] { return [...this.notes].map(([date, text]) => ({ date, text })).sort((a, b) => (a.date < b.date ? -1 : 1)); }
  saveNote(date: string, text: string) {
    if (!isDate(date) || (this.notes.get(date) ?? "") === text) return;
    if (text.trim()) { this.write("journal/" + date, { date, text }); this.notes.set(date, text); }
    else { this.notes.delete(date); rmSync(join(this.dir, "journal", date + ".kera"), { force: true }); }
  }

  /** Adds below whatever is already written that day. */
  appendNote(date: string, text: string) { const old = this.notes.get(date)?.trimEnd(); this.saveNote(date, old ? `${old}\n\n${text.trim()}` : text.trim()); }

  list(): ChatSummary[] { return [...this.chats.values()].filter((c) => c.messages.length || c.docs.length).map(({ id, title, updated }) => ({ id, title, updated })).sort((a, b) => b.updated - a.updated); }
  get(id: string) { return this.chats.get(id) ?? null; }
  create(journal: boolean): Chat { const c: Chat = { id: randomUUID(), title: "New chat", updated: Date.now(), messages: [], docs: [], journal }; this.chats.set(c.id, c); this.save(c); return c; }
  /** Ignores chats that were deleted while a reply was still being written. */
  save(c: Chat) { if (this.chats.has(c.id)) this.write("chats/" + c.id, c); }
  delete(id: string) {
    const c = this.chats.get(id); if (!c) return;
    this.chats.delete(id);
    for (const d of c.docs) rmSync(join(this.dir, "docs", d.id + ".kera"), { force: true });
    rmSync(join(this.dir, "chats", id + ".kera"), { force: true });
  }
  addDoc(c: Chat, name: string, pages: string[]): DocMeta {
    const meta: DocMeta = { id: randomUUID(), name, pages: pages.length, chars: pages.reduce((n, p) => n + p.length, 0) };
    this.write("docs/" + meta.id, { id: meta.id, pages } satisfies DocText);
    c.docs.push(meta);
    if (!c.messages.length && c.title === "New chat") c.title = name;
    this.save(c);
    return meta;
  }
  removeDoc(c: Chat, docId: string) {
    if (!c.docs.some((d) => d.id === docId)) return;
    c.docs = c.docs.filter((d) => d.id !== docId);
    this.save(c);
    rmSync(join(this.dir, "docs", docId + ".kera"), { force: true });
  }
  docTexts(c: Chat): DocText[] { return c.docs.map((d) => this.read<DocText>("docs/" + d.id)).filter((d) => d !== null); }
}
