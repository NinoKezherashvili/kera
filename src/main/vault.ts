import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, writeSync } from "node:fs";
import { join } from "node:path";
import type { VaultState } from "../shared/types";

/**
 * One random key encrypts every file (AES-256-GCM). That key is saved only in locked form, twice:
 * once locked by the password, once by the three answers together. Neither is ever stored.
 */
interface Wrapped { salt: string; iv: string; tag: string; key: string }
interface VaultFile { v: 1; password: Wrapped; answers: Wrapped; questions: string[] }

// Deliberately slow and memory-hungry (128 MB per guess), to make mass guessing impractical.
const COST = { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 2 ** 20 };
const MAGIC = Buffer.from("KERA1");

const derive = (secret: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scrypt(secret.normalize("NFKC"), salt, 32, COST, (e, k) => (e ? no(e) : ok(k))));

/** Capital letters, extra spaces and punctuation at the ends don't matter. */
export const cleanAnswer = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim().replace(/^[\s.,!?'"“”‘’]+|[\s.,!?'"“”‘’]+$/g, "");
const joinAnswers = (a: string[]) => JSON.stringify(a.map(cleanAnswer));

async function wrap(key: Buffer, secret: string): Promise<Wrapped> {
  const salt = randomBytes(16), iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", await derive(secret, salt), iv);
  const data = Buffer.concat([c.update(key), c.final()]);
  return { salt: salt.toString("base64"), iv: iv.toString("base64"), tag: c.getAuthTag().toString("base64"), key: data.toString("base64") };
}
async function unwrap(w: Wrapped, secret: string): Promise<Buffer | null> {
  const b = (s: string) => Buffer.from(s, "base64");
  const k = await derive(secret, b(w.salt));
  try { const d = createDecipheriv("aes-256-gcm", k, b(w.iv)); d.setAuthTag(b(w.tag)); return Buffer.concat([d.update(b(w.key)), d.final()]); } catch { return null; }
}
/** Writes to a temporary file, makes sure it reached the disk, then swaps it in. */
export function writeSafe(path: string, data: Buffer | string) {
  const fd = openSync(path + ".tmp", "w", 0o600);
  try { writeSync(fd, data as string); fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(path + ".tmp", path);
}

export class Vault {
  private key: Buffer | null = null;
  private recovered: Buffer | null = null;
  private path: string;
  constructor(dir: string) { this.path = join(dir, "vault.json"); }

  private read(): VaultFile { return JSON.parse(readFileSync(this.path, "utf8")); }
  /** Checks that the new locks really open before replacing the old ones. */
  private async save(f: VaultFile, key: Buffer, password?: string, answers?: string[]) {
    const same = (k: Buffer | null) => k !== null && k.equals(key);
    if (password !== undefined && !same(await unwrap(f.password, password))) throw new Error("The password check failed. Nothing was changed.");
    if (answers && !same(await unwrap(f.answers, joinAnswers(answers)))) throw new Error("The answer check failed. Nothing was changed.");
    writeSafe(this.path, JSON.stringify(f));
  }
  get state(): VaultState { return this.key ? "open" : existsSync(this.path) ? "locked" : "none"; }
  get questions(): string[] { try { return this.read().questions; } catch { return []; } }

  async create(password: string, questions: string[], answers: string[]) {
    if (existsSync(this.path)) throw new Error("Kera already has a password.");
    const key = randomBytes(32);
    await this.save({ v: 1, password: await wrap(key, password), answers: await wrap(key, joinAnswers(answers)), questions }, key, password, answers);
    this.key = key;
  }
  async unlock(password: string) { const k = await unwrap(this.read().password, password); if (k) this.key = k; return !!k; }
  async check(password: string) { return !!(await unwrap(this.read().password, password)); }
  async checkAnswers(answers: string[]) { this.recovered = await unwrap(this.read().answers, joinAnswers(answers)); return !!this.recovered; }
  async resetPassword(password: string) {
    const k = this.recovered; if (!k) throw new Error("Answer your questions first.");
    await this.save({ ...this.read(), password: await wrap(k, password) }, k, password);
    this.key = k; this.recovered = null;
  }
  async changePassword(current: string, next: string) {
    const f = this.read(), k = await unwrap(f.password, current); if (!k) return false;
    await this.save({ ...f, password: await wrap(k, next) }, k, next);
    return true;
  }
  async changeQuestions(current: string, questions: string[], answers: string[]) {
    const f = this.read(), k = await unwrap(f.password, current); if (!k) return false;
    await this.save({ ...f, questions, answers: await wrap(k, joinAnswers(answers)) }, k, undefined, answers);
    return true;
  }
  lock() { this.key?.fill(0); this.recovered?.fill(0); this.key = this.recovered = null; }

  /** `name` is bound into the encryption, so one file can't be passed off as another. */
  seal(name: string, value: unknown): Buffer {
    if (!this.key) throw new Error("Kera is locked.");
    const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", this.key, iv);
    c.setAAD(Buffer.from(name));
    const data = Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]);
    return Buffer.concat([MAGIC, iv, c.getAuthTag(), data]);
  }
  open<T>(name: string, b: Buffer): T {
    if (!this.key) throw new Error("Kera is locked.");
    if (!b.subarray(0, 5).equals(MAGIC)) throw new Error("Not a Kera file.");
    const d = createDecipheriv("aes-256-gcm", this.key, b.subarray(5, 17));
    d.setAAD(Buffer.from(name)); d.setAuthTag(b.subarray(17, 33));
    return JSON.parse(Buffer.concat([d.update(b.subarray(33)), d.final()]).toString("utf8"));
  }
}
