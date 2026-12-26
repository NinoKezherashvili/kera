import workerUrl from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url";

export const ACCEPT = ".pdf,.docx,.txt,.md,.csv";
const MAX_MB = 50;

/** Reads a file into text, one entry per page. Runs inside the locked window, which has no access to the disk or internet. */
export async function readDoc(file: File): Promise<string[]> {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  if (ext === "doc") throw new Error(`${file.name} is in the old Word format. Save it as .docx and attach that.`);
  if (!ACCEPT.split(",").includes("." + ext)) throw new Error(`Kera can't read ${file.name}. Use a PDF, Word (.docx) or text file.`);
  if (file.size > MAX_MB * 1e6) throw new Error(`${file.name} is larger than ${MAX_MB} MB.`);
  const data = await file.arrayBuffer();
  let pages: string[];
  if (ext === "pdf") pages = await readPdf(data, file.name);
  else if (ext === "docx") {
    try { const { default: mammoth } = await import("mammoth"); pages = [(await mammoth.extractRawText({ arrayBuffer: data })).value]; }
    catch { throw new Error(`${file.name} couldn't be opened. It may be damaged or password-protected.`); }
  } else pages = [decode(data)];
  pages = pages.map((p) => p.replace(/\0/g, "").replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim());
  if (!pages.some(Boolean)) throw new Error(ext === "pdf" ? `${file.name} has no readable text. It's probably a scan, which this version can't read.` : `${file.name} is empty.`);
  return pages;
}

function decode(data: ArrayBuffer) {
  const b = new Uint8Array(data);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(data);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(data);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(data); } catch { return new TextDecoder("windows-1252").decode(data); }
}

async function readPdf(data: ArrayBuffer, name: string) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.min.mjs" as string) as typeof import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data, cMapUrl: new URL("/cmaps/", location.href).href, cMapPacked: true, disableFontFace: true, verbosity: 0 });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const { items } = await page.getTextContent();
      pages.push(items.map((t) => ("str" in t ? t.str + (t.hasEOL ? "\n" : "") : "")).join(""));
      page.cleanup();
    }
    return pages;
  } catch (e) {
    if ((e as Error)?.name === "PasswordException") throw new Error(`${name} is password-protected. Remove the password and attach it again.`);
    throw new Error(`${name} couldn't be opened. It may be damaged.`);
  } finally { await task.destroy(); }
}
