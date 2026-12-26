import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Vault } from "../src/main/vault";
import { Store } from "../src/main/store";
import { Reminders } from "../src/main/reminders";
import { backup, exportNotes, restore } from "../src/main/backup";

const Q = ["cat?", "song?", "box?"], A = ["Blue  Tom", "Summer Rain", "a key"];
const fresh = () => mkdtempSync(join(tmpdir(), "kv-"));
const everything = (d: string): string => readdirSync(d, { withFileTypes: true }).map((e) => (e.isDirectory() ? everything(join(d, e.name)) : e.name + readFileSync(join(d, e.name), "latin1"))).join("\n");
const OLD = "0b9c7a52-1111-4222-8333-444455556666";

test("password, answers and wrong guesses", async () => {
  const d = fresh(), v = new Vault(d);
  await v.create("correct horse battery", Q, A);
  const sealed = v.seal("journal/x", { t: "secret" });
  v.lock();
  assert.equal(v.state, "locked");
  assert.throws(() => v.open("journal/x", sealed));
  assert.equal(await v.unlock("Correct horse battery"), false);
  assert.equal(await v.unlock("correct horse battery"), true);
  assert.deepEqual(v.open("journal/x", sealed), { t: "secret" });
  assert.throws(() => v.open("journal/y", sealed), "a file can't pose as another");
  const bad = Buffer.from(sealed); bad[bad.length - 1] ^= 1;
  assert.throws(() => v.open("journal/x", bad), "tampering is noticed");
  v.lock();
  assert.equal(await v.checkAnswers(["blue tom", "summer rain", "a kay"]), false);
  await assert.rejects(v.resetPassword("new password 123"));
  assert.equal(await v.checkAnswers([" BLUE tom.", "summer   rain", "A Key"]), true);
  await v.resetPassword("new password 123");
  assert.deepEqual(v.open("journal/x", sealed), { t: "secret" });
  v.lock();
  assert.equal(await v.unlock("correct horse battery"), false);
  assert.equal(await v.unlock("new password 123"), true);
  assert.equal(await v.changePassword("wrong", "another password"), false);
  assert.equal(await v.changeQuestions("new password 123", ["a", "b", "c"], ["one", "two", "three"]), true);
  assert.deepEqual(v.questions, ["a", "b", "c"]);
  v.lock();
  assert.equal(await v.checkAnswers(A), false);
  assert.equal(await v.checkAnswers(["one", "two", "three"]), true);
  const raw = readFileSync(join(d, "vault.json"), "utf8");
  assert.doesNotMatch(raw, /new password|three/);
});

test("version 1 files are encrypted, nothing readable is left, and everything comes back", async () => {
  const d = fresh();
  mkdirSync(join(d, "chats")); mkdirSync(join(d, "docs"));
  const chat = { id: OLD, title: "Old secretchat", updated: 5, messages: [{ id: "m", role: "user", content: "secrethello", at: 1 }], docs: [{ id: OLD, name: "cv.pdf", pages: 1, chars: 3 }] };
  writeFileSync(join(d, "chats", OLD + ".json"), JSON.stringify(chat));
  writeFileSync(join(d, "docs", OLD + ".json"), JSON.stringify({ id: OLD, pages: ["secretdoc"] }));
  writeFileSync(join(d, "settings.json"), JSON.stringify({ setupDone: true, model: "qwen3.5:2b", uses: ["everyday"] }));
  const v = new Vault(d), s = new Store(d, v);
  assert.equal(s.settings.model, "qwen3.5:2b"); assert.equal(s.settings.lockMinutes, 10);
  await v.create("correct horse battery", Q, A); s.load();
  assert.deepEqual(s.get(OLD), chat); assert.deepEqual(s.docTexts(s.get(OLD)!)[0].pages, ["secretdoc"]);
  s.saveNote("2026-12-24", "secretnote დღიური"); s.saveNote("2026-12-23", "temp"); s.saveNote("2026-12-23", "  ");
  assert.throws(() => (s.saveNote("../../x", "no"), assert.fail("ignored")), /ignored/);
  assert.doesNotMatch(everything(d), /secret|temp/);
  s.clear(); v.lock();
  assert.throws(() => s.write("journal/2026-12-25", { a: 1 }));
  const v2 = new Vault(d), s2 = new Store(d, v2); await v2.unlock("correct horse battery"); s2.load();
  assert.deepEqual(s2.journal(), [{ date: "2026-12-24", text: "secretnote დღიური" }]); assert.equal(s2.list().length, 1); assert.equal(s2.damaged, 0);
});

