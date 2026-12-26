import { app, BrowserWindow, Menu, Tray, clipboard, dialog, globalShortcut, ipcMain, nativeImage, powerMonitor, protocol, screen, session, shell } from "electron";
import type { IpcMainEvent, IpcMainInvokeEvent, MenuItemConstructorOptions } from "electron";
import { mkdirSync } from "node:fs";
import { readFile, statfs } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { homedir, totalmem } from "node:os";
import { randomUUID } from "node:crypto";
import { Store } from "./store";
import { cleanAnswer, Vault } from "./vault";
import { Reminders } from "./reminders";
import { backup, exportNotes, restore } from "./backup";
import { buildPrompt, chunk, falseClaim, isRefusal, TooLong } from "./prompt";
import { LANGUAGES, parseTranslate, translatePrompt } from "../shared/translate";
import * as engine from "./ollama";
import { hasRoom, readLoad } from "./load";
import { MODELS, modelLabel } from "../shared/models";
import { linkIn, parseReminder } from "../shared/remind";
import { aboutLines, parseMemory } from "../shared/about";
import { parseNote } from "../shared/journalNote";
import { isDate, iso } from "../shared/dates";
import { validTheme } from "../shared/theme";
import type { Chat, ChatEvent, Load, Message, NoteDraft, PullEvent, ReminderDraft, Result, Settings, Status } from "../shared/types";

const ORIGIN = "app://kera/";
const SIZE = 76;
const SHORTCUT = "Control+Alt+K";
const mac = process.platform === "darwin";
if (process.env.KERA_TEST_DATA) app.setPath("userData", process.env.KERA_TEST_DATA);

// Stops Chromium's own background requests (updates, dictionaries).
for (const f of ["disable-background-networking", "disable-component-update", "disable-domain-reliability"]) app.commandLine.appendSwitch(f);

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

let store: Store;
let vault: Vault;
let reminders: Reminders;
let alertWin: BrowserWindow | null = null;
let main: BrowserWindow | null = null;
let bubble: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
const memGB = Math.round(totalmem() / 2 ** 30);
const contextSize = memGB >= 16 ? 16384 : 8192;

// ---------- Windows ----------

const webPreferences = { preload: join(__dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false };

function createMain() {
  main = new BrowserWindow({
    width: 1080, height: 760, minWidth: 760, minHeight: 620, show: false, title: "Kera",
    titleBarStyle: mac ? "hiddenInset" : "default", trafficLightPosition: { x: 16, y: 17 }, webPreferences,
  });
  main.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    if (main!.isFullScreen()) { main!.once("leave-full-screen", () => main?.hide()); main!.setFullScreen(false); } else main!.hide();
  });
  main.loadURL(ORIGIN + "index.html");
}
function showMain() {
  if (!main) return;
  if (main.isMinimized()) main.restore();
  main.show();
  if (mac) app.focus({ steal: true });
  main.focus();
}
function toggleMain() { if (main?.isVisible() && main.isFocused()) main.hide(); else showMain(); }
function command(c: "new-chat" | "settings" | "reminders") { showMain(); main?.webContents.send("command", c); }

/** Keeps the button fully on a screen that is actually connected. */
function clamp(x: number, y: number) {
  const a = screen.getDisplayNearestPoint({ x: Math.round(x + SIZE / 2), y: Math.round(y + SIZE / 2) }).workArea;
  return { x: Math.round(Math.min(Math.max(x, a.x), a.x + a.width - SIZE)), y: Math.round(Math.min(Math.max(y, a.y), a.y + a.height - SIZE)) };
}
function placeBubble(x: number, y: number) { bubble?.setBounds({ ...clamp(x, y), width: SIZE, height: SIZE }); placeAlert(); }
function applyBubbleLevel() {
  if (!bubble) return;
  const top = store.settings.bubbleOnTop;
  bubble.setAlwaysOnTop(top, "floating");
  // skipTransformProcessType keeps the normal Dock icon.
  if (mac) bubble.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: top, skipTransformProcessType: true });
}
function syncBubble() {
  if (!store.settings.bubble) { bubble?.destroy(); bubble = null; return; }
  if (bubble) { applyBubbleLevel(); return; }
  const a = screen.getPrimaryDisplay().workArea;
  const p = store.settings.bubblePos ?? { x: a.x + a.width - SIZE - 16, y: a.y + a.height - SIZE - 16 };
  bubble = new BrowserWindow({
    ...clamp(p.x, p.y), width: SIZE, height: SIZE, frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false,
    fullscreenable: false, skipTaskbar: true, hasShadow: false, focusable: false, show: false, title: "Kera button",
    ...(mac ? { type: "panel" } : {}), webPreferences,
  });
  applyBubbleLevel();
  bubble.on("closed", () => { bubble = null; });
  bubble.once("ready-to-show", () => { bubble?.showInactive(); sendBusy(); sendTheme(); });
  bubble.loadURL(ORIGIN + "bubble.html");
}

// ---------- Reminder card ----------

