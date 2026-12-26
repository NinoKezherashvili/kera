import "./alert.css";
import type { AlertItem, Theme } from "../shared/types";
import { applyTheme } from "./applyTheme";
import { beep } from "./beep";
interface Api { ready(): void; done(id: string): void; snooze(id: string): void; open(): void; onAlert(cb: (v: { items: AlertItem[]; ring: boolean }) => void): void; onTheme(cb: (t: Theme) => void): void }
const api = (window as unknown as { reminder: Api }).reminder;
const $ = (id: string) => document.getElementById(id)!;
let id = "";
api.onTheme(applyTheme);
api.onAlert(({ items, ring }) => {
  const r = items[0]; if (!r) return;
  id = r.id;
  const time = r.at === null ? "" : `, ${new Date(r.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
  $("when").textContent = `Reminder${time}${items.length > 1 ? ` (1 of ${items.length})` : ""}`;
  $("text").textContent = r.text ?? "Unlock Kera to read it";
  // While locked, nobody should be able to tick off a reminder its owner hasn't read.
  $("done").textContent = r.text === null ? "Open Kera" : "Done";
  $("done").onclick = () => (r.text === null ? api.open() : api.done(id));
  $("card").hidden = false;
  if (ring) beep();
});
$("later").onclick = () => api.snooze(id);
$("open").onclick = () => api.open();
api.ready();