test("backup, restore on a new Mac, export", async () => {
  const d = fresh(), out = fresh(), d2 = fresh();
  const v = new Vault(d), s = new Store(d, v);
  await v.create("correct horse battery", Q, A); s.load(); s.saveNote("2026-12-24", "keepme");
  for (const day of ["01", "02", "03", "04", "05", "06", "07", "08"]) { mkdirSync(join(out, `Kera backup 2026-11-${day}`)); writeFileSync(join(out, `Kera backup 2026-11-${day}`, "vault.json"), "{}"); }
  mkdirSync(join(out, "Holiday photos"));
  backup(d, out); backup(d, out);
  assert.equal(readdirSync(out).filter((f) => f.startsWith("Kera backup")).length, 7); assert.ok(existsSync(join(out, "Holiday photos")));
  // Backups made under the old name still count, and are sorted by day, not by name.
  { const o = fresh(); mkdirSync(o, { recursive: true }); for (const n of ["Kera backup 2026-11-01", "Kira backup 2026-11-09"]) { mkdirSync(join(o, n)); writeFileSync(join(o, n, "vault.json"), n); } const to = fresh(); mkdirSync(to, { recursive: true }); restore(o, to); assert.equal(readFileSync(join(to, "vault.json"), "utf8"), "Kira backup 2026-11-09"); }
  assert.doesNotMatch(everything(out), /keepme/);
  const s2dir = d2, v2 = new Vault(s2dir), s2 = new Store(s2dir, v2);
  restore(out, d2); assert.equal(v2.state, "locked"); await v2.unlock("correct horse battery"); s2.load();
  assert.equal(s2.journal()[0].text, "keepme");
  assert.throws(() => restore(out, d2), /already/); assert.throws(() => restore(fresh(), fresh()), /no Kera backup/); assert.throws(() => backup(d, "/nope/x"), /can't find/);
  assert.equal(readFileSync(join(exportNotes(s.journal(), out), "2026-12-24.txt"), "utf8"), "keepme");
});

test("reminders ring while locked, without their words", async () => {
  const d = fresh(), v = new Vault(d), s = new Store(d, v); let rings = 0;
  await v.create("correct horse battery", Q, A); s.load();
  const r = new Reminders(s, (ring) => { if (ring) rings++; }); r.unlock();
  assert.match(r.add({ text: "x", at: Date.now() - 1000, repeat: "none", onOpen: false })!, /passed/);
  assert.equal(r.add({ text: "secretbank", at: Date.now() + 30, repeat: "daily", onOpen: false }), null);
  assert.equal(r.add({ text: "secretprint", at: null, repeat: "none", onOpen: true }), null);
  r.lock(); v.lock(); assert.doesNotMatch(everything(d), /secret/);
  await new Promise((x) => setTimeout(x, 50));
  r.tick(); r.tick(); assert.equal(rings, 1); assert.deepEqual(r.alerts().map((a) => a.text), [null]);
  const after = new Reminders(s, (ring) => { if (ring) rings++; }); // as if the Mac restarted
  after.tick(true); assert.equal(rings, 2); assert.equal(after.alerts().length, 2);
  await v.unlock("correct horse battery"); after.unlock();
  assert.deepEqual(after.alerts().map((a) => a.text).sort(), ["secretbank", "secretprint"]);
  const bank = after.list().find((x) => x.text === "secretbank")!;
  after.snooze(bank.id); assert.ok(after.list().find((x) => x.id === bank.id)!.at! > Date.now() + 590000);
  after.finish(bank.id, true); const n = after.list().find((x) => x.id === bank.id)!;
  assert.equal(n.done, false); assert.ok(Math.abs(n.at! - bank.at! - 86400000) < 3700000, "daily comes back tomorrow, not 10 minutes later");
  after.remove(bank.id); assert.equal(after.list().length, 1);
});
