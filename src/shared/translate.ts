import type { DocMeta } from "./types";

export const LANGUAGES = ["Arabic", "Armenian", "Azerbaijani", "Chinese", "Czech", "Danish", "Dutch", "English", "Finnish", "French", "Georgian", "German", "Greek", "Hebrew", "Hindi", "Hungarian", "Italian", "Japanese", "Korean", "Norwegian", "Persian", "Polish", "Portuguese", "Romanian", "Russian", "Spanish", "Swedish", "Turkish", "Ukrainian"];
const KA: [RegExp, string][] = [[/ქართულ/, "Georgian"], [/ინგლისურ/, "English"], [/რუსულ/, "Russian"], [/ფრანგულ/, "French"], [/გერმანულ/, "German"], [/ესპანურ/, "Spanish"], [/იტალიურ/, "Italian"], [/თურქულ/, "Turkish"]];
const ASK = /\btranslat(?:e|ion|ing)\b|თარგმნ/i;
/** "Translate the first paragraph" or "translate your answer" is an ordinary request for the model. */
const PART = /\b(?:paragraph|sentence|section|page|title|heading|summary|word|line|part|bullet|answer|reply|message|above)s?\b|[:“"«]|\n/i;

/**
 * "Translate this document into French" → which files, and into what. `to` is null when no language was named.
 * Null means it isn't a request to translate whole files.
 */
export function parseTranslate(message: string, docs: DocMeta[]): { docs: string[]; to: string | null } | null {
  if (!docs.length || message.length > 200 || !ASK.test(message) || PART.test(message) || /^\s*(?:what|how|who|why|when|is|are|does|did)\b/i.test(message)) return null;
  const s = message.toLowerCase();
  const into = new RegExp(`\\b(?:in|into|to)\\s+(${LANGUAGES.join("|")})\\b`, "i").exec(message)?.[1];
  const any = LANGUAGES.find((l) => new RegExp(`\\b${l}\\b`, "i").test(message) && !new RegExp(`\\bfrom\\s+${l}\\b`, "i").test(message));
  const to = into ? LANGUAGES.find((l) => l.toLowerCase() === into.toLowerCase())! : any ?? KA.find(([re]) => re.test(message))?.[1] ?? null;
  const stem = (n: string) => n.toLowerCase().replace(/\.[^.]+$/, "");
  const named = docs.filter((d) => s.includes(stem(d.name)));
  const all = /\b(?:both|all|these|documents|files|pdfs|them)\b|ორივე|ყველა/i.test(message);
  // "This document" means the one attached last.
  return { docs: (named.length ? named : all ? docs : docs.slice(-1)).map((d) => d.id), to };
}
export const translatePrompt = (text: string, to: string) => `Translate the text below into ${to}. Translate every line and keep the line breaks. Keep names, numbers, links and email addresses as they are. Write only the translation.\n\n${text}`;