const ALERT = { width: 360, height: 176 };
let ringNext = false;
function placeAlert() {
  if (!alertWin) return;
  const b = bubble?.getBounds();
  const a = (b ? screen.getDisplayMatching(b) : screen.getPrimaryDisplay()).workArea;
  let x = a.x + a.width - ALERT.width - 12, y = a.y + a.height - ALERT.height - 12;
  if (b) { x = b.x - ALERT.width >= a.x ? b.x - ALERT.width : b.x + SIZE; y = Math.min(Math.max(b.y + SIZE - ALERT.height, a.y), a.y + a.height - ALERT.height); }
  alertWin.setBounds({ x: Math.round(x), y: Math.round(y), ...ALERT });
}
/** `preview` shows a sample card without touching real reminders. */
let preview = false;
function syncAlert(ring: boolean) {
  const items = preview ? [{ id: "preview", text: "This is what a reminder looks like", at: Date.now() }] : reminders.alerts();
  ringNext ||= ring && store.settings.sound;
  if (!items.length) { alertWin?.destroy(); alertWin = null; ringNext = false; return; }
  if (!alertWin) {
    alertWin = new BrowserWindow({
      ...ALERT, frame: false, transparent: true, resizable: false, minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, hasShadow: false, focusable: false, show: false, title: "Kera reminder",
      ...(mac ? { type: "panel" } : {}), webPreferences: { ...webPreferences, autoplayPolicy: "no-user-gesture-required" },
    });
    alertWin.setAlwaysOnTop(true, "floating");
    if (mac) alertWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    alertWin.on("closed", () => { alertWin = null; });
    alertWin.loadURL(ORIGIN + "alert.html");
    placeAlert();
    return; // the page says "alert-ready" and gets the items then
  }
  sendAlert(items);
}
function sendAlert(items = preview ? [{ id: "preview", text: "This is what a reminder looks like", at: Date.now() as number | null }] : reminders.alerts()) {
  sendTheme();
  alertWin?.webContents.send("alert", { items, ring: ringNext });
  ringNext = false;
  if (alertWin && !alertWin.isVisible()) alertWin.showInactive();
}
function alertEvents() {
  const on = (name: string, f: (id: string) => void) => ipcMain.on(name, (e: IpcMainEvent, id: unknown) => { if (alertWin && e.sender === alertWin.webContents) f(String(id)); });
  const real = (f: (id: string) => void) => (id: string) => { if (preview) { preview = false; syncAlert(false); } else f(id); };
  on("alert-ready", () => sendAlert());
  on("alert-done", real((id) => reminders.finish(id, true)));
  on("alert-snooze", real((id) => reminders.snooze(id)));
  on("alert-open", () => command("reminders"));
}
const sendTheme = () => { for (const w of [bubble, alertWin]) w?.webContents.send("theme", store.settings.theme); };

let drag: { cx: number; cy: number; wx: number; wy: number; moved: boolean } | null = null;
function bubbleEvents() {
  const on = (name: string, f: () => void) => ipcMain.on(name, (e: IpcMainEvent) => { if (bubble && e.sender === bubble.webContents) f(); });
  on("bubble-down", () => { const c = screen.getCursorScreenPoint(), b = bubble!.getBounds(); drag = { cx: c.x, cy: c.y, wx: b.x, wy: b.y, moved: false }; });
  on("bubble-move", () => {
    if (!drag) return;
    const c = screen.getCursorScreenPoint(), dx = c.x - drag.cx, dy = c.y - drag.cy;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true;
    placeBubble(drag.wx + dx, drag.wy + dy);
  });
  on("bubble-up", () => {
    const d = drag; drag = null;
    if (!d) return;
    if (d.moved) { const b = bubble!.getBounds(); store.saveSettings({ bubblePos: { x: b.x, y: b.y } }); } else toggleMain();
  });
  on("bubble-toggle", toggleMain);
  on("bubble-menu", () => Menu.buildFromTemplate(quickMenu()).popup({ window: bubble! }));
}

function quickMenu(): MenuItemConstructorOptions[] {
  const s = store.settings;
  return [
    { label: "Open Kera", accelerator: SHORTCUT, click: showMain },
    { label: "New Chat", click: () => command("new-chat") },
    { label: "Lock Kera", enabled: vault.state === "open", click: () => lock() },
    { type: "separator" },
    { label: "Show Floating Button", type: "checkbox", checked: s.bubble, click: () => changeSettings({ bubble: !store.settings.bubble }) },
    { label: "Keep Button Above Other Windows", type: "checkbox", checked: s.bubbleOnTop, enabled: s.bubble, click: () => changeSettings({ bubbleOnTop: !store.settings.bubbleOnTop }) },
    { type: "separator" },
    { label: "Settings…", click: () => command("settings") },
    { label: "Quit Kera", click: () => app.quit() },
  ];
}
const refreshMenu = () => tray?.setContextMenu(Menu.buildFromTemplate(quickMenu()));
function changeSettings(patch: Partial<Settings>) { store.saveSettings(patch); syncBubble(); sendTheme(); refreshMenu(); }

// ---------- Lock ----------

