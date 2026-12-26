export type Use = "everyday" | "documents";

export interface ModelOption { name: string; label: string; sizeGB: number; minMemGB: number; about: string }

export interface DocMeta { id: string; name: string; pages: number; chars: number }
export interface DocText { id: string; pages: string[] }

export interface Excerpt { doc: string; page: number | null; text: string }
/** What the model was actually given from the attached documents. */
export interface Sources { mode: "full" | "relevant" | "spread"; docs: string[]; excerpts: Excerpt[] }
/** Which journal days the model was given. */
export interface JournalSources { mode: "full" | "relevant" | "spread" | "none"; dates: string[]; range: string | null }

export type Repeat = "none" | "daily" | "weekly";
export interface ReminderDraft { text: string; at: number | null; repeat: Repeat; onOpen: boolean }
export interface Reminder extends ReminderDraft { id: string; due: boolean; done: boolean }

/** `alt` is Kera's reply, offered when "add this" could mean either message. */
export interface NoteDraft { date: string; text: string; alt?: string }

/** What the person chose to tell Kera about themselves. Encrypted. Empty means not answered. */
export interface About { use: boolean; age: string; country: string; occupation: string; profession: string; hobbies: string[]; reasons: string[]; extra: string; memories: { id: string; text: string; at: number }[] }

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  at: number;
  model?: string;
  sources?: Sources;
  journal?: JournalSources;
  /** A reminder waiting for a yes, or already saved. */
  reminder?: ReminderDraft & { saved: boolean };
  /** A journal entry waiting for a yes, or already added. */
  note?: NoteDraft & { saved: boolean };
  /** Something to remember, waiting for a yes or already saved. */
  memory?: { text: string; saved: boolean };
  /** The reply talked about saving something, but nothing was saved. `claimed` means it said it had. */
  unsaved?: { what: "reminder" | "journal"; claimed: boolean };
  /** Asks which language to translate files into. */
  translate?: { docs: string[]; names: string; done: boolean };
  /** Set on a reply that is a translation of whole files. */
  translated?: { docs: string[]; to: string };
  /** While a translation is being written: part and number of parts. */
  progress?: [number, number];
  end?: "stopped" | "length" | "error";
  error?: string;
}
export interface Chat { id: string; title: string; updated: number; messages: Message[]; docs: DocMeta[]; journal?: boolean }
export interface ChatSummary { id: string; title: string; updated: number }
export interface Note { date: string; text: string }

/** Each color is [hue 0-360, strength 0-100]: buttons, background, note dots. */
export interface Theme { mode: "light" | "dark" | "auto"; colors: [number, number][] }

export interface AppUse { name: string; gb: number }
/** How full the Mac's memory is, and which apps use the most. */
export interface Load { state: "ok" | "tight" | "critical"; freeGB: number | null; apps: AppUse[] }

export interface Settings {
  /** Minutes after the last reply until the model leaves memory. */
  freeAfter: number;
  setupDone: boolean;
  /** Only used to greet the person. */
  name: string;
  uses: Use[];
  model: string | null;
  bubble: boolean;
  bubbleOnTop: boolean;
  bubblePos: { x: number; y: number } | null;
  theme: Theme;
  lockMinutes: number;
  lockOnSleep: boolean;
  sound: boolean;
  backupOn: boolean;
  backupDir: string | null;
  backupLast: number | null;
  backupError: string | null;
  wrong: number;
  waitUntil: number;
}
export type Engine = "running" | "stopped" | "missing";
export type VaultState = "none" | "locked" | "open";
export interface Status {
  engine: Engine;
  models: string[];
  /** True while the model is taking up memory. */
  loaded: boolean;
  memGB: number;
  freeGB: number;
  settings: Settings;
  openAtLogin: boolean;
  pulling: string | null;
  vault: VaultState;
  questions: string[];
  damaged: number;
}
export interface PullEvent { model: string; phase: "downloading" | "finishing" | "done" | "cancelled" | "error"; done: number; total: number; error?: string }
export type ChatEvent =
  | { type: "message"; chatId: string; message: Message }
  | { type: "delta"; chatId: string; messageId: string; text: string }
  | { type: "end"; chatId: string; message: Message };
