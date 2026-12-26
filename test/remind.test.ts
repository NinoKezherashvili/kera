import test from "node:test";
import assert from "node:assert/strict";
import { linkIn, nextTime, parseReminder } from "../src/shared/remind";

const now = new Date(2026, 11, 24, 14, 0); // Thursday
const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
const cases: [string, string, number | null, string?, boolean?][] = [
  ["Remind me tomorrow at 10 to call the bank", "Call the bank", at(2026, 12, 25, 10)],
  ["remind me to call the bank tomorrow at 10:30.", "Call the bank", at(2026, 12, 25, 10, 30)],
  ["Please remind me to buy milk at 5", "Buy milk", at(2026, 12, 24, 17)],
  ["Remind me at 9 to stretch", "Stretch", at(2026, 12, 24, 21)],
  ["Remind me at 9am to stretch", "Stretch", at(2026, 12, 25, 9)],
  ["Remind me tonight to water the plants", "Water the plants", at(2026, 12, 24, 20)],
  ["remind me in 20 minutes to check the oven", "Check the oven", now.getTime() + 20 * 60000],
  ["Remind me in an hour about the laundry", "The laundry", now.getTime() + 3600000],
  ["Remind me in 3 days to pay rent", "Pay rent", at(2026, 12, 27, 10)],
  ["Remind me on Monday at 11:15 to send the CV", "Send the CV", at(2026, 12, 28, 11, 15)],
  ["Remind me on 3 January to renew the pass", "Renew the pass", at(2027, 1, 3, 10)],
  ["Remind me every day at 21:30 to write in my journal", "Write in my journal", at(2026, 12, 24, 21, 30), "daily"],
  ["Remind me every Sunday at 11 to water the plants", "Water the plants", at(2026, 12, 27, 11), "weekly"],
  ["Remind me when I open my laptop to print the photos", "Print the photos", null, "none", true],
  ["Remind me to call Mum", "Call Mum", at(2026, 12, 25, 10)],
  ["Remind me tomorrow morning to buy bread", "Buy bread", at(2026, 12, 25, 9)],
  ["შემახსენე ხვალ 10 საათზე ბანკში დარეკვა", "ბანკში დარეკვა", at(2026, 12, 25, 10)],
  ["Remind me to read 2 chapters tomorrow at 8pm", "Read 2 chapters", at(2026, 12, 25, 20)],
];
for (const [said, text, when, repeat = "none", onOpen = false] of cases)
  test(said, () => assert.deepEqual(parseReminder(said, now), { text, at: when, repeat, onOpen }));
test("ordinary messages are left alone", () => {
  for (const s of ["What reminds me of summer?", "Write a reminder email to Anna", "Can you explain reminders?", "This song reminds me tomorrow is Friday"]) assert.equal(parseReminder(s, now), null);
});
test("repeats always land in the future at the same clock time", () => {
  const n = nextTime(at(2026, 12, 1, 21, 30), "daily", now.getTime());
  assert.equal(n, at(2026, 12, 24, 21, 30));
  assert.equal(nextTime(at(2026, 12, 6, 11), "weekly", now.getTime()), at(2026, 12, 27, 11));
});

const u = "https://www.youtube.com/watch?v=lnLjmvYWD0M&t=10:30";
test("the request can come last, or in other words", () => {
  const p = (m: string, before = "") => { const d = parseReminder(m, now, before); return d && [d.text, d.at]; };
  assert.deepEqual(p(`gotta watch this:\n${u}\n\nsave this in my reminders.`), [`Gotta watch this: ${u}`, at(2026, 12, 25, 10)]);
  assert.deepEqual(p(`Watch ${u} and remind me tonight`), [`Watch ${u}`, at(2026, 12, 24, 20)]);
  assert.deepEqual(p("Dentist on Monday at 11, add it to my reminders"), ["Dentist", at(2026, 12, 28, 11)]);
  assert.deepEqual(p("add to my reminders: buy milk tomorrow at 6pm"), ["Buy milk", at(2026, 12, 25, 18)]);
  assert.deepEqual(p("Can you add a reminder for Friday at 9 to call Ana?"), ["Call Ana", at(2026, 12, 25, 9)]);
  assert.deepEqual(p("remind me about this tomorrow", "Send the form to Tamar"), ["Send the form to Tamar", at(2026, 12, 25, 10)]);
  assert.deepEqual(p("set a reminder"), ["", at(2026, 12, 25, 10)]);
  assert.deepEqual(p(`Remind me tomorrow at 10 to watch ${u}`), [`Watch ${u}`, at(2026, 12, 25, 10)]);
  assert.deepEqual(p("ამ ფილმს უნდა ვუყურო. დაამატე შეხსენებებში"), ["ამ ფილმს უნდა ვუყურო", at(2026, 12, 25, 10)]);
  for (const s of ["but i dont see that reminder to be set", "How do I set a reminder?", "Write a reminder email to Anna", "make a reminder email for the team", "What are my reminders?"]) assert.equal(p(s), null, s);
});
test("links in reminders", () => { assert.equal(linkIn("Watch https://a.b/c?d=1."), "https://a.b/c?d=1"); assert.equal(linkIn("javascript:alert(1)"), null); });

test("tonight at 8 is always the evening", () => {
  const late = new Date(2026, 11, 26, 20, 5), early = new Date(2026, 11, 26, 9, 0), when = (n: Date, m = "Remind me to call mom tonight at 8") => parseReminder(m, n)!.at;
  assert.equal(when(early), new Date(2026, 11, 26, 20, 0).getTime()); assert.equal(when(late), new Date(2026, 11, 27, 20, 0).getTime());
  assert.equal(when(early, "Remind me tonight at 10:30 to sleep"), new Date(2026, 11, 26, 22, 30).getTime()); assert.equal(when(early, "Remind me tonight at 21:00 to sleep"), new Date(2026, 11, 26, 21, 0).getTime());
});
