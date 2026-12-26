import test from "node:test";
import assert from "node:assert/strict";
import { aboutLines, relevantAbout, cleanAbout, countries, EMPTY_ABOUT, parseMemory } from "../src/shared/about";
import { buildPrompt, estimateTokens, falseClaim } from "../src/main/prompt";

test("remember that…", () => {
  assert.equal(parseMemory("Remember that I'm vegetarian"), "I'm vegetarian");
  assert.equal(parseMemory("please remember my sister's name is Ana."), "My sister's name is Ana.");
  assert.equal(parseMemory("Remember: no meetings before 11"), "No meetings before 11");
  assert.equal(parseMemory("Can you remember that I live in Vake?"), "I live in Vake");
  assert.equal(parseMemory("დაიმახსოვრე, რომ ჩაი მიყვარს"), "ჩაი მიყვარს");
  for (const s of ["Do you remember my name?", "Remember to buy milk", "Remember when we met?", "What should I remember for the exam?", "I remember that day"]) assert.equal(parseMemory(s), null, s);
});
test("only known fields are kept, at sensible lengths", () => {
  const a = cleanAbout({ age: "25–34", hobbies: ["Reading", "Reading", 5], extra: "x".repeat(5000), evil: 1 });
  assert.deepEqual(a.hobbies, ["Reading"]); assert.equal(a.extra.length, 800); assert.ok(!("evil" in a));
  assert.ok(countries().includes("Georgia")); assert.equal(new Set(countries()).size, countries().length);
});
test("the model gets it when allowed, never more than its share", () => {
  const about = { ...EMPTY_ABOUT, age: "25–34", profession: "Photography", memories: Array.from({ length: 200 }, (_, i) => ({ id: String(i), text: `Fact number ${i} ` + "detail ".repeat(20), at: i })) };
  const msg = [{ id: "1", role: "user" as const, content: "What do you know about me?", at: 0 }];
  const p = buildPrompt(msg, [], [], 8192, new Date(), null, aboutLines(about, "Nino"));
  const s = p.messages[0].content;
  assert.match(s, /Name: Nino/); assert.match(s, /Field: Photography/); assert.match(s, /Fact number 199/); assert.doesNotMatch(s, /Fact number 10 /);
  assert.ok(estimateTokens(s) < 2200);
  assert.doesNotMatch(buildPrompt(msg, [], [], 8192, new Date()).messages[0].content, /Name:/);
});

test("personal details are handed over only when the message calls for them", () => {
  const lines = ["Name: Nino", "Age: 25–34", "Field: Photography", "Hobbies: Astronomy, Reading", "In their own words: I live near the river and had a hard autumn", "Asked you to remember: I'm vegetarian"];
  assert.deepEqual(relevantAbout(lines, "gotta watch this video later"), []);
  assert.deepEqual(relevantAbout(lines, "summarize my contract"), []);
  assert.deepEqual(relevantAbout(lines, "Dinner ideas?"), ["Age: 25–34", "Field: Photography", "Hobbies: Astronomy, Reading", "Asked you to remember: I'm vegetarian"]);
  assert.deepEqual(relevantAbout(lines, "Write an email to the landlord"), ["Name: Nino", "Field: Photography"]);
  assert.deepEqual(relevantAbout(lines, "What's new in astronomy?"), ["Hobbies: Astronomy, Reading"]);
  assert.deepEqual(relevantAbout(lines, "What do you know about me?"), lines);
});
test("replies that claim to have saved something are caught", () => {
  assert.equal(falseClaim("Got it! I've set a reminder for **tomorrow at 10 AM** to help you watch that video."), "reminder");
  assert.equal(falseClaim("Your reminder has been set."), "reminder"); assert.equal(falseClaim("I have added this to your journal."), "journal");
  for (const s of ["To set a reminder, type “Remind me tomorrow”.", "You can add it to your journal.", "I can't actually set reminders."]) assert.equal(falseClaim(s), null, s);
});
