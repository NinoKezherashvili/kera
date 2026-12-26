import test from "node:test";
import assert from "node:assert/strict";
import { parseTranslate } from "../src/shared/translate";
import { buildPrompt, isRefusal } from "../src/main/prompt";

const d = (id: string, name: string) => ({ id, name, pages: 1, chars: 10 });
const docs = [d("1", "Nino_Resume.pdf"), d("2", "Nino_CV.pdf")];
test("whole-document translation requests", () => {
  assert.deepEqual(parseTranslate("translate this document", docs), { docs: ["2"], to: null });
  assert.deepEqual(parseTranslate("Translate both into Georgian please", docs), { docs: ["1", "2"], to: "Georgian" });
  assert.deepEqual(parseTranslate("translate nino_resume to french", docs), { docs: ["1"], to: "French" });
  assert.deepEqual(parseTranslate("Can you translate it from English to German?", docs), { docs: ["2"], to: "German" });
  assert.deepEqual(parseTranslate("თარგმნე ეს დოკუმენტი ქართულად", docs), { docs: ["2"], to: "Georgian" });
  for (const s of ["translate the first paragraph into French", "Translate: good morning", "What does the translation say?", "summarize this", "translate your answer to Georgian"]) assert.equal(parseTranslate(s, docs), null, s);
  assert.equal(parseTranslate("translate this document", []), null);
});
const u = (content: string) => ({ id: "1", role: "user" as const, content, at: 0 });
test("the replies from the screenshots count as refusals; real answers don't", () => {
  for (const s of ["I cannot perform text translations directly, nor can I process or summarize a PDF file attached to the user's message.", "Hello L. I cannot translate the attached files as my core function is limited to reading your chat history", "I'm sorry, but I can't access documents.", "As an AI, I am unable to open PDF files."]) assert.equal(isRefusal(s), true, s);
  for (const s of ["The CV lists four jobs, the latest at Cosmio.", "The contract can't be ended early. The document says ninety days are needed.", "You can add this file to your application."]) assert.equal(isRefusal(s), false, s);
});
test("instructions stay short, and features are only explained when asked about", () => {
  const sys = (t: string, dd = docs) => buildPrompt([u(t)], dd, dd.map((x) => ({ id: x.id, pages: ["Jobs: Cosmio"] })), 8192, new Date()).messages[0].content;
  assert.doesNotMatch(sys("summarize my cv"), /journal|remind|internet|cannot|can't|never/i);
  assert.ok(sys("summarize my cv").length < 600);
  assert.match(sys("put this in my journal", []), /Add to my journal/); assert.match(sys("can you alert me later?", []), /Remind me/); assert.match(sys("read my pdf", []), /\+ button/); assert.match(sys("what's the weather", []), /no internet/);
  assert.match(buildPrompt([u("summarize my cv")], docs, [{ id: "1", pages: ["Jobs: Cosmio"] }], 8192, new Date()).messages.at(-1)!.content, /Jobs: Cosmio[\s\S]*summarize my cv$/);
});
