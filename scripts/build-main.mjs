import { build } from "esbuild";
import { cpSync } from "node:fs";

const common = { bundle: true, platform: "node", format: "cjs", external: ["electron"], target: "node22" };
await build({ ...common, entryPoints: ["src/main/main.ts"], outfile: "dist/main/main.cjs" });
await build({ ...common, entryPoints: ["src/main/preload.ts"], outfile: "dist/main/preload.cjs" });
for (const f of ["tray-Template.png", "tray-Template@2x.png"]) cpSync(`build/${f}`, `dist/main/${f}`);
// Character maps let the PDF reader extract text from Asian-language PDFs without going online.
cpSync("node_modules/pdfjs-dist/cmaps", "dist/renderer/cmaps", { recursive: true });
