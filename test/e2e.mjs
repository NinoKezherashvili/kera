// Drives the real app end to end against the stand-in engine:  npm run build && node test/e2e.mjs
import { _electron } from "playwright-core";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeOllama } from "./fake-ollama.mjs";

const fx = process.argv[2], shots = process.argv[3];
mkdirSync(shots, { recursive: true });
const data = mkdtempSync(join(tmpdir(), "kira-"));
const eng = await fakeOllama();
const launch = async () => {
  const app = await _electron.launch({ args: [...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), "."], env: { ...process.env, KERA_TEST_DATA: data, KERA_TEST_TICK: "200", KERA_TEST_LOAD: join(data, "load.json"), KERA_TEST_ENGINE_PORT: String(eng.port) } });
  for (let i = 0; i < 50 && app.windows().length < 2; i++) await new Promise((r) => setTimeout(r, 200));
  const find = (s) => app.windows().find((w) => w.url().includes(s));
  const page = find("index.html"), bub = find("bubble.html");
  const errors = []; page.on("console", (m) => m.type() === "error" && errors.push(m.text())); page.on("pageerror", (e) => errors.push(String(e)));
  return { app, page, bub, errors };
};
const step = (s) => console.log("ok -", s);
const PW = "correct horse battery";
const everything = (d) => readdirSync(d, { withFileTypes: true }).map((e) => (e.isDirectory() ? everything(join(d, e.name)) : e.name + readFileSync(join(d, e.name), "latin1"))).join("\n");
const pwBox = (page, n = "Password") => page.getByLabel(n, { exact: true });
const tab = (page, n) => page.locator(".settings nav button", { hasText: n }).click();
const click = (page, n) => page.getByRole("button", { name: n, exact: true }).click();
/** Greeting, name, password with the eye, and three questions: two from the list, one written by hand. */
const account = async (page, shot = async () => {}) => {
  await page.getByRole("heading", { name: /This is Kera/ }).waitFor(); await page.waitForTimeout(300); await shot("s1"); await click(page, "Let's begin");
  await page.getByLabel("Your name").fill("Nino"); await pwBox(page).fill("short"); await click(page, "Continue"); await page.getByText("Use at least 10 characters.").waitFor();
  await pwBox(page).fill(PW); assert.equal(await pwBox(page).getAttribute("type"), "password");
  await page.getByRole("button", { name: "Show password" }).first().click(); assert.equal(await pwBox(page).getAttribute("type"), "text"); assert.equal(await pwBox(page).inputValue(), PW);
  await pwBox(page, "Type it again").fill(PW); await shot("s2"); await click(page, "Continue");
  await page.getByLabel("First question").selectOption("What was the name of your first pet?"); await page.getByLabel("Answer 1").fill("Blue Tom");
  assert.ok(await page.getByLabel("Second question").locator("option", { hasText: "first pet" }).isDisabled());
  await page.getByLabel("Second question").selectOption("Which street did you grow up on?"); await page.getByLabel("Answer 2").fill("Summer Rain");
  await page.getByLabel("Third question", { exact: true }).selectOption("own"); await page.getByLabel("Third question, your own").fill("Box?"); await page.getByLabel("Answer 3").fill("A key");
  await page.locator(".check input").check(); await shot("s3"); assert.ok(await page.getByRole("button", { name: "Lock it" }).evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight)); await click(page, "Lock it");
  await page.getByText("Nice to meet you, Nino").waitFor(); assert.equal(await page.getByRole("button", { name: "Back" }).count(), 0); await page.waitForTimeout(200);
  const fits = async (n) => assert.ok(await page.getByRole("button", { name: n, exact: true }).evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight), n + " is cut off");
  await page.getByLabel("Age", { exact: true }).selectOption("25–34"); await page.getByLabel("Where you live").selectOption("Georgia"); await page.getByLabel("Occupation").selectOption("Self-employed"); await page.getByLabel("Profession").selectOption("Photography");
  await click(page, "Clear my head"); await shot("p1"); await fits("Continue"); await click(page, "Continue");
  await page.getByText("What do you enjoy?").waitFor(); await click(page, "Table tennis"); await click(page, "Reading"); await click(page, "Reading"); await page.getByLabel("Anything else").fill("I live near the river. topsecretfact"); await shot("p2"); await fits("Continue"); await click(page, "Continue");
  await page.getByText("Choose your colors").waitFor(); await page.waitForTimeout(200); await shot("s4"); assert.ok(await page.getByRole("button", { name: "Continue" }).evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight));
};
const unlock = async (page, pw = PW) => { await page.getByRole("button", { name: "Unlock" }).waitFor(); await pwBox(page).fill(pw); await page.getByRole("button", { name: "Unlock" }).click(); };
const nav = (page, n) => page.locator(".sections button", { hasText: n }).click();