let lastUse = Date.now();
let onFlushed: (() => void) | null = null;
/** Lets the journal page save the last few letters before the key is thrown away. */
const flush = () => new Promise<void>((ok) => { const t = setTimeout(ok, 500); onFlushed = () => { clearTimeout(t); ok(); }; main?.webContents.send("flush"); });
let locking = false;
async function lock() {
  if (vault.state !== "open" || locking) return;
  locking = true;
  try {
    await flush();
    for (const a of active.values()) a.abort();
    await Promise.race([Promise.allSettled(replies), new Promise((r) => setTimeout(r, 2000))]);
    vault.lock();
    store.clear();
    reminders.lock();
    main?.webContents.reload(); // wipes everything the window was showing
    refreshMenu();
    if (store.settings.model && (await engine.isRunning())) void engine.unload(store.settings.model);
  } finally { locking = false; }
}
async function erase(proof: unknown): Promise<Result<null>> {
  if (vault.state === "none") return { ok: false, error: "There's nothing to erase." };
  if (vault.state === "open") { const r = await guarded(() => vault.check(String(proof)), "That's not the right password."); if (!r.ok) return r; }
  else if (String(proof).trim() !== "ERASE") return { ok: false, error: "Type ERASE in capital letters to confirm." };
  return attemptTo(async () => {
    pulling?.abort.abort();
    for (const a of active.values()) a.abort();
    await Promise.race([Promise.allSettled(replies), new Promise((r) => setTimeout(r, 2000))]);
    vault.lock();
    store.erase();
    reminders.reload(); reminders.lock();
    app.setLoginItemSettings({ openAtLogin: false });
    changeSettings({});
    main?.webContents.reload();
    return null;
  });
}
function opened() {
  lastUse = Date.now();
  store.saveSettings({ wrong: 0, waitUntil: 0 });
  store.load();
  reminders.unlock();
  refreshMenu();
  dailyBackup();
}
/** After five wrong tries, waits 30 seconds, then longer each time. */
async function guarded(attempt: () => Promise<boolean>, wrongText: string): Promise<Result<null>> {
  const left = Math.ceil((store.settings.waitUntil - Date.now()) / 1000);
  if (left > 0) return { ok: false, error: `Too many wrong tries. Wait ${left > 90 ? Math.ceil(left / 60) + " minutes" : left + " seconds"}, then try again.` };
  if (await attempt()) { store.saveSettings({ wrong: 0, waitUntil: 0 }); return { ok: true, value: null }; }
  const wrong = store.settings.wrong + 1;
  store.saveSettings({ wrong, waitUntil: wrong >= 5 ? Date.now() + Math.min(30 * 2 ** (wrong - 5), 900) * 1000 : 0 });
  return { ok: false, error: wrongText };
}
const checkPassword = (p: unknown) => (typeof p !== "string" || p.trim().length < 10 ? "Use at least 10 characters." : p.length > 500 ? "That password is too long." : null);
function checkQuestions(q: unknown, a: unknown): string | null {
  if (!Array.isArray(q) || !Array.isArray(a) || q.length !== 3 || a.length !== 3 || ![...q, ...a].every((x) => typeof x === "string" && x.length <= 300)) return "Fill in all three questions and answers.";
  if (q.some((x) => !x.trim()) || a.some((x) => !cleanAnswer(x))) return "Fill in all three questions and answers.";
  if (new Set(q.map((x) => x.trim().toLowerCase())).size < 3) return "Choose three different questions.";
  if (a.some((x) => cleanAnswer(x).length < 3)) return "Each answer needs at least 3 characters.";
  if (new Set(a.map(cleanAnswer)).size < 3) return "Use three different answers.";
  return null;
}
async function attemptTo<T>(f: () => Promise<T> | T): Promise<Result<T>> { try { return { ok: true, value: await f() }; } catch (e) { return { ok: false, error: e instanceof Error ? e.message : String(e) }; } }

// ---------- Backup ----------

function runBackup() {
  if (!store.settings.backupDir || vault.state === "none") return;
  try { backup(store.dir, store.settings.backupDir); store.saveSettings({ backupLast: Date.now(), backupError: null }); }
  catch (e) { store.saveSettings({ backupError: e instanceof Error ? e.message : String(e) }); }
}
function dailyBackup() { if (store.settings.backupOn && Date.now() - (store.settings.backupLast ?? 0) > 24 * 3600_000 - 60_000) runBackup(); }
async function pickFolder(message: string, button: string) {
  const r = await dialog.showOpenDialog(main!, { message, title: message, buttonLabel: button, properties: ["openDirectory", "createDirectory"] });
  return r.canceled ? null : r.filePaths[0] ?? null;
}

function appMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: "Kera", submenu: [{ role: "about" }, { type: "separator" }, { label: "Settings…", accelerator: "CmdOrCtrl+,", click: () => command("settings") }, { type: "separator" }, { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }, { role: "quit" }] },
    { label: "File", submenu: [{ label: "New Chat", accelerator: "CmdOrCtrl+N", click: () => command("new-chat") }, { role: "close" }] },
    { role: "editMenu" },
    { label: "View", submenu: [{ role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }] },
    { role: "windowMenu" },
  ]));
}

// ---------- Privacy lock ----------

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".wasm": "application/wasm" };
const CSP = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

function lockDown() {
  const root = join(__dirname, "..", "renderer");
  protocol.handle("app", async (req) => {
    const file = normalize(join(root, decodeURIComponent(new URL(req.url).pathname)));
    if (!file.startsWith(root + sep)) return new Response("", { status: 404 });
    try { return new Response(new Uint8Array(await readFile(file)), { headers: { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "content-security-policy": CSP } }); }
    catch { return new Response("", { status: 404 }); }
  });
  // The windows can load the app's own files and nothing else.
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(app:\/\/kera\/|data:|blob:app:\/\/kera\/|devtools:)/.test(d.url) }));
  // macOS uses its own spelling checker. Other systems would download a dictionary, so that is pointed nowhere.
  if (!mac) { session.defaultSession.setSpellCheckerDictionaryDownloadURL("http://127.0.0.1:9/"); session.defaultSession.setSpellCheckerLanguages([]); }
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  app.on("web-contents-created", (_e, wc) => {
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    wc.on("will-navigate", (e) => e.preventDefault());
    wc.on("will-attach-webview", (e) => e.preventDefault());
  });
}

// ---------- Model downloads ----------

let pulling: { model: string; abort: AbortController } | null = null;
const emitPull = (e: PullEvent) => main?.webContents.send("pull-event", e);

