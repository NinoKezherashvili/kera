import http from "node:http";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { execFile, spawn } from "node:child_process";

/** Always this computer. KERA_TEST_ENGINE_PORT only changes the port, never the address. */
const HOST = "127.0.0.1";
const PORT = Number(process.env.KERA_TEST_ENGINE_PORT) || 11434;

export class EngineError extends Error { constructor(message: string, public status = 0) { super(message); } }

function request(method: string, path: string, body: unknown, signal?: AbortSignal, timeout = 0): Promise<http.IncomingMessage> {
  return new Promise((resolve, reject) => {
    const data = body === undefined ? undefined : JSON.stringify(body);
    // Plain http has no overall time limit, which matters: a slow Mac can take minutes to read a long document.
    const req = http.request({ host: HOST, port: PORT, method, path, signal, headers: data ? { "content-type": "application/json", "content-length": Buffer.byteLength(data) } : {} }, (res) => { req.setTimeout(0); resolve(res); });
    if (timeout) req.setTimeout(timeout, () => req.destroy(new EngineError("Ollama did not answer in time.")));
    req.on("error", reject);
    req.end(data);
  });
}
async function text(res: http.IncomingMessage) { let s = ""; res.setEncoding("utf8"); for await (const c of res) s += c; return s; }
const errorText = (s: string) => { try { return JSON.parse(s).error ?? s; } catch { return s; } };

async function json(method: string, path: string, body?: unknown, timeout = 3000): Promise<any> {
  const res = await request(method, path, body, undefined, timeout);
  const s = await text(res);
  if (res.statusCode! >= 400) throw new EngineError(String(errorText(s)), res.statusCode);
  return s ? JSON.parse(s) : null;
}

export async function* stream(path: string, body: unknown, signal: AbortSignal): AsyncGenerator<any> {
  const res = await request("POST", path, body, signal);
  if (res.statusCode! >= 400) throw new EngineError(String(errorText(await text(res))), res.statusCode);
  res.setEncoding("utf8");
  let buf = "";
  const parse = (line: string) => { const o = JSON.parse(line); if (o.error) throw new EngineError(String(o.error)); return o; };
  for await (const c of res) {
    buf += c;
    let i: number;
    while ((i = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) yield parse(line); }
  }
  if (buf.trim()) yield parse(buf);
}

export async function isRunning() { try { await json("GET", "/api/version", undefined, 1500); return true; } catch { return false; } }

/** Models stored on this Mac. Ollama can also list models that run on its servers; those are left out so nothing is sent away. */
export async function localModels(): Promise<string[]> {
  const { models = [] } = await json("GET", "/api/tags");
  return models
    .filter((m: any) => !m.remote_host && !m.remote_model && !/[:-]cloud$/.test(m.name) && !/bert/.test(m.details?.family ?? ""))
    .map((m: any) => m.name as string);
}
/** Models taking up memory at this moment. */
export const running = async (): Promise<string[]> => { try { return ((await json("GET", "/api/ps"))?.models ?? []).map((m: any) => m.name as string); } catch { return []; } };
/** Fire and forget, for when Kera quits: a separate small process finishes the request after Kera is gone. */
export function unloadOnQuit(model: string) { const p = spawn("/usr/bin/curl", ["-s", "-m", "5", "-X", "POST", `http://${HOST}:${PORT}/api/generate`, "-d", JSON.stringify({ model, keep_alive: 0 })], { detached: true, stdio: "ignore" }); p.on("error", () => {}); p.unref(); }
/** Clears the model, and the last conversation with it, out of memory. */
export const unload = (model: string) => json("POST", "/api/generate", { model, keep_alive: 0 }, 5000).catch(() => {});
export const removeModel = (model: string) => json("DELETE", "/api/delete", { model }, 20000);

const APPS = ["/Applications/Ollama.app", `${homedir()}/Applications/Ollama.app`];
const CLIS = ["/opt/homebrew/bin/ollama", "/usr/local/bin/ollama"];
export const isInstalled = () => [...APPS, ...CLIS].some((p) => existsSync(p));

export async function start(): Promise<boolean> {
  if (await isRunning()) return true;
  const app = APPS.find((p) => existsSync(p));
  const cli = CLIS.find((p) => existsSync(p));
  if (app) execFile("open", ["-g", "-j", app], () => {});
  else if (cli) { const p = spawn(cli, ["serve"], { detached: true, stdio: "ignore" }); p.on("error", () => {}); p.unref(); }
  else return false;
  for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 500)); if (await isRunning()) return true; }
  return false;
}

export function friendly(e: any): string {
  const m = String(e?.message ?? e);
  if (e?.code === "ECONNREFUSED" || e?.code === "ECONNRESET" || /aborted|socket hang up/.test(m)) return "Lost the connection to Ollama, the program that runs the model. Check that it's open, then try again.";
  if (/newer version|requires.*version|412/.test(m)) return "Your Ollama is too old for this model. Update Ollama, then try again.";
  if (/not found/.test(m)) return "This model isn't on your Mac any more. Download it again in Settings.";
  if (/memory/.test(m)) return "There isn't enough free memory for this model. Close some apps or switch to a smaller model in Settings.";
  if (/no such host|dial tcp|lookup|timeout|network/i.test(m)) return "The download was interrupted. Check your internet connection and try again. It will continue where it stopped.";
  if (/no space/.test(m)) return "Your disk is full. Free up some space and try again.";
  return m;
}