// Updating from version 1: old readable files are already on the Mac
{
  const d = join(data, "data"); mkdirSync(join(d, "chats"), { recursive: true }); mkdirSync(join(d, "docs"));
  const id = "0b9c7a52-1111-4222-8333-444455556666";
  writeFileSync(join(d, "settings.json"), JSON.stringify({ setupDone: true, uses: ["everyday"], model: "qwen3.5:2b", bubble: true, bubbleOnTop: true, bubblePos: null }));
  writeFileSync(join(d, "chats", id + ".json"), JSON.stringify({ id, title: "My old chat", updated: 5, messages: [{ id: "a", role: "user", content: "oldquestion", at: 1 }, { id: "b", role: "assistant", content: "oldanswer", at: 2, model: "qwen3.5:2b" }], docs: [] }));
  let { app, page, errors } = await launch();
  await account(page); await click(page, "Continue"); await page.getByText("Welcome home, Nino").waitFor(); await click(page, "Open my journal");
  await nav(page, "Chats"); await page.getByRole("button", { name: "My old chat", exact: true }).click(); await page.getByText("oldanswer").waitFor();
  assert.ok(!/oldanswer|oldquestion|My old/.test(everything(d))); assert.deepEqual(errors, []);
  await app.close(); step("update from version 1 keeps chats and encrypts them");
  for (const x of readdirSync(join(d, "chats"))) assert.ok(x.endsWith(".kera"));
}
const { rmSync } = await import("node:fs"); rmSync(join(data, "data"), { recursive: true });
let { app, page, bub, errors } = await launch();
const shot = (n) => page.screenshot({ path: join(shots, n + ".png") });

// Setup
await account(page, shot);
await page.getByRole("button", { name: "Rose" }).click(); await page.waitForTimeout(300); await shot("s5"); await page.getByRole("button", { name: "Hearth" }).click(); await click(page, "Continue");
await page.getByText("What will you use chats for?").waitFor(); await shot("s6");
assert.equal(await page.getByRole("button", { name: "Back" }).count(), 1);
eng.state.mode = "pullfail"; await click(page, "Download and continue"); await page.getByText("The download was interrupted").waitFor(); await click(page, "Open my journal"); step("failed download explained, setup still finishes");
eng.state.mode = "ok"; eng.state.pullMs = 60000;
await nav(page, "Chats"); await page.getByText("The download was interrupted").waitFor(); await click(page, "Choose one in Settings");
await page.getByRole("button", { name: /^Download, 4.0/ }).click(); await page.getByRole("dialog").getByText(/of 4.0 GB/).waitFor(); await click(page, "Done"); await page.getByText("The model is still downloading").waitFor(); await shot("s7");
await page.getByRole("button", { name: "Cancel" }).click(); await page.getByText("No model is selected").waitFor(); step("download shown in chats; cancel");
eng.state.pullMs = 300; await click(page, "Choose one in Settings"); await page.getByRole("button", { name: /^Download, 4.0/ }).click(); await page.getByRole("dialog").getByRole("button", { name: "Delete" }).waitFor();
await tab(page, "Appearance"); await click(page, "See the introduction again"); await click(page, "Let's begin"); await page.waitForTimeout(200); assert.equal(await page.getByLabel("Profession").inputValue(), "Photography"); await click(page, "Continue"); await click(page, "Continue"); await click(page, "Continue"); await page.getByText("Welcome home, Nino").waitFor(); await page.waitForTimeout(300); await shot("s8"); await click(page, "Open my journal");
await page.getByRole("button", { name: "Ask", exact: true }).waitFor(); step("setup, name and replay");

// Journal
const today = page.locator("textarea.write");
await today.fill("Quiet morning. Coffee by the window, then a long walk with no phone.\n\nTook photos of the old town. secretword"); await page.getByText("Saved on this Mac, encrypted").waitFor();
await page.locator(".days button", { hasText: /^1$/ }).click(); await today.fill("First day of the month. Made soup."); await page.waitForTimeout(600);
await page.getByLabel("Previous month").click();
await page.getByLabel("Year", { exact: true }).selectOption("2009"); await page.locator(".days button", { hasText: /^9$/ }).click(); await page.getByRole("heading", { name: /2009/ }).waitFor(); await today.fill("An old page."); await page.waitForTimeout(600); assert.equal(await page.getByLabel("Year", { exact: true }).locator("option:checked").textContent(), "2009 •");
await today.fill(""); await page.waitForTimeout(600); await shot("s9"); await click(page, "Today"); await page.getByLabel("Previous month").click(); await page.getByText("No notes this month yet.").waitFor();
await page.getByRole("searchbox").fill("photos"); assert.equal(await page.locator(".found button").count(), 1); await page.locator(".found button").click();
assert.match(await today.inputValue(), /Coffee/); await page.getByRole("searchbox").fill("");
assert.ok(!/Coffee|secretword|soup/.test(everything(join(data, "data")))); step("journal: calendar, search, encrypted on disk");
await shot("b-journal");
eng.state.reply = "You took photos of the old town today.";
await page.getByRole("button", { name: "Ask", exact: true }).click();
assert.ok(await page.getByLabel("Let Kera read my journal").isChecked());
await page.getByLabel("Message", { exact: true }).fill("When did I last take photos?"); await page.keyboard.press("Enter");
await page.getByText("Notes Kera read:").waitFor(); await page.getByRole("button", { name: "Copy" }).waitFor();
assert.match(eng.state.chats.at(-1).messages.at(-1).content, /old town/); await shot("c-ask");
await page.locator(".chips button").first().click(); assert.match(await today.inputValue(), /Coffee|soup/); step("Ask reads the journal and links to the day");
await nav(page, "Chats"); await page.getByRole("button", { name: "New chat" }).click(); assert.ok(!(await page.getByLabel("Let Kera read my journal").isChecked()));
await shot("3-empty");

