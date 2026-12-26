import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { totalmem } from "node:os";
import type { AppUse, Load } from "../shared/types";

const run = (cmd: string, args: string[]) => new Promise<string>((ok) => execFile(cmd, args, { timeout: 4000, maxBuffer: 8e6 }, (_e, out) => ok(out ?? "")));

/** Adds up memory per app from `ps`, counting helpers (every Chrome tab, for example) with the app they belong to. */
export function appsFrom(ps: string): AppUse[] {
  const sum = new Map<string, number>();
  for (const line of ps.split("\n")) {
    const m = /^\s*(\d+)\s+(.+)$/.exec(line);
    if (!m) continue;
    const path = m[2];
    const app = /^(?:\/Applications|\/Users\/[^/]+\/Applications|\/System\/Applications|\/System\/(?:Volumes|Cryptexes)\/.*?\/Applications)\/(?:.*?\/)??([^/]+)\.app\//.exec(path)?.[1] ?? (/com\.apple\.WebKit\.WebContent/.test(path) ? "Safari" : null);
    if (!app || /^(Kera|Kira|Ollama|Finder|Activity Monitor)$/.test(app)) continue;
    sum.set(app, (sum.get(app) ?? 0) + Number(m[1]) / 1024 ** 2);
  }
  return [...sum].map(([name, gb]) => ({ name, gb: Math.round(gb * 10) / 10 })).filter((a) => a.gb >= 0.3).sort((a, b) => b.gb - a.gb).slice(0, 4);
}
/** macOS reports 1 (normal), 2 (warning) or 4 (critical), the same signal behind the graph in Activity Monitor. */
export function parseLoad(sysctl: string): Omit<Load, "apps"> {
  const n = (k: string) => { const m = new RegExp(`${k}: (\\d+)`).exec(sysctl); return m ? Number(m[1]) : null; };
  const level = n("kern.memorystatus_vm_pressure_level"), free = n("kern.memorystatus_level");
  return { state: level === 4 ? "critical" : level === 2 ? "tight" : "ok", freeGB: free === null ? null : (free / 100) * (totalmem() / 2 ** 30) };
}

export async function readLoad(withApps: boolean): Promise<Load> {
  const fake = process.env.KERA_TEST_LOAD;
  if (fake) return existsSync(fake) ? JSON.parse(readFileSync(fake, "utf8")) : { state: "ok", freeGB: null, apps: [] };
  if (process.platform !== "darwin") return { state: "ok", freeGB: null, apps: [] };
  const l = parseLoad(await run("/usr/sbin/sysctl", ["kern.memorystatus_vm_pressure_level", "kern.memorystatus_level"]));
  return { ...l, apps: withApps || l.state !== "ok" ? appsFrom(await run("/bin/ps", ["-axo", "rss=,comm="])) : [] };
}
/** Is there room to start the model? One that's already running has its memory. */
export const hasRoom = (l: Load, modelGB: number, running: boolean) => l.state !== "critical" && (running || l.freeGB === null || l.freeGB >= modelGB * 0.75);
