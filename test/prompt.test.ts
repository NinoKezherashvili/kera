import test from "node:test";
import assert from "node:assert/strict";
import { buildPrompt, chunk, estimateTokens, pickSources, TooLong } from "../src/main/prompt";
import { recommend } from "../src/shared/models";
import type { Message } from "../src/shared/types";

const msg = (role: "user" | "assistant", content: string): Message => ({ id: content.slice(0, 8), role, content, at: 0 });
const filler = (n: number) => Array.from({ length: 40 }, (_, i) => `Section ${n}.${i} covers ordinary office supplies and deliveries of paper.`).join(" ");
const long = Array.from({ length: 60 }, (_, i) => filler(i));
long[37] += " Either party may terminate this agreement with ninety days of written notice.";

test("short documents are given in full", () => {
  const s = pickSources([{ name: "a.pdf", pages: ["Hello", "World"] }], "hi", "", 5000);
  assert.equal(s.mode, "full");
  assert.match(s.excerpts[0].text, /Hello[\s\S]*World/);
});
test("long documents: the matching page is found, within budget", () => {
  const s = pickSources([{ name: "a.pdf", pages: long }], "How many days to terminate the agreement?", "", 3000);
  assert.equal(s.mode, "relevant");
  assert.ok(s.excerpts.some((e) => e.page === 38 && /ninety days/.test(e.text)));
  assert.ok(s.excerpts.reduce((n, e) => n + estimateTokens(e.text) + 20, 0) <= 3000);
});
test("Georgian: different word endings still match", () => {
  const ka = Array.from({ length: 80 }, (_, i) => `თავი ${i}. საოფისე ნივთების მიწოდება ხდება ყოველთვიურად. `.repeat(12));
  ka[50] += "ხელშეკრულების შეწყვეტისთვის საჭიროა ოთხმოცდაათი დღით ადრე გაფრთხილება.";
  const s = pickSources([{ name: "ხ.docx", pages: ka }], "როგორ ხდება ხელშეკრულებას შეწყვეტა?", "", 3000);
  assert.ok(s.excerpts.some((e) => e.page === 51 && /ოთხმოცდაათი/.test(e.text)));
});
test("summaries of long documents use parts spread from start to end", () => {
  const s = pickSources([{ name: "a.pdf", pages: long }], "Summarize this", "", 3000);
  assert.equal(s.mode, "spread");
  assert.equal(s.excerpts[0].page, 1);
  assert.ok(s.excerpts.at(-1)!.page! >= 55);
});
test("a question with no matching words still gets text", () => {
  assert.equal(pickSources([{ name: "a.pdf", pages: long }], "zzzz qqqq", "", 3000).mode, "spread");
});
test("text without any punctuation is still split", () => {
  assert.ok(chunk("a", ["word ".repeat(5000)]).every((c) => estimateTokens(c.text) < 500));
});
test("prompts always fit the model, and old messages are dropped first", () => {
  const h: Message[] = [];
  for (let i = 0; i < 200; i++) h.push(msg("user", `q${i} ` + "text ".repeat(80)), msg("assistant", `a${i} ` + "text ".repeat(200)));
  h.push(msg("user", "What about termination?"));
  const docs = [{ id: "1", name: "a.pdf", pages: 60, chars: 1 }];
  for (const ctx of [8192, 16384]) {
    const p = buildPrompt(h, docs, [{ id: "1", pages: long }], ctx, new Date(2026, 11, 24, 14));
    assert.ok(p.messages.reduce((n, m) => n + estimateTokens(m.content) + 8, 0) + p.reserve <= ctx);
    assert.match(p.messages.at(-1)!.content, /Document: a.pdf[\s\S]*My request: What about termination\?$/);
    assert.match(p.messages.at(-2)!.content, /^a199/);
    assert.equal(p.messages[1].role, "user");
  }
});
test("a huge message is refused with a clear explanation", () => {
  assert.throws(() => buildPrompt([msg("user", "word ".repeat(40000))], [], [], 8192, new Date()), TooLong);
});
test("model recommendation follows memory, use and disk space", () => {
  const r = (m: number, d: number, u: any) => recommend(m, d, u).model.name;
  assert.equal(r(4, 100, ["everyday"]), "qwen3.5:2b");
  assert.equal(r(8, 100, ["documents"]), "qwen3.5:4b");
  assert.equal(r(16, 100, ["everyday"]), "qwen3.5:4b");
  assert.equal(r(16, 100, ["everyday", "documents"]), "qwen3.5:9b");
  assert.equal(r(16, 10, ["documents"]), "qwen3.5:4b");
  assert.equal(recommend(16, 3, ["documents"]).fits, false);
});

const now = new Date(2026, 11, 24, 14);
const notes = [
  { date: "2026-11-03", text: "Rainy. Took photos of the bridge." }, { date: "2026-12-16", text: "Dentist, then soup." }, { date: "2026-12-20", text: "Walked the old town and took photos at four." }, { date: "2026-12-23", text: "Quiet day, read a book." },
];
test("denials from earlier replies are dropped once a file is attached", () => {
  const h = [msg("user", "read my cv"), msg("assistant", "I'm sorry, my interface cannot automatically open or read that specific file."), msg("user", "Which jobs are listed?")];
  const p = buildPrompt(h, [{ id: "1", name: "cv.pdf", pages: 1, chars: 9 }], [{ id: "1", pages: ["Product Owner at Acme"] }], 8192, now);
  assert.equal(p.messages.length, 2);
    assert.match(p.messages[1].content, /Product Owner at Acme/);
  assert.match(buildPrompt([msg("user", "read my cv")], [], [], 8192, now).messages[0].content, /no file in this chat/);
});
test("journal is used only when allowed", () => {
  const off = buildPrompt([msg("user", "When did I last take photos?")], [], [], 8192, now);
  assert.equal(off.journal, undefined);
  assert.doesNotMatch(JSON.stringify(off.messages), /old town/);
  const on = buildPrompt([msg("user", "When did I last take photos?")], [], [], 8192, now, notes);
  assert.match(on.messages.at(-1)!.content, /Sunday, 20 December 2026|Sunday 20 December 2026/);
});
test("questions about a time only read those days", () => {
  const dates = (q: string) => buildPrompt([msg("user", q)], [], [], 8192, now, notes).journal!;
  assert.deepEqual(dates("What did I do yesterday?").dates, ["2026-12-23"]);
  assert.deepEqual(dates("What did I do last week?").dates, ["2026-12-16", "2026-12-20"]);
  assert.deepEqual(dates("Anything in November?").dates, ["2026-11-03"]);
  assert.deepEqual(dates("რა გავაკეთე გუშინ?").dates, ["2026-12-23"]);
  assert.deepEqual(dates("What happened on 1 December?"), { mode: "none", dates: [], range: "1 december" });
});
test("a long journal stays within budget and finds the latest match", () => {
  const many = Array.from({ length: 900 }, (_, i) => { const d = new Date(2024, 5, 1 + i); return { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, text: (i % 90 === 0 ? "Took photos by the river. " : "") + "An ordinary day with work and coffee and some reading before bed. ".repeat(8) }; });
  const p = buildPrompt([msg("user", "When did I last take photos?")], [], [], 8192, now, many);
  assert.ok(p.journal!.dates.includes(many[810].date));
  assert.ok(p.messages.reduce((n, m) => n + estimateTokens(m.content) + 8, 0) + p.reserve <= 8192);
});