async function pull(model: string): Promise<Result<null>> {
  if (pulling) return { ok: false, error: "Another download is already running." };
  if (!MODELS.some((m) => m.name === model)) return { ok: false, error: "Unknown model." };
  const job = (pulling = { model, abort: new AbortController() });
  const layers = new Map<string, { total: number; done: number }>();
  let last = 0, success = false;
  const sum = () => { let done = 0, total = 0; for (const l of layers.values()) { done += l.done; total += l.total; } return { done, total }; };
  emitPull({ model, phase: "downloading", done: 0, total: 0 });
  try {
    for await (const e of engine.stream("/api/pull", { model, stream: true }, job.abort.signal)) {
      if (e.digest && e.total) layers.set(e.digest, { total: e.total, done: e.completed ?? 0 });
      if (e.status === "success") success = true;
      const finishing = /verifying|writing|removing/.test(e.status ?? "");
      if (finishing || Date.now() - last > 150) { last = Date.now(); emitPull({ model, phase: finishing ? "finishing" : "downloading", ...sum() }); }
    }
    if (!success) throw new Error("timeout");
    changeSettings({ model });
    pulling = null;
    emitPull({ model, phase: "done", ...sum() });
    return { ok: true, value: null };
  } catch (e) {
    pulling = null;
    if (job.abort.signal.aborted) { emitPull({ model, phase: "cancelled", ...sum() }); return { ok: true, value: null }; }
    const error = engine.friendly(e);
    emitPull({ model, phase: "error", ...sum(), error });
    return { ok: false, error };
  }
}

/** Puts a card into the chat (a reminder or journal entry to confirm) without asking the model. */
function addCard(c: Chat, part: Pick<Message, "reminder" | "note" | "memory" | "translate">) {
  const card: Message = { id: randomUUID(), role: "assistant", content: "", at: Date.now(), ...part };
  c.messages.push(card); store.save(c);
  emitChat({ type: "message", chatId: c.id, message: card }); emitChat({ type: "end", chatId: c.id, message: card });
}

// ---------- Memory ----------

let modelInUse: string | null = null; // the model Kera last started, while it may still be in memory
let lastReply = 0, hiddenSince = 0;
/** Gives the model's memory back to the Mac. It takes a few seconds to load again when it's next needed. */
async function freeModel() {
  const m = modelInUse ?? store.settings.model;
  if (!m || active.size) return;
  modelInUse = null;
  if (await engine.isRunning()) await engine.unload(m);
}
function freeIfIdle(critical = false) {
  if (!modelInUse || active.size) return;
  const now = Date.now(), visible = !!main?.isVisible() && !main.isMinimized();
  if (visible) hiddenSince = 0; else hiddenSince ||= now;
  if (critical || now - lastReply > store.settings.freeAfter * 60_000 || (hiddenSince && now - hiddenSince > HIDDEN_GRACE)) void freeModel();
}
let lastLoad: Load["state"] = "ok", reading = false, criticalFor = 0;
const emitLoad = (l: Load) => { lastLoad = l.state; main?.webContents.send("load", l); };
/** Runs while Kera is on screen or answering. Costs next to nothing: one small system query. */
async function watchLoad() {
  if (reading || vault.state !== "open" || (!active.size && !main?.isVisible())) return;
  reading = true;
  try {
    const l = await readLoad(false);
    if (l.state !== "ok" || lastLoad !== "ok") emitLoad(l);
    if (l.state !== "critical") { criticalFor = 0; return; }
    if (!active.size) { freeIfIdle(true); return; }
    // A short peak while the model loads is normal. A lasting one is what freezes a Mac.
    if (++criticalFor >= 4) { for (const [id, a] of active) if (!forced.has(id)) { outOfMemory.add(id); a.abort(); } criticalFor = 0; }
  } finally { reading = false; }
}
const forced = new Set<string>(), outOfMemory = new Set<string>();
/** Null when it's fine to start. Otherwise the reason to hold the message back. */
async function memoryProblem(force: boolean | undefined): Promise<Extract<Result<null>, { ok: false }> | null> {
  const model = store.settings.model;
  if (force || !model) return null;
  const running = (await engine.running()).includes(model);
  const l = await readLoad(true);
  if (hasRoom(l, MODELS.find((m) => m.name === model)?.sizeGB ?? 4, running)) return null;
  return { ok: false, error: "Your Mac doesn't have enough free memory right now.", memory: l };
}

// ---------- Replies ----------

const active = new Map<string, AbortController>();
const replies = new Set<Promise<unknown>>();
const emitChat = (e: ChatEvent) => main?.webContents.send("chat-event", e);
const sendBusy = () => bubble?.webContents.send("busy", active.size > 0);