// Chat
const chatReq = () => eng.state.chats.at(-1); const box = page.getByLabel("Message", { exact: true }), send = page.getByRole("button", { name: "Send", exact: true });
eng.state.reply = "Here is a draft:\n\n**Subject:** Moving Thursday's call\n\nHi Anna,\n\nCould we move our call to Friday at 11:00? Something came up on my side.\n\n- It would still take 30 minutes\n- The agenda stays the same\n\nThank you!\n\n[click](https://evil.example/x) ![p](https://evil.example/p.png)";
await box.fill("Write a short email moving Thursday's call to Friday"); await box.press("Enter");
await page.getByText("The agenda stays the same").waitFor(); await page.getByRole("button", { name: "Copy" }).waitFor();
assert.equal(eng.state.chats.at(-1).think, false); assert.ok(!/old town|soup/.test(JSON.stringify(chatReq().messages)), "journal stays out of normal chats");
assert.equal(await page.locator(".md a, .md img").count(), 0); step("chat works; no live links or images");
await shot("4-chat");

// Stop
eng.state.reply = "word ".repeat(400); eng.state.slow = 20;
await box.fill("Tell me a long story"); await send.click();
await page.getByText("word word word").waitFor();
await page.getByRole("button", { name: "Stop" }).click();
await page.getByText("You stopped this reply.").waitFor(); await page.waitForTimeout(100);
assert.equal(eng.state.aborted, 1); eng.state.slow = 5; step("stop reaches the engine");

// Errors
eng.state.reply = "fine now"; eng.state.mode = "nomem";
await box.fill("again"); await send.click(); await page.getByText("There isn't enough free memory").waitFor();
eng.state.mode = "drop"; await page.getByRole("button", { name: "Try again" }).click(); await page.getByText("Lost the connection to Ollama").waitFor();
eng.state.mode = "ok"; await page.getByRole("button", { name: "Try again" }).click(); await page.getByText("fine now").waitFor(); await page.getByRole("button", { name: "Copy" }).last().waitFor();
assert.equal(await page.getByText("Lost the connection").count(), 0); step("errors explained, retry works");
await box.fill("word ".repeat(40000)); await send.click(); await page.getByText("too long for the model").waitFor();
assert.ok((await box.inputValue()).length > 100000, "text must not be lost"); await box.fill(""); step("over-long message kept and explained");

// Documents
await page.getByRole("button", { name: "New chat" }).click();
const input = page.locator("input[type=file]");
await input.setInputFiles(join(fx, "contract.pdf")); await page.getByText("40 pages").waitFor();
eng.state.reply = "Either party can end the agreement with **ninety days** of written notice (page 23).";
await box.fill("What is the notice period for termination?"); await send.click();
await page.getByText(/that best match/).waitFor(); await page.getByRole("button", { name: "Copy" }).waitFor();
assert.match(eng.state.chats.at(-1).messages.at(-1).content, /page 23\n[\s\S]*ninety days/);
await page.getByText(/that best match/).click(); await shot("5-document"); step("long PDF: right page reaches the model");
await input.setInputFiles(join(fx, "note.docx")); await page.getByLabel("Remove note.docx").waitFor();
await input.setInputFiles(join(fx, "ka.txt")); await page.getByLabel("Remove ka.txt").waitFor(); step("Word and Georgian text files");
await input.setInputFiles(join(fx, "scan.pdf")); await page.getByText("probably a scan").waitFor();
await input.setInputFiles(join(fx, "broken.pdf")); await page.getByText("couldn't be opened").waitFor(); step("scans and damaged files explained");
await page.getByRole("button", { name: "New chat" }).click();
await input.setInputFiles(join(fx, "note.docx")); await page.getByLabel("Remove note.docx").waitFor();
await box.fill("What color is the door?"); await send.click(); await page.getByText("Read all of note.docx").waitFor();
assert.match(eng.state.chats.at(-1).messages.at(-1).content, /door is painted blue/); await page.getByRole("button", { name: "Copy" }).waitFor(); step("short Word file read in full");

// Privacy
const leak = await page.evaluate(async () => { const r = {}; for (const u of ["https://example.com/", "http://127.0.0.1:11434/api/tags"]) { try { await fetch(u); r[u] = "REACHED"; } catch { r[u] = "blocked"; } } r.node = typeof globalThis.require; return r; });
assert.deepEqual(Object.values(leak), ["blocked", "blocked", "undefined"]); assert.match(page.url(), /^app:\/\/kera/); step("window can't reach the internet");
const n = eng.state.chats.length;
await page.evaluate(() => window.kera.saveSettings({ model: "big:cloud" }));
await box.fill("secret"); await send.click(); await page.getByText("isn't on your Mac any more").waitFor();
assert.equal(eng.state.chats.length, n); step("cloud models never receive messages");
await page.getByRole("button", { name: /^Settings/ }).click(); await shot("d-settings"); await tab(page, "Appearance"); await page.getByRole("heading", { name: "Floating button" }).waitFor(); await tab(page, "Reminders"); await shot("p5"); await tab(page, "Backup"); await shot("p6"); await tab(page, "Model");
assert.equal(await page.getByRole("dialog").getByText("big:cloud").count(), 0);
await page.getByRole("dialog").getByRole("radio").nth(1).isEnabled();
const have = eng.state.models.at(-1).name; await page.evaluate((m) => window.kera.saveSettings({ model: m }), have);
await page.waitForTimeout(200); await shot("6-settings"); await page.getByRole("button", { name: "Done" }).click(); step("settings");

