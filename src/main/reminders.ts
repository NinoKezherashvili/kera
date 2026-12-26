import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import type { AlertItem, Reminder, ReminderDraft } from "../shared/types";
import { nextTime } from "../shared/remind";
import { writeSafe } from "./vault";
import type { Store } from "./store";

/** Times are stored readable so reminders can ring while Kera is locked. The words are stored encrypted. */
interface Timer { id: string; at: number | null; base: number | null; repeat: Reminder["repeat"]; onOpen: boolean; due: boolean; done: boolean }

export class Reminders {
  private timers: Timer[] = [];
  private texts: Record<string, string> | null = null;
  constructor(private store: Store, private changed: (ring: boolean) => void) { this.reload(); }
  private get file() { return join(this.store.dir, "schedule.json"); }
  reload() { try { this.timers = existsSync(this.file) ? JSON.parse(readFileSync(this.file, "utf8")) : []; } catch { this.timers = []; } }
  private save() { writeSafe(this.file, JSON.stringify(this.timers)); }
  unlock() { this.texts = this.store.read<Record<string, string>>("reminders") ?? {}; this.changed(false); }
  lock() { this.texts = null; this.changed(false); }

  list(): Reminder[] {
    const order = (t: Timer) => (t.done ? 2e15 : t.due ? 0 : t.onOpen ? 1 : t.at ?? 1e15);
    return [...this.timers].sort((a, b) => order(a) - order(b)).map(({ id, at, repeat, onOpen, due, done }) => ({ id, at, repeat, onOpen, due, done, text: this.texts?.[id] ?? "" }));
  }
  alerts(): AlertItem[] { return this.timers.filter((t) => t.due).map((t) => ({ id: t.id, text: this.texts ? this.texts[t.id] ?? "Reminder" : null, at: t.at })); }

  add(d: ReminderDraft): string | null {
    if (!this.texts) return "Kera is locked.";
    const text = String(d.text).trim().slice(0, 500);
    if (!text) return "Write what you want to be reminded of.";
    if (!d.onOpen && !(typeof d.at === "number" && Number.isFinite(d.at))) return "Choose a date and time.";
    const repeat = d.onOpen ? "none" : (["daily", "weekly"] as const).find((r) => r === d.repeat) ?? "none";
    let at = d.onOpen ? null : d.at!;
    if (at !== null && at <= Date.now()) { if (repeat === "none") return "That time has already passed. Choose a later one."; at = nextTime(at, repeat, Date.now()); }
    const id = randomUUID();
    this.texts = { ...this.texts, [id]: text };
    this.store.write("reminders", this.texts);
    this.timers.push({ id, at, base: at, repeat, onOpen: !!d.onOpen, due: false, done: false });
    this.save(); this.changed(false);
    return null;
  }
  finish(id: string, done: boolean) {
    const t = this.timers.find((x) => x.id === id); if (!t) return;
    if (done && t.repeat !== "none" && t.base !== null) { t.base = t.at = nextTime(t.base, t.repeat, Date.now()); t.done = false; }
    else t.done = done;
    t.due = false;
    this.save(); this.changed(false);
  }
  snooze(id: string, minutes = 10) { const t = this.timers.find((x) => x.id === id); if (!t) return; t.due = false; t.at = Date.now() + minutes * 60000; this.save(); this.changed(false); }
  remove(id: string) {
    if (!this.texts) return;
    this.timers = this.timers.filter((t) => t.id !== id);
    const { [id]: _, ...rest } = this.texts; this.texts = rest;
    this.save(); this.store.write("reminders", rest); this.changed(false);
  }
  /** `opened` is true when the Mac has just woken up or Kera has just started. */
  tick(opened = false) {
    let ring = false;
    for (const t of this.timers) if (!t.done && !t.due && ((t.at !== null && t.at <= Date.now()) || (opened && t.onOpen && t.at === null))) { t.due = ring = true; }
    if (ring) this.save();
    if (ring || (opened && this.timers.some((t) => t.due))) this.changed(true);
  }
}
