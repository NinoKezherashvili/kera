import test from "node:test";
import assert from "node:assert/strict";
import { appsFrom, hasRoom, parseLoad } from "../src/main/load";

test("helpers are counted with their app; Kera, Ollama and system parts are left out", () => {
  const ps = [
    "1048576 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "1572864 /Applications/Google Chrome.app/Contents/Frameworks/X.framework/Helpers/Google Chrome Helper (Renderer).app/Contents/MacOS/Google Chrome Helper (Renderer)",
    "3145728 /Applications/Ollama.app/Contents/Resources/ollama", "400000 /Applications/Kera.app/Contents/MacOS/Kera", "900000 /System/Library/CoreServices/WindowServer", "700000 /Applications/Adobe Lightroom CC/Adobe Lightroom.app/Contents/MacOS/Adobe Lightroom",
    "524288 /System/Library/Frameworks/WebKit.framework/Versions/A/XPCServices/com.apple.WebKit.WebContent.xpc/Contents/MacOS/com.apple.WebKit.WebContent", "20000 /System/Applications/Notes.app/Contents/MacOS/Notes",
  ].join("\n");
  assert.deepEqual(appsFrom(ps), [{ name: "Google Chrome", gb: 2.5 }, { name: "Adobe Lightroom", gb: 0.7 }, { name: "Safari", gb: 0.5 }]);
});
test("macOS pressure levels", () => {
  const s = (l: number, f: number) => parseLoad(`kern.memorystatus_vm_pressure_level: ${l}\nkern.memorystatus_level: ${f}\n`);
  assert.deepEqual([1, 2, 4].map((l) => s(l, 50).state), ["ok", "tight", "critical"]); assert.ok(s(1, 50).freeGB! > 0);
  assert.deepEqual(parseLoad(""), { state: "ok", freeGB: null });
});
test("room for the model", () => {
  const l = (state: "ok" | "tight" | "critical", freeGB: number | null) => ({ state, freeGB, apps: [] });
  assert.equal(hasRoom(l("ok", 3), 3.1, false), true); assert.equal(hasRoom(l("ok", 1.5), 3.1, false), false); assert.equal(hasRoom(l("tight", 1.5), 3.1, true), true);
  assert.equal(hasRoom(l("critical", 6), 3.1, true), false); assert.equal(hasRoom(l("ok", null), 3.1, false), true);
});