export interface AlertItem { id: string; text: string | null; at: number | null }

/** `memory` is set when a message was held back because the Mac is short of memory. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string; memory?: Load };

export interface KeraApi {
  status(): Promise<Status>;
  startEngine(): Promise<boolean>;
  openEngineDownload(): Promise<void>;
  pull(model: string): Promise<Result<null>>;
  cancelPull(): Promise<void>;
  deleteModel(model: string): Promise<Result<boolean>>;
  saveSettings(patch: Partial<Settings> & { openAtLogin?: boolean }): Promise<Status>;

  createVault(password: string, questions: string[], answers: string[]): Promise<Result<null>>;
  unlock(password: string): Promise<Result<null>>;
  checkAnswers(answers: string[]): Promise<Result<null>>;
  resetPassword(password: string): Promise<Result<null>>;
  changePassword(current: string, next: string): Promise<Result<null>>;
  changeQuestions(current: string, questions: string[], answers: string[]): Promise<Result<null>>;
  lock(): Promise<void>;
  /** While open it needs the password. While locked, the word ERASE. */
  erase(proof: string): Promise<Result<null>>;

  chooseBackup(): Promise<Status>;
  backupNow(): Promise<Status>;
  restore(): Promise<Result<boolean>>;
  exportJournal(): Promise<Result<string | null>>;

  about(): Promise<About>;
  saveAbout(a: About): Promise<void>;
  forget(id: string): Promise<void>;
  saveChatMemory(chatId: string, messageId: string, text: string): Promise<Result<null>>;

  notes(): Promise<Note[]>;
  saveNote(date: string, text: string): Promise<void>;
  saveNoteNow(date: string, text: string): void;

  reminders(): Promise<Reminder[]>;
  addReminder(d: ReminderDraft): Promise<Result<null>>;
  finishReminder(id: string, done: boolean): Promise<void>;
  deleteReminder(id: string): Promise<void>;
  previewAlert(): Promise<void>;
  translate(chatId: string, messageId: string, to: string, force?: boolean): Promise<Result<null>>;
  proposeReminder(chatId: string, messageId: string): Promise<void>;
  openReminderLink(id: string): Promise<void>;
  proposeNote(chatId: string, text: string): Promise<void>;
  saveChatNote(chatId: string, messageId: string, d: NoteDraft): Promise<Result<null>>;
  saveChatReminder(chatId: string, messageId: string, d: ReminderDraft): Promise<Result<null>>;

  chats(): Promise<ChatSummary[]>;
  chat(id: string): Promise<Chat | null>;
  createChat(journal: boolean): Promise<Chat>;
  setChatJournal(id: string, on: boolean): Promise<void>;
  renameChat(id: string, title: string): Promise<void>;
  deleteChat(id: string): Promise<boolean>;
  addDoc(chatId: string, name: string, pages: string[]): Promise<Result<DocMeta>>;
  removeDoc(chatId: string, docId: string): Promise<void>;
  send(chatId: string, text: string, force?: boolean): Promise<Result<null>>;
  retry(chatId: string, force?: boolean): Promise<Result<null>>;
  stop(chatId: string): Promise<void>;
  activeChats(): Promise<string[]>;
  copy(text: string): Promise<void>;

  touch(): void;
  flushed(): void;
  freeModel(): Promise<Status>;
  onLoad(cb: (l: Load) => void): () => void;
  onFlush(cb: () => void): () => void;
  onReminders(cb: () => void): () => void;
  onPull(cb: (e: PullEvent) => void): () => void;
  onChat(cb: (e: ChatEvent) => void): () => void;
  onCommand(cb: (c: "new-chat" | "settings" | "reminders") => void): () => void;
}