function reply(chatId: string, translate?: { docs: string[]; to: string }) { const p = writeReply(chatId, translate); replies.add(p); void p.finally(() => replies.delete(p)); return p; }
async function writeReply(chatId: string, translate?: { docs: string[]; to: string }): Promise<Result<null>> {
  const chat = store.get(chatId);
  if (!chat) return { ok: false, error: "This chat no longer exists." };
  const model = store.settings.model;
  if (!model) return { ok: false, error: "Choose a model in Settings first." };
  const ac = new AbortController();
  active.set(chatId, ac);
  const msg: Message = { id: randomUUID(), role: "assistant", content: "", at: Date.now(), model };
  let pending = "", flushed = 0;
  const flush = () => { if (pending) emitChat({ type: "delta", chatId, messageId: msg.id, text: pending }); pending = ""; flushed = Date.now(); };
  try {
    const about = store.about();
    // A translation goes piece by piece, each as a small request of its own. That keeps it complete and leaves nothing to get distracted by.
    const toTranslate = translate ? chat.docs.filter((d) => translate.docs.includes(d.id)) : [];
    const pieces = translate ? toTranslate.flatMap((d) => chunk(d.name, store.docTexts(chat).find((t) => t.id === d.id)?.pages ?? [], 600)) : [];
    if (translate && !pieces.length) throw new Error("That document is no longer attached. Attach it again, then try once more.");
    if (pieces.length > 300) throw new Error("That's too long to translate in one go. Split the document into smaller files.");
    const p = translate ? { messages: [], reserve: Math.floor(contextSize / 2), journal: undefined, sources: { mode: "full" as const, docs: toTranslate.map((d) => d.name), excerpts: [] } } : buildPrompt(chat.messages.filter((m) => (m.role === "user" || m.end !== "error") && !m.reminder && !m.note && !m.memory && !m.translate), chat.docs, store.docTexts(chat), contextSize, new Date(), chat.journal ? store.journal() : null, about.use ? aboutLines(about, store.settings.name) : []);
    msg.sources = p.sources;
    msg.journal = p.journal;
    if (translate) msg.translated = translate;
    chat.messages.push(msg);
    emitChat({ type: "message", chatId, message: { ...msg } });
    sendBusy();

    if (!(await engine.start())) throw Object.assign(new Error("not running"), { code: "ECONNREFUSED" });
    // Checked every time, so a cloud-hosted model can never receive a message.
    if (!(await engine.localModels()).includes(model)) throw new Error("model not found");
    modelInUse = model;
    /** One request to the model. With `watch`, a refusal in the first lines ends it early and returns false. */
    const once = async (messages: object[], options: object, watch: boolean) => {
      const body = { model, messages, stream: true, keep_alive: `${store.settings.freeAfter}m`, options: { num_ctx: contextSize, num_predict: p.reserve, ...options } };
      const run = async (extra: object) => {
        let finished = false, text = "";
        for await (const e of engine.stream("/api/chat", { ...body, ...extra }, ac.signal)) {
          const t = e.message?.content ?? "";
          text += t; msg.content += t; pending += t;
          if (e.done) { finished = true; if (e.done_reason === "length") msg.end = "length"; }
          // Nothing is shown until it's clear that this isn't a refusal.
          if (watch && (text.length > 320 || e.done)) { if (isRefusal(text)) return false; watch = false; }
          if (!watch && Date.now() - flushed > 40) flush();
        }
        if (!finished) throw new Error("socket hang up");
        return true;
      };
      // Skipping the model's private "thinking" phase makes replies start much sooner.
      try { return await run({ think: false }); }
      catch (e: any) { if (e.status === 400 && /think/i.test(e.message)) return run({}); throw e; }
    };
    if (translate) {
      for (const [i, piece] of pieces.entries()) {
        if (pieces.length > 1) emitChat({ type: "message", chatId, message: { ...msg, progress: [i + 1, pieces.length] } });
        const first = i === 0 || pieces[i - 1].doc !== piece.doc;
        const gap = (msg.content ? "\n\n" : "") + (first && toTranslate.length > 1 ? `**${piece.doc}**\n\n` : "");
        msg.content += gap; pending += gap;
        // Single line breaks would run together on screen, so they become real ones.
        const at = msg.content.length;
        await once([{ role: "user", content: translatePrompt(piece.text, translate.to) }], { temperature: 0.2, presence_penalty: 0, repeat_penalty: 1 }, false);
        msg.content = msg.content.slice(0, at) + msg.content.slice(at).trim().replace(/([^\n ]) *\n(?!\n)/g, "$1  \n");
        pending = "";
      }
    } else {
      const working = chat.docs.length > 0 || !!chat.journal;
      const fine = await once(p.messages, working ? { temperature: 0.4 } : { temperature: 0.7 }, working);
      if (!fine) {
        // The model refused something it can do. Ask once more with nothing but the text and the request.
        msg.content = ""; pending = ""; delete msg.end;
        await once([p.messages.at(-1)!], { temperature: 0.2 }, false);
      }
      const claim = falseClaim(msg.content), asked = chat.messages.findLast((m) => m.role === "user")?.content ?? "";
      if (claim) msg.unsaved = { what: claim, claimed: true };
      else if (/\bremind(?:er|ers| me)\b|შეხსენებ/i.test(asked)) msg.unsaved = { what: "reminder", claimed: false };
    }
  } catch (e) {
    if (outOfMemory.delete(chatId)) { msg.end = "error"; msg.error = "Kera stopped this reply because your Mac was running out of memory and might have frozen. Close some apps, then try again."; }
    else if (ac.signal.aborted) msg.end = "stopped";
    else if (e instanceof TooLong) { active.delete(chatId); chat.messages.pop(); store.save(chat); return { ok: false, error: e.message }; }
    else { msg.end = "error"; msg.error = engine.friendly(e); }
  }
  flush();
  active.delete(chatId); forced.delete(chatId); outOfMemory.delete(chatId); lastReply = Date.now();
  if (msg.error?.startsWith("Kera stopped")) void freeModel();
  lastUse = Math.max(lastUse, Date.now() - 60_000); // a long answer shouldn't lock before it can be read
  chat.updated = Date.now();
  store.save(chat);
  emitChat({ type: "end", chatId, message: { ...msg } });
  sendBusy();
  return { ok: true, value: null };
}

// ---------- Requests from the chat window ----------

async function status(): Promise<Status> {
  const running = await engine.isRunning();
  let freeGB = 0;
  try { const s = await statfs(homedir()); freeGB = (s.bavail * s.bsize) / 1e9; } catch {}
  return {
    engine: running ? "running" : engine.isInstalled() ? "stopped" : "missing",
    loaded: running && !!store.settings.model && (await engine.running()).includes(store.settings.model),
    models: running ? await engine.localModels().catch(() => []) : [],
    memGB, freeGB, settings: store.settings, openAtLogin: app.getLoginItemSettings().openAtLogin, pulling: pulling?.model ?? null,
    vault: vault.state, questions: vault.questions, damaged: store.damaged,
  };
}
async function confirm(message: string, detail: string, button: string) {
  const { response } = await dialog.showMessageBox(main!, { type: "warning", message, detail, buttons: [button, "Cancel"], defaultId: 1, cancelId: 1 });
  return response === 0;
}