// A model that refuses, and translation
{ await page.getByRole("button", { name: "New chat" }).first().click(); await input.setInputFiles(join(fx, "note.docx")); await page.getByLabel("Remove note.docx").waitFor();
  const no = "I cannot process or summarize a PDF file attached to the user's message. As Kera, I function as a private assistant."; const ready = () => page.getByRole("button", { name: "Copy" }).last().waitFor();
  eng.state.script = [no, "The door is blue."]; let n = eng.state.chats.length; await box.fill("What color is it?"); await send.click(); await page.getByText("The door is blue.").waitFor(); await ready();
  assert.equal(await page.getByText("I cannot process").count(), 0); assert.equal(eng.state.chats.length, n + 2); assert.equal(eng.state.chats.at(-1).messages.length, 1); assert.match(eng.state.chats.at(-1).messages[0].content, /painted blue[\s\S]*What color is it\?$/); step("a refusal is caught, never shown, and asked again");
  eng.state.script = ["La porte est\npeinte en bleu."]; n = eng.state.chats.length; await box.fill("translate this document"); await send.click(); await page.getByText("Which language should I translate note.docx into?").waitFor(); assert.equal(eng.state.chats.length, n);
  await page.getByLabel("Language").selectOption("Georgian"); await page.getByText("weak in Georgian").waitFor(); await shot("t1"); await page.getByLabel("Language").selectOption("French"); await click(page, "Translate"); await page.getByText("peinte en bleu").waitFor(); await ready();
  assert.equal(eng.state.chats.length, n + 1); const q = eng.state.chats.at(-1).messages; assert.equal(q.length, 1); assert.match(q[0].content, /^Translate the text below into French\.[\s\S]*painted blue\.$/); assert.equal(await page.locator(".reply").last().locator("br").count(), 1); await shot("t2");
  eng.state.script = ["Encore."]; await page.getByRole("button", { name: "Try again" }).click(); await page.getByText("Encore.").waitFor(); await ready(); assert.match(eng.state.chats.at(-1).messages[0].content, /^Translate/); step("translation asks the language, then translates only the text");
  await page.getByRole("button", { name: "New chat" }).first().click(); await input.setInputFiles(join(fx, "contract.pdf")); await page.getByLabel("Remove contract.pdf").waitFor(); n = eng.state.chats.length; eng.state.script = []; eng.state.wait = 60; eng.state.reply = "Teil."; await box.fill("translate it into German"); await send.click(); await page.getByText(/Translating part \d+ of \d+/).waitFor(); await ready();
  const parts = eng.state.chats.slice(n).map((c) => c.messages[0].content); assert.ok(parts.length > 40); assert.equal(parts.filter((x) => /ninety days/.test(x)).length, 1); assert.equal(eng.state.chats.at(-1).options.num_ctx, eng.state.chats[n].options.num_ctx); eng.state.wait = 300; step("a long document is translated completely, part by part"); }
// The exact messages from the screenshot
{ const url = "https://www.youtube.com/watch?v=lnLjmvYWD0M"; await page.getByRole("button", { name: "New chat" }).first().click(); let n = eng.state.chats.length;
  await box.fill(`gotta watch this:\n${url}\n\nsave this in my reminders.`); await send.click(); await page.getByText("Is this right?").waitFor(); await page.locator(".remcard b", { hasText: url }).waitFor(); assert.equal(eng.state.chats.length, n); await shot("r1");
  await click(page, "Save reminder"); await page.getByText("Saved. I'll remind you.").waitFor(); await nav(page, "Reminders"); await page.getByText(url).waitFor(); await shot("r2");
  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (u) => { globalThis.opened.push(u); }; }); await click(page, "Open link"); await page.waitForTimeout(200); assert.deepEqual(await app.evaluate(() => globalThis.opened), [url]); step("“save this in my reminders” works, and its link opens");
  await nav(page, "Chats"); await page.getByRole("button", { name: "New chat" }).first().click(); eng.state.script = ["Got it! I've set a reminder for tomorrow at 10 AM."];
  await box.fill("this film looks good, keep it for tomorrow evening"); await send.click(); await page.getByText("That's not right: nothing was saved to your reminders.").waitFor(); await shot("r3"); await click(page, "Set a reminder"); await page.locator(".remcard b", { hasText: "This film looks good" }).waitFor(); step("a false “I've set a reminder” is corrected, with a real card"); }
