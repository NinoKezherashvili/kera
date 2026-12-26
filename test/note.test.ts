import test from "node:test";
import assert from "node:assert/strict";
import { parseNote } from "../src/shared/journalNote";

const now = new Date(2026, 11, 24, 22, 27); // Thursday
const none = { mine: "", reply: "" };
const cases: [string, string, string][] = [
  ["Add to my journal: had dinner with Salome", "2026-12-24", "Had dinner with Salome"],
  ["please add to my journal that I finished the book", "2026-12-24", "I finished the book"],
  ["Can you add dinner with Anna to my journal for yesterday?", "2026-12-23", "Dinner with Anna"],
  ["Write in my diary: Quiet day.\nTook photos.", "2026-12-24", "Quiet day.\nTook photos."],
  ["Add an event for Thursday, 24 December 2026: Christmas Eve dinner", "2026-12-24", "Christmas Eve dinner"],
  ["add an entry for 20 December: walked the old town", "2026-12-20", "Walked the old town"],
  ["Add a note to my journal on Monday: started the gym", "2026-12-21", "Started the gym"],
  ["add event to my calendar for tomorrow: brunch", "2026-12-25", "Brunch"],
  ["Journal: yesterday was hard, today was better", "2026-12-24", "Yesterday was hard, today was better"],
  ["Add to my journal today I walked for hours", "2026-12-24", "Today I walked for hours"],
  ["Add to my journal", "2026-12-24", ""],
  ["ჩაწერე დღიურში: დღეს თოვდა", "2026-12-24", "დღეს თოვდა"],
  ["Log my run in my journal on 1 December 2025", "2025-12-01", "My run"],
];
for (const [said, date, text] of cases) test(JSON.stringify(said), () => assert.deepEqual(parseNote(said, now, none), { date, text }));
test("“this” means the last thing said", () => {
  assert.deepEqual(parseNote("Add this to my journal", now, { mine: "Long story", reply: "Nice!" }), { date: "2026-12-24", text: "Long story", alt: "Nice!" });
  assert.deepEqual(parseNote("save your reply to my journal", now, { mine: "Long story", reply: "Nice!" }), { date: "2026-12-24", text: "Nice!" });
});
test("other requests go to the model", () => {
  for (const s of ["What did I write in my journal last week?", "Write a poem based on the notes in my journal", "Write a short summary of the week in my journal", "Write a note to Anna saying sorry", "How do I add to my journal?", "Make an entry-level CV", "Summarize my journal", "Add a comma to this sentence", "Write an event invitation"]) assert.equal(parseNote(s, now, none), null, s);
});