/** Everything else needs the password first. */
const OPEN_WHILE_LOCKED = new Set(["status", "startEngine", "openEngineDownload", "pull", "cancelPull", "deleteModel", "saveSettings", "createVault", "unlock", "checkAnswers", "resetPassword", "restore", "erase", "activeChats", "copy"]);
const HIDDEN_GRACE = process.env.KERA_TEST_TICK ? 1000 : 30_000;
const TICK = Number(process.env.KERA_TEST_TICK) || 5000;
const MAX_DOC_CHARS = 4_000_000;
const handlers: Record<string, (...a: any[]) => unknown> = {
  status,
  startEngine: () => engine.start(),
  openEngineDownload: () => shell.openExternal("https://ollama.com/download"),
  pull,
  cancelPull: () => pulling?.abort.abort(),
  async deleteModel(model: string): Promise<Result<boolean>> {
    if (!(await confirm(`Delete ${modelLabel(model)}?`, "This frees up its disk space. You can download it again later.", "Delete"))) return { ok: true, value: false };
    try { await engine.removeModel(model); if (store.settings.model === model) changeSettings({ model: (await engine.localModels())[0] ?? null }); return { ok: true, value: true }; }
    catch (e) { return { ok: false, error: engine.friendly(e) }; }
  },
  async createVault(password: unknown, questions: any, answers: any): Promise<Result<null>> {
    const bad = checkPassword(password) ?? checkQuestions(questions, answers);
    if (bad) return { ok: false, error: bad };
    return attemptTo(async () => { await vault.create(password as string, questions.map((q: string) => q.trim()), answers); opened(); return null; });
  },
  async unlock(password: unknown) { const r = await guarded(() => vault.unlock(String(password)), "That's not the right password."); if (r.ok) opened(); return r; },
  checkAnswers: (answers: unknown) => guarded(async () => Array.isArray(answers) && vault.checkAnswers(answers.map(String)), "At least one answer is wrong."),
  async resetPassword(password: unknown): Promise<Result<null>> {
    const bad = checkPassword(password); if (bad) return { ok: false, error: bad };
    return attemptTo(async () => { await vault.resetPassword(password as string); opened(); return null; });
  },
  async changePassword(current: unknown, next: unknown): Promise<Result<null>> {
    const bad = checkPassword(next); if (bad) return { ok: false, error: bad };
    const r = await attemptTo(() => guarded(() => vault.changePassword(String(current), next as string), "Your current password isn't right."));
    if (r.ok && r.value.ok && store.settings.backupOn) runBackup(); // so the newest backup opens with the new password
    return r.ok ? r.value : r;
  },
  async changeQuestions(current: unknown, questions: any, answers: any): Promise<Result<null>> {
    const bad = checkQuestions(questions, answers); if (bad) return { ok: false, error: bad };
    const r = await attemptTo(() => guarded(() => vault.changeQuestions(String(current), questions.map((q: string) => q.trim()), answers), "Your current password isn't right."));
    if (r.ok && r.value.ok && store.settings.backupOn) runBackup();
    return r.ok ? r.value : r;
  },
  lock,
  erase,

  async chooseBackup() {
    const dir = await pickFolder("Choose where Kera keeps its backups", "Use This Folder");
    if (dir) { store.saveSettings({ backupDir: dir, backupOn: true }); runBackup(); }
    return status();
  },
  backupNow() { runBackup(); return status(); },
  async restore(): Promise<Result<boolean>> {
    const dir = await pickFolder("Choose a Kera backup folder", "Restore");
    if (!dir) return { ok: true, value: false };
    return attemptTo(() => { restore(dir, store.dir); reminders.reload(); return true; });
  },
  async exportJournal(): Promise<Result<string | null>> {
    const dir = await pickFolder("Choose where to save your journal as text files", "Export Here");
    return dir ? attemptTo(() => exportNotes(store.journal(), dir)) : { ok: true, value: null };
  },

  about: () => store.about(),
  saveAbout: (a: unknown) => store.saveAbout(a),
  forget: (id: string) => store.forget(String(id)),
  saveChatMemory(chatId: string, messageId: string, text: string): Result<null> {
    const c = store.get(chatId), m = c?.messages.find((x) => x.id === messageId), t = String(text).trim();
    if (!c || !m?.memory || m.memory.saved) return { ok: false, error: "This is already saved." };
    if (!t) return { ok: false, error: "Write something to remember." };
    store.remember(t);
    m.memory = { text: t, saved: true };
    store.save(c); emitChat({ type: "end", chatId, message: m });
    return { ok: true, value: null };
  },

  notes: () => store.journal(),
  saveNote: (date: string, text: string) => store.saveNote(String(date), String(text)),

  reminders: () => reminders.list(),
  addReminder(d: ReminderDraft): Result<null> { const e = reminders.add(d); return e ? { ok: false, error: e } : { ok: true, value: null }; },
  finishReminder: (id: string, done: boolean) => reminders.finish(id, !!done),
  deleteReminder: (id: string) => reminders.remove(id),
  previewAlert() { preview = true; syncAlert(true); },
  async translate(chatId: string, messageId: string, to: string, force?: boolean): Promise<Result<null>> {
    const c = store.get(chatId), m = c?.messages.find((x) => x.id === messageId);
    if (!c || !m?.translate || m.translate.done || !LANGUAGES.includes(to)) return { ok: false, error: "Choose a language." };
    if (active.has(chatId)) return { ok: false, error: "Wait for the current reply to finish." };
    const problem = await memoryProblem(force); if (problem) return problem;
    const docs = m.translate.docs;
    c.messages = c.messages.filter((x) => x !== m); // the question has been answered, so it makes way for the translation
    if (force) forced.add(chatId);
    return reply(chatId, { docs, to });
  },
  proposeReminder(chatId: string, messageId: string) {
    const c = store.get(chatId); if (!c || active.has(chatId)) return;
    const mine = c.messages.slice(0, c.messages.findIndex((m) => m.id === messageId)).filter((m) => m.role === "user").map((m) => m.content).reverse();
    // The request may be a message or two back ("but I don't see that reminder").
    const now = new Date(), found = mine.slice(0, 4).map((t, i) => parseReminder(t, now, mine[i + 1])).find((d) => d?.text);
    const fallback = parseReminder("remind me to " + (mine[0] ?? "").slice(0, 300), now);
    const draft = found ?? fallback;
    if (draft) addCard(c, { reminder: { ...draft, saved: false } });
  },
  /** Opens only a link the person wrote in their own reminder, in their usual browser. */
  openReminderLink(id: string) { const u = linkIn(reminders.list().find((r) => r.id === id)?.text ?? ""); if (u) return shell.openExternal(u); },
  proposeNote(chatId: string, text: string) { const c = store.get(chatId); if (c && !active.has(chatId)) addCard(c, { note: { date: iso(new Date()), text: String(text), saved: false } }); },
  saveChatNote(chatId: string, messageId: string, d: NoteDraft): Result<null> {
    const c = store.get(chatId), m = c?.messages.find((x) => x.id === messageId);
    if (!c || !m?.note || m.note.saved) return { ok: false, error: "This is already in your journal." };
    const text = String(d.text).trim();
    if (!text) return { ok: false, error: "Write something to add." };
    if (!isDate(String(d.date))) return { ok: false, error: "Choose a date." };
    store.appendNote(d.date, text);
    m.note = { date: d.date, text, saved: true };
    store.save(c); emitChat({ type: "end", chatId, message: m });
    return { ok: true, value: null };
  },
  saveChatReminder(chatId: string, messageId: string, d: ReminderDraft): Result<null> {
    const c = store.get(chatId), m = c?.messages.find((x) => x.id === messageId);
    if (!c || !m?.reminder || m.reminder.saved) return { ok: false, error: "This reminder is already saved." };
    const e = reminders.add(d); if (e) return { ok: false, error: e };
    m.reminder = { text: String(d.text).trim(), at: d.onOpen ? null : d.at, repeat: d.repeat, onOpen: !!d.onOpen, saved: true };
    store.save(c); emitChat({ type: "end", chatId, message: m });
    return { ok: true, value: null };
  },

  saveSettings({ openAtLogin, ...raw }: Partial<Settings> & { openAtLogin?: boolean }) {
    // Only these can be set from the window. The backup folder, for example, always goes through the folder picker.
    const allowed = ["setupDone", "freeAfter", "name", "uses", "model", "bubble", "bubbleOnTop", "theme", "lockMinutes", "lockOnSleep", "sound", "backupOn"] as const;
    const patch = Object.fromEntries(allowed.filter((k) => k in raw).map((k) => [k, raw[k]])) as Partial<Settings>;
    if ("name" in patch) patch.name = String(patch.name ?? "").trim().slice(0, 40);
    if (patch.freeAfter !== undefined && ![1, 2, 10].includes(patch.freeAfter)) delete patch.freeAfter;
    if (patch.model && patch.model !== store.settings.model) void freeModel(); // never keep two models in memory
    if (patch.theme && !validTheme(patch.theme)) delete patch.theme;
    if (patch.lockMinutes !== undefined && ![5, 10, 30].includes(patch.lockMinutes)) delete patch.lockMinutes;
    if (typeof openAtLogin === "boolean") app.setLoginItemSettings({ openAtLogin });
    changeSettings(patch);
    return status();
  },
  chats: () => store.list(),
  chat: (id: string) => store.get(id),
  createChat: (journal: boolean) => store.create(!!journal),
  setChatJournal(id: string, on: boolean) { const c = store.get(id); if (c) { c.journal = !!on; store.save(c); } },
  renameChat(id: string, title: string) { const c = store.get(id); const t = String(title).trim().slice(0, 120); if (c && t) { c.title = t; store.save(c); } },
  async deleteChat(id: string) {
    const c = store.get(id); if (!c) return true;
    if (!(await confirm(`Delete “${c.title}”?`, "The chat and the saved text of its documents will be permanently deleted. Your original files are not touched.", "Delete"))) return false;
    active.get(id)?.abort();
    store.delete(id);
    return true;
  },
  addDoc(chatId: string, name: string, pages: string[]) {
    const c = store.get(chatId); if (!c) return { ok: false, error: "This chat no longer exists." };
    const clean = pages.map(String);
    if (clean.reduce((n, p) => n + p.length, 0) > MAX_DOC_CHARS) return { ok: false, error: `${name} is too long. Split it into smaller files.` };
    return { ok: true, value: store.addDoc(c, String(name).slice(0, 200), clean) };
  },
  removeDoc(chatId: string, docId: string) { const c = store.get(chatId); if (c) store.removeDoc(c, docId); },
  freeModel: async () => { await freeModel(); return status(); },
  async send(chatId: string, text: string, force?: boolean): Promise<Result<null>> {
    const c = store.get(chatId); const t = String(text).trim();
    if (!c || !t) return { ok: false, error: "Nothing to send." };
    if (active.has(chatId)) return { ok: false, error: "Wait for the current reply to finish." };
    if (!store.settings.model) return { ok: false, error: "Choose a model in Settings first." };
    const now = new Date();
    const lastOf = (role: Message["role"]) => c.messages.findLast((x) => x.role === role && x.content)?.content ?? "";
    // Cards need no model, so they work however full the memory is.
    const translate = parseTranslate(t, c.docs);
    const draft = parseReminder(t, now, lastOf("user")), memory = draft ? null : parseMemory(t), note = draft || memory ? null : parseNote(t, now, { mine: lastOf("user"), reply: lastOf("assistant") });
    if (!draft && !memory && !note && !(translate && !translate.to)) { const problem = await memoryProblem(force); if (problem) return problem; if (active.has(chatId)) return { ok: false, error: "Wait for the current reply to finish." }; }
    if (!c.messages.length) c.title = t.replace(/\s+/g, " ").slice(0, 60);
    const m: Message = { id: randomUUID(), role: "user", content: t, at: Date.now() };
    c.messages.push(m); c.updated = Date.now(); store.save(c);
    emitChat({ type: "message", chatId, message: m });
    if (draft) { addCard(c, { reminder: { ...draft, saved: false } }); return { ok: true, value: null }; }
    if (memory) { addCard(c, { memory: { text: memory, saved: false } }); return { ok: true, value: null }; }
    if (note) { addCard(c, { note: { ...note, saved: false } }); return { ok: true, value: null }; }
    if (translate && !translate.to) { addCard(c, { translate: { docs: translate.docs, names: c.docs.filter((d) => translate.docs.includes(d.id)).map((d) => d.name).join(" and "), done: false } }); return { ok: true, value: null }; }
    if (force) forced.add(chatId);
    return reply(chatId, translate?.to ? { docs: translate.docs, to: translate.to } : undefined);
  },
  async retry(chatId: string, force?: boolean): Promise<Result<null>> {
    const c = store.get(chatId);
    if (!c || active.has(chatId)) return { ok: false, error: "Wait for the current reply to finish." };
    const problem = await memoryProblem(force); if (problem) return problem;
    if (active.has(chatId)) return { ok: false, error: "Wait for the current reply to finish." };
    if (force) forced.add(chatId);
    const again = c.messages.at(-1)?.translated; // a translation is redone as a translation
    while (c.messages.at(-1)?.role === "assistant") c.messages.pop();
    if (!c.messages.length) return { ok: false, error: "Nothing to try again." };
    return reply(chatId, again);
  },
  stop: (chatId: string) => active.get(chatId)?.abort(),
  activeChats: () => [...active.keys()],
  copy: (text: string) => clipboard.writeText(String(text)),
};

