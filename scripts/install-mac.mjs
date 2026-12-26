// Copies the freshly built Kera.app into Applications and opens it.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, accessSync, mkdirSync, constants } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

if (process.platform !== "darwin") { console.error("This step only works on a Mac."); process.exit(1); }
const dir = readdirSync("release").find((d) => existsSync(join("release", d, "Kera.app")));
if (!dir) { console.error("Kera.app was not built. Scroll up to see the error."); process.exit(1); }

let target = "/Applications";
try { accessSync(target, constants.W_OK); } catch { target = join(homedir(), "Applications"); mkdirSync(target, { recursive: true }); }
const dest = join(target, "Kera.app");
const running = (n) => { try { execFileSync("pgrep", ["-x", n], { stdio: "ignore" }); return true; } catch { return false; } };
// Version 0.8 was called Kira. If it's here, it is closed and replaced too.
for (const name of ["Kera", "Kira"]) {
  if (!running(name)) continue;
  console.log(`Closing the ${name} that is open now…`);
  try { execFileSync("osascript", ["-e", `tell application "${name}" to quit`], { stdio: "ignore" }); } catch {}
  for (let i = 0; i < 20 && running(name); i++) execFileSync("sleep", ["0.5"]);
  if (running(name)) { console.error(`${name} is still open. Right-click its floating button, choose Quit ${name}, then run this again.`); process.exit(1); }
}
execFileSync("rm", ["-rf", dest]);
execFileSync("ditto", [join("release", dir, "Kera.app"), dest]);
// The app called Kira only, never its data.
for (const d of ["/Applications", join(homedir(), "Applications")]) try { execFileSync("rm", ["-rf", join(d, "Kira.app")], { stdio: "ignore" }); } catch {}
execFileSync("open", [dest]);
execFileSync("rm", ["-rf", "release"]); // about 300 MB that is no longer needed
console.log(`\nDone. Kera is in ${target} and is opening now.`);