// The Mac's memory
{ const mac = (state, freeGB = null) => writeFileSync(join(data, "load.json"), JSON.stringify({ state, freeGB, apps: state === "ok" && freeGB === null ? [] : [{ name: "Google Chrome", gb: 2.6 }, { name: "Adobe Lightroom", gb: 1.4 }] }));
  const until = async (f, what) => { for (let i = 0; i < 80; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error("timed out: " + what); };
  const copies = () => page.getByRole("button", { name: "Copy" });
  eng.state.reply = "All good."; await page.getByRole("button", { name: "New chat" }).click();
  // Not enough room to start: held back, text kept, cards still work, can be forced
  eng.state.inMemory = []; mac("ok", 1.2); let n = eng.state.chats.length;
  await box.fill("Plan my week"); await send.click(); await page.getByText("doesn't have enough free memory right now").waitFor(); await page.getByText("Closing Google Chrome and Adobe Lightroom would help most.").waitFor(); await shot("m1");
  assert.equal(eng.state.chats.length, n); assert.equal(await box.inputValue(), "Plan my week"); assert.equal(await page.locator(".mine").count(), 0);
  await click(page, "Try again"); await page.getByText("doesn't have enough free memory right now").waitFor(); assert.equal(eng.state.chats.length, n);
  await click(page, "Send anyway"); await page.getByText("All good.").waitFor(); assert.equal(eng.state.chats.length, n + 1); assert.equal(await box.inputValue(), ""); assert.equal(eng.state.chats.at(-1).keep_alive, "2m"); step("message held back when memory is short; can be sent anyway");
  mac("critical"); await box.fill("Remind me tomorrow at 9 to rest"); await send.click(); await page.getByText("Is this right?").waitFor(); step("reminders still work when memory is full");
  // Critical while idle frees the model
  await until(() => eng.state.inMemory.length === 0, "freed when critical"); await page.getByText("almost out of memory").waitFor();
  mac("tight"); await page.getByText("getting low on memory").waitFor(); await shot("m2"); await click(page, "Hide"); await page.getByText("getting low on memory").waitFor({ state: "detached" }); mac("ok"); step("warning names the apps, can be hidden");
  // Becomes critical during a reply: stops before the Mac freezes
  eng.state.reply = "word ".repeat(600); eng.state.slow = 20; await box.fill("Long story"); await send.click(); await page.getByText("word word").first().waitFor(); const ab = eng.state.aborted; mac("critical");
  await page.getByText("Kera stopped this reply because").waitFor(); assert.equal(eng.state.aborted, ab + 1); await until(() => eng.state.inMemory.length === 0, "freed after stop"); mac("ok"); eng.state.slow = 5; eng.state.reply = "All good."; step("a reply is stopped if memory runs out");
  await page.getByRole("button", { name: "Try again" }).click(); await copies().last().waitFor(); assert.equal(eng.state.inMemory.length, 1);
  // Hidden, idle, by hand
  const win = (f) => app.evaluate(({ BrowserWindow }, f) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("index"))[f](), f);
  await page.waitForTimeout(1500); assert.equal(eng.state.inMemory.length, 1, "stays while Kera is on screen"); await win("hide"); await until(() => eng.state.inMemory.length === 0, "freed when hidden"); await win("show"); step("hiding Kera frees the model");
  await box.fill("hi"); await send.click(); await until(() => eng.state.inMemory.length === 1, "loaded"); await page.waitForTimeout(700);
  await app.evaluate(() => { const r = Date.now; globalThis.realNow = r; Date.now = () => r() + 3 * 60000; }); await until(() => eng.state.inMemory.length === 0, "freed when idle"); await app.evaluate(() => { Date.now = globalThis.realNow; }); assert.equal(await page.getByText("Hello, Nino").count(), 0); step("two idle minutes free the model");
  await box.fill("hi again"); await send.click(); await until(() => eng.state.inMemory.length === 1, "loaded"); await page.waitForTimeout(700);
  await page.getByRole("button", { name: "Settings" }).click(); await tab(page, "Model"); await page.getByText("The model is using memory now").waitFor(); await shot("m3"); await click(page, "Free it now"); await page.getByText("isn't using any memory now").waitFor(); assert.equal(eng.state.inMemory.length, 0); await click(page, "Done"); step("Settings shows it and frees it"); }