// ---------- Start ----------

app.on("second-instance", showMain);
app.on("activate", showMain);
app.on("before-quit", () => { quitting = true; });
app.on("window-all-closed", () => {});
app.on("will-quit", () => { globalShortcut.unregisterAll(); if (modelInUse) engine.unloadOnQuit(modelInUse); });

app.whenReady().then(() => {
  const dir = join(app.getPath("userData"), "data");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  vault = new Vault(dir);
  store = new Store(dir, vault);
  reminders = new Reminders(store, (ring) => { syncAlert(ring); main?.webContents.send("reminders"); });
  lockDown();
  for (const [name, f] of Object.entries(handlers))
    ipcMain.handle(name, (e: IpcMainInvokeEvent, ...a) => { if (e.sender !== main?.webContents || !e.senderFrame?.url.startsWith(ORIGIN)) throw new Error("Not allowed"); if (!OPEN_WHILE_LOCKED.has(name) && vault.state !== "open") throw new Error("Kera is locked."); return f(...a); });
  ipcMain.on("touch", (e) => { if (e.sender === main?.webContents) lastUse = Date.now(); });
  ipcMain.on("flushed", (e) => { if (e.sender === main?.webContents) onFlushed?.(); });
  ipcMain.on("save-note-now", (e, date, text) => { if (e.sender === main?.webContents && vault.state === "open") { try { store.saveNote(String(date), String(text)); } catch {} } e.returnValue = null; });
  bubbleEvents();
  alertEvents();
  appMenu();
  const icon = nativeImage.createFromPath(join(__dirname, "tray-Template.png"));
  icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip("Kera");
  tray.setContextMenu(Menu.buildFromTemplate(quickMenu()));
  createMain();
  syncBubble();
  globalShortcut.register(SHORTCUT, toggleMain);
  for (const ev of ["display-removed", "display-metrics-changed"] as const) screen.on(ev as "display-removed", () => { if (bubble) { const b = bubble.getBounds(); placeBubble(b.x, b.y); } });
  powerMonitor.on("suspend", () => { if (store.settings.lockOnSleep) void lock(); });
  powerMonitor.on("lock-screen", () => { if (store.settings.lockOnSleep) void lock(); });
  powerMonitor.on("resume", () => reminders.tick(true));
  powerMonitor.on("unlock-screen", () => reminders.tick(true));
  setTimeout(() => reminders.tick(true), 1500);
  setInterval(() => {
    reminders.tick();
    freeIfIdle();
    void watchLoad();
    if (vault.state !== "open") return;
    if (!active.size && Date.now() - lastUse > store.settings.lockMinutes * 60_000) void lock();
    else dailyBackup();
  }, TICK);

  // After an automatic start at login, wait quietly as the floating button.
  if (!app.getLoginItemSettings().wasOpenedAtLogin || !store.settings.setupDone) main!.once("ready-to-show", showMain);
});
