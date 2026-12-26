import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { iso } from "../shared/dates";
import type { Note } from "../shared/types";

// vault.json goes last, so a copy that was cut short is never mistaken for a complete one.
const PARTS = ["schedule.json", "reminders.kera", "about.kera", "chats", "docs", "journal", "vault.json"];
const NAME = /^(?:Kera|Kira) backup \d{4}-\d{2}-\d{2}$/;
const byDay = (a: string, b: string) => a.slice(-10).localeCompare(b.slice(-10)) || a.localeCompare(b); // the name changed in version 0.8, so sort by the date
const KEEP = 7;

const copyParts = (from: string, to: string) => {
  for (const p of PARTS) if (existsSync(join(from, p))) cpSync(join(from, p), join(to, p), { recursive: true, filter: (s) => !/\.(tmp|json\.unreadable)$/.test(s) && !/(chats|docs)\/[^/]+\.json$/.test(s) });
};

/** Copies the encrypted files as they are, one folder per day, keeping the last seven. Never copies readable files. */
export function backup(data: string, folder: string) {
  if (!existsSync(folder)) throw new Error(`Kera can't find the folder “${basename(folder)}”. If it's on an external drive, connect the drive.`);
  const name = `Kera backup ${iso(new Date())}`, tmp = join(folder, `.${name}.part`), dest = join(folder, name);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp);
  copyParts(data, tmp);
  if (!existsSync(join(tmp, "vault.json"))) throw new Error("The backup could not be written.");
  rmSync(dest, { recursive: true, force: true });
  renameSync(tmp, dest);
  const old = readdirSync(folder).filter((f) => NAME.test(f) && existsSync(join(folder, f, "vault.json"))).sort(byDay).slice(0, -KEEP);
  for (const f of old) rmSync(join(folder, f), { recursive: true, force: true });
}

/** Accepts one day's backup folder, or the folder that holds them (then uses the newest). */
export function restore(chosen: string, data: string) {
  if (existsSync(join(data, "vault.json"))) throw new Error("Kera already has a password and data on this Mac.");
  const src = existsSync(join(chosen, "vault.json")) ? chosen : readdirSync(chosen).filter((f) => NAME.test(f)).sort(byDay).map((f) => join(chosen, f)).filter((f) => existsSync(join(f, "vault.json"))).at(-1);
  if (!src) throw new Error("There's no Kera backup in that folder.");
  copyParts(src, data);
}

export function exportNotes(notes: Note[], folder: string): string {
  let dest = join(folder, `Kera journal ${iso(new Date())}`);
  for (let i = 2; existsSync(dest); i++) dest = join(folder, `Kera journal ${iso(new Date())} (${i})`);
  mkdirSync(dest);
  for (const n of notes) writeFileSync(join(dest, n.date + ".txt"), n.text, { mode: 0o600 });
  return dest;
}