// Memory
{ const sys = () => eng.state.chats.at(-1).messages[0].content;
  await page.getByRole("button", { name: "New chat" }).click(); await box.fill("Remember that I'm vegetarian"); await send.click(); await page.getByText("Remember this in every chat?").waitFor(); await click(page, "Remember"); await page.getByText("I'll remember that.").waitFor(); await shot("p3");
  await box.fill("What do you know about me?"); eng.state.reply = "Soup."; await send.click(); await page.getByText("Soup.").waitFor(); await page.getByRole("button", { name: "Copy" }).last().waitFor();
  for (const x of [/Name: Nino/, /Age: 25–34/, /Lives in: Georgia/, /Field: Photography/, /Hobbies: Table tennis\n/, /near the river/, /I'm vegetarian/]) assert.match(sys(), x);
  assert.ok(!/topsecretfact|vegetarian/.test(everything(join(data, "data")))); step("Kera knows the person, encrypted on disk");
  await page.getByRole("button", { name: "Settings" }).click(); await tab(page, "Personalization"); await page.getByText("I'm vegetarian", { exact: true }).last().waitFor(); await click(page, "Hiking"); await shot("p4");
  await page.getByRole("button", { name: /^Forget: I'm veg/ }).click(); await page.getByText("Nothing yet.").waitFor(); assert.equal(await page.getByRole("button", { name: "Hiking" }).getAttribute("aria-pressed"), "true");
  await box.count(); await click(page, "Done"); await box.fill("Weekend ideas?"); await send.click(); await page.getByRole("button", { name: "Try again" }).waitFor(); assert.match(sys(), /Hiking/); assert.ok(!/vegetarian/.test(sys()));
  await page.getByRole("button", { name: "Settings" }).click(); await tab(page, "Personalization"); await page.waitForTimeout(200); await page.getByLabel("Use this in chats").uncheck(); await click(page, "Done"); await page.waitForTimeout(200);
  await box.fill("More ideas about me?"); const k = eng.state.chats.length; await send.click(); while (eng.state.chats.length === k) await page.waitForTimeout(50); assert.ok(!/Photography|Name: Nino/.test(sys())); await page.getByRole("button", { name: "Try again" }).waitFor(); step("edit, forget, and switch off"); }
// Journal entries from a chat
{ const n0 = eng.state.chats.length;
  await page.getByRole("button", { name: "New chat" }).click(); await box.fill("Add to my journal: Lunch with Salome"); await send.click();
  await page.getByText("Add this to your journal?").waitFor(); assert.equal(await page.getByLabel("Journal entry").inputValue(), "Lunch with Salome"); await shot("n1");
  await page.getByRole("button", { name: "Add to journal" }).click(); await page.getByText("Added to your journal.").waitFor(); assert.equal(eng.state.chats.length, n0); await shot("n2");
  await click(page, "Open this day"); assert.match(await page.locator("textarea.write").inputValue(), /Coffee[\s\S]*\n\nLunch with Salome$/); step("a chat message is added below today's note");
  await nav(page, "Chats"); await box.fill("What a day"); eng.state.reply = "Glad it went well."; await send.click(); await page.getByText("Glad it went well.").waitFor(); await page.getByRole("button", { name: "Copy" }).last().waitFor();
  await box.fill("add this to my journal for yesterday"); await send.click(); await page.getByLabel("Journal entry").waitFor(); assert.equal(await page.getByLabel("Journal entry").inputValue(), "What a day");
  await click(page, "Use Kera's reply instead"); assert.equal(await page.getByLabel("Journal entry").inputValue(), "Glad it went well.");
  await click(page, "Just answer instead"); await page.getByLabel("Journal entry").waitFor({ state: "detached" }); assert.equal(eng.state.chats.length, n0 + 2); await page.getByRole("button", { name: "Copy" }).nth(1).waitFor(); step("“add this”, and a way out to the model"); }
// Reminder from a chat
const asked = eng.state.chats.length;
await page.getByRole("button", { name: "New chat" }).click(); await box.fill("Remind me tomorrow at 10 to call the bank"); await send.click();
await page.getByText("Is this right?").waitFor(); await page.locator(".remcard b", { hasText: "Call the bank" }).waitFor(); await shot("e-chat-reminder");
await page.getByRole("button", { name: "Save reminder" }).click(); await page.getByText("Saved. I'll remind you.").waitFor(); assert.equal(eng.state.chats.length, asked);
await nav(page, "Reminders"); await page.getByText("Call the bank").waitFor(); step("a chat message becomes a reminder");
// The alert
const alertWin = async () => { for (let i = 0; i < 40; i++) { const w = app.windows().find((x) => x.url().includes("alert.html")); if (w) { await w.locator("#card").waitFor(); return w; } await new Promise((r) => setTimeout(r, 100)); } throw new Error("no alert"); };
// The card closes itself on a click, sometimes before the click has been reported back. gone() checks the result.
const press = (w, n) => w.getByRole("button", { name: n }).click().catch((e) => { if (!/has been closed/.test(e.message)) throw e; });
const gone = async () => { for (let i = 0; i < 40; i++) { if (!app.windows().some((x) => x.url().includes("alert.html"))) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error("alert still there"); };
await page.getByRole("button", { name: "Preview the alert" }).click(); let al = await alertWin(); await press(al, "Done"); await gone();
await page.evaluate(() => window.kera.addReminder({ text: "Water the plants", at: Date.now() + 1200, repeat: "none", onOpen: false })); await page.evaluate(() => window.kera.addReminder({ text: "Print the photos", at: null, repeat: "none", onOpen: true }));
al = await alertWin(); await al.getByText("Water the plants").waitFor(); await al.screenshot({ path: join(shots, "f-alert.png"), omitBackground: true });
await page.locator(".count", { hasText: "1" }).waitFor(); await shot("g-reminders"); await press(al, "In 10 minutes"); await gone(); step("reminder pops up; snooze");
await app.evaluate(({ powerMonitor }) => powerMonitor.emit("resume")); al = await alertWin(); await al.getByText("Print the photos").waitFor(); step("“when I open my Mac” fires on wake");

// Lock
await nav(page, "Personal journal"); await page.locator("textarea.write").pressSequentially(" lastletters");
await app.evaluate(({ powerMonitor }) => powerMonitor.emit("suspend")); await page.getByText("Hello, Nino").waitFor(); await page.waitForTimeout(300); await shot("h-lock");
await al.getByText("Unlock Kera to read it").waitFor(); assert.equal(await al.getByText("Print the photos").count(), 0); step("sleep locks Kera and hides reminder text");
assert.match(await page.evaluate(() => window.kera.notes().then(() => "READ", (e) => e.message)), /locked/);
await unlock(page, "wrong password"); await page.getByText("not the right password").waitFor(); await pwBox(page).fill(PW); await page.getByRole("button", { name: "Unlock" }).click();
await page.locator("textarea.write").waitFor(); await page.waitForTimeout(200); assert.match(await page.evaluate(() => window.kera.notes().then((n) => JSON.stringify(n))), /lastletters/); step("the last letters typed were saved");
await press(al, "Done"); await gone();
await app.evaluate(() => { const n = Date.now; globalThis.realNow = n; Date.now = () => n() + 11 * 60000; }); await page.getByText("Hello, Nino").waitFor(); await app.evaluate(() => { Date.now = globalThis.realNow; }); step("locks by itself after 10 minutes");
await page.getByRole("button", { name: "Forgot your password?" }).click(); await page.getByLabel("What was the name of your first pet?").fill("blue tom"); await page.getByLabel("Which street did you grow up on?").fill("summer rain"); await page.getByLabel("Box?").fill("wrong one"); await page.getByRole("button", { name: "Check my answers" }).click(); await page.getByText("At least one answer is wrong").waitFor();
await page.getByLabel("Box?").fill(" a KEY "); await shot("i-answers"); await page.getByRole("button", { name: "Check my answers" }).click();
await page.getByLabel(/^New password/).fill(PW + "2"); await page.getByLabel("Type it again").fill(PW + "2"); await page.getByRole("button", { name: "Save and open" }).click(); await page.locator("textarea.write").waitFor(); step("three answers set a new password");
const al2 = app.windows().find((x) => x.url().includes("alert.html")); if (al2) { while (app.windows().some((x) => x.url().includes("alert.html"))) { await al2.locator("#done").click().catch(() => {}); await new Promise((r) => setTimeout(r, 200)); } }

// Colors
await page.getByRole("button", { name: "Settings" }).click(); await tab(page, "Appearance"); await page.getByRole("button", { name: "Choose your colors" }).click();
const before0 = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
await page.getByRole("button", { name: "Plum" }).click(); await page.waitForTimeout(100); assert.notEqual(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), before0);
const pad = await page.locator(".pad").boundingBox(); await page.mouse.move(pad.x + 30, pad.y + 60); await page.mouse.down(); await page.mouse.move(pad.x + 200, pad.y + 30, { steps: 4 }); await page.mouse.up();
assert.ok(Math.abs(Number(await page.locator("#hue").inputValue()) - (200 / pad.width) * 360) < 4); await shot("j-colors");
await page.getByRole("button", { name: "Plum" }).click(); await page.getByRole("button", { name: "Dark", exact: true }).click(); await page.waitForTimeout(400); await shot("k-dark"); await bub.screenshot({ path: join(shots, "l-button.png"), omitBackground: true });
await page.getByRole("button", { name: "Hearth" }).click(); await page.getByRole("button", { name: "Light", exact: true }).click(); await page.getByRole("button", { name: "Done" }).click(); step("colors: palettes, dragging, dark");

// Backup, restore, export
const bdir = mkdtempSync(join(tmpdir(), "kb-"));
await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, bdir);
await page.getByRole("button", { name: "Settings" }).click(); await tab(page, "Backup"); await page.getByRole("button", { name: "Choose folder" }).click(); await page.getByText(/Last backup/).waitFor();
assert.ok(existsSync(join(bdir, readdirSync(bdir)[0], "vault.json"))); assert.ok(!/Coffee/.test(everything(bdir)));
await page.getByRole("button", { name: "Export notes" }).click(); await page.getByText(/Saved in “Kera journal/).waitFor(); assert.match(everything(bdir), /Coffee/);
await tab(page, "Account"); await page.getByRole("button", { name: "Change password" }).click(); await page.getByLabel("Current password").fill(PW + "2"); await page.getByLabel(/^New password/).fill(PW); await page.getByLabel("Type it again").fill(PW); await page.getByRole("button", { name: "Save", exact: true }).click(); await page.getByText("Password changed.").waitFor();
await page.getByRole("dialog").getByRole("button", { name: "Done" }).click(); step("backup, export, change password");

// Floating button
await nav(page, "Chats");
const vis = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("index")).isVisible());
const pos = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("bubble")).getBounds());
await bub.screenshot({ path: join(shots, "7-button.png"), omitBackground: true });
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes("index")).close());
assert.equal(await vis(), false); step("closing the window only hides it");
await bub.locator("#b").click(); await bub.waitForTimeout(300); assert.equal(await vis(), true); step("button opens the chat");
const cursor = (x, y) => app.evaluate(({ screen }, p) => { screen.getCursorScreenPoint = () => p; }, { x, y });
const p0 = await pos(); await cursor(600, 600);
await bub.evaluate(() => window.bubble.down()); await cursor(400, 450); await bub.evaluate(() => { window.bubble.move(); window.bubble.up(); }); await bub.waitForTimeout(300);
const p1 = await pos(); assert.deepEqual([p1.x - p0.x, p1.y - p0.y, p1.width], [-200, -150, p0.width]); assert.equal(await vis(), true); step("dragging moves it without clicking");
await bub.evaluate(() => window.bubble.down()); await cursor(-5000, 9000); await bub.evaluate(() => { window.bubble.move(); window.bubble.up(); }); await bub.waitForTimeout(300);
const p2 = await pos(); assert.ok(p2.x >= 0 && p2.y >= 0); step("it can't be lost off screen");

// Files on disk, restart, delete
const files = () => ["chats", "docs"].map((d) => readdirSync(join(data, "data", d)).length);
console.log("console errors:", errors.filter((e) => !/example.com|11434|Refused|violates|ERR_FAILED/i.test(e)));
await box.fill("last one"); await send.click(); await page.waitForTimeout(900); assert.equal(eng.state.inMemory.length, 1); await app.close(); for (let i = 0; i < 30 && eng.state.inMemory.length; i++) await new Promise((r) => setTimeout(r, 100)); assert.equal(eng.state.inMemory.length, 0); step("quitting frees the model");
({ app, page, bub, errors } = await launch());
await unlock(page); await nav(page, "Chats"); await page.locator(".list li").first().waitFor(); const before = files();
await page.getByRole("button", { name: "What is the notice period for termination?", exact: true }).click(); await page.locator(".md", { hasText: "ninety days" }).waitFor(); step("chats survive a restart");
assert.deepEqual([(await pos()).x, (await pos()).y], [p2.x, p2.y]); step("button remembers its place");
await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });
const row = page.locator(".list li", { hasText: "notice period" }); await row.hover(); await row.getByRole("button", { name: /^Delete/ }).click(); await page.getByText("What do you need?").waitFor();
const after = files(); assert.deepEqual([before[0] - after[0], before[1] - after[1]], [1, 3]);
step("delete removes the chat and its document text");
await page.getByRole("button", { name: /^Write a short email/ }).click(); await page.waitForTimeout(400); 
await page.evaluate(() => { setTimeout(() => { location.href = "https://example.com/"; }, 0); }); await new Promise((r) => setTimeout(r, 500));
assert.ok((await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.webContents.getURL()))).every((u) => u.startsWith("app://kera/"))); step("window can't be sent to a website");
await app.close();
// A new Mac: restore from the backup
const data2 = mkdtempSync(join(tmpdir(), "kera2-")); mkdirSync(join(data2, "data")); writeFileSync(join(data2, "data", "settings.json"), "{}");
const old = data; { const app2 = await _electron.launch({ args: [...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), "."], env: { ...process.env, KERA_TEST_DATA: data2, KERA_TEST_TICK: "200", KERA_TEST_ENGINE_PORT: String(eng.port) } });
  let p2; for (let i = 0; i < 50 && !(p2 = app2.windows().find((w) => w.url().includes("index.html"))); i++) await new Promise((r) => setTimeout(r, 200));
  await app2.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [d] }); }, bdir);
  await p2.getByRole("button", { name: "I have a Kera backup from another Mac" }).click(); await unlock(p2); await p2.getByText("Nice to meet you").waitFor(); await p2.waitForTimeout(200); assert.equal(await p2.getByLabel("Profession").inputValue(), "Photography", "personal details come back too"); await click(p2, "Continue"); await click(p2, "Continue"); await p2.getByText("Choose your colors").waitFor(); await click(p2, "Continue"); await click(p2, "Continue"); await click(p2, "Open my journal"); await p2.locator(".found button").first().waitFor(); assert.match(await p2.locator("textarea.write").inputValue(), /Coffee/); await app2.close(); step("restore from backup on a new Mac"); }
{ // Erase: from Settings with the password, then from the lock screen with the word
  const dir = join(data, "data"), left = () => ["chats", "docs", "journal"].flatMap((d) => readdirSync(join(dir, d))).concat(["vault.json", "reminders.kera", "schedule.json"].filter((f) => existsSync(join(dir, f))));
  const x = await launch(); await unlock(x.page); await x.page.locator("textarea.write").waitFor(); assert.ok(left().length > 3);
  const kept = everything(bdir);
  await click(x.page, "Settings"); await click(x.page, "Erase everything"); await pwBox(x.page, "Your password").fill("not my password"); await click(x.page, "Erase everything"); await x.page.getByText("not the right password").waitFor(); assert.ok(left().length > 3);
  await x.page.screenshot({ path: join(shots, "e1.png") });
  await pwBox(x.page, "Your password").fill(PW); await click(x.page, "Erase everything"); await x.page.getByRole("heading", { name: /This is Kera/ }).waitFor();
  assert.deepEqual(left(), []); assert.equal(everything(bdir), kept, "backups stay"); assert.ok(eng.state.models.length > 1, "the model stays"); step("erase from Settings needs the password");
  eng.state.models = [{ name: "qwen3.5:2b" }]; await x.page.evaluate(() => window.kera.status());
  await account(x.page); await click(x.page, "Continue"); await x.page.getByText("Already on this Mac", { exact: true }).waitFor(); await x.page.locator(".big2", { hasText: "2B" }).waitFor(); await x.page.screenshot({ path: join(shots, "e3.png") });
  await click(x.page, "Use Qwen3.5 4B instead"); await x.page.getByRole("button", { name: "Download and continue" }).waitFor(); await click(x.page, "Choose a different model"); await x.page.getByRole("radio", { name: /2B/ }).check(); step("setup keeps the model you already have");
  await click(x.page, "Continue"); await click(x.page, "Open my journal"); await x.page.locator("textarea.write").fill("new life"); await x.page.waitForTimeout(600); assert.ok(left().length > 1);
  await click(x.page, "Lock Kera"); await click(x.page, "Forgot your password?"); await x.page.getByRole("button", { name: /Start over/ }).click();
  assert.match(await x.page.evaluate(() => window.kera.erase("yes").then((r) => r.error)), /ERASE/); assert.ok(left().length > 1);
  await x.page.getByLabel("Type ERASE to confirm").fill("ERASE"); await x.page.screenshot({ path: join(shots, "e2.png") }); await click(x.page, "Erase everything"); await x.page.getByRole("heading", { name: /This is Kera/ }).waitFor(); assert.deepEqual(left(), []);
  assert.deepEqual(x.errors.filter((e) => !/ERR_FAILED/.test(e)), []); await x.app.close(); step("erase from the lock screen needs the word"); }
eng.close(); console.log("ALL PASSED");
