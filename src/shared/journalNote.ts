import type { NoteDraft } from "./types";
import { addDays, DAYS, dayMonth, fromIso, iso, isDate } from "./dates";

const POLITE = /^\s*(?:(?:please|hey|ok(?:ay)?|kira|kera|can you|could you|can we|i want (?:you )?to|i'd like (?:you )?to)[,\s]+)*/i;
const VERB = "(?:add|write|put|save|log|note|record|enter|insert|create|make)";
const PLACE = "(?:journal|diary)";
const INTO = new RegExp(`^${VERB}\\s+(?:down\\s+)?(.*?)\\s*\\b(?:in|to|into|on)\\s+(?:my\\s+|the\\s+)?(?:personal\\s+)?(?:${PLACE}(?:\\s+(?:entry|entries|note|notes|page))?|calendar)\\b(.*)$`, "is");
const ENTRY = new RegExp(`^${VERB}\\s+(?:an?\\s+|the\\s+)?(?:new\\s+)?(?:(?:personal\\s+)?(${PLACE}|calendar)\\s+)?(?:entry|note|event)\\b(.*)$`, "is");
const LABEL = /^(?:journal|diary|dear diary)\s*[:,]\s*(.+)$/is;
const KA = /^(?:გთხოვ,?\s+)?(?:ჩაწერე|ჩამიწერე|დაამატე|დამიმატე|ჩაინიშნე)\s+(?:ჩემს\s+)?(?:დღიურში|ჟურნალში)\s*[:,]?\s*(.*)$/is;
/** "Write a poem from the notes in my journal" is a job for the model, not something to save. */
const CREATIVE = /^(?:me\s+)?(?:an?\s+|the\s+|some\s+)?(?:\w+\s+){0,2}(?:summary|summaries|poem|story|letter|email|list|essay|report|analysis|overview|table|song)\b|\bbased on\b/i;
const THIS = /^(?:this|that|it|the above|your (?:reply|answer)|my (?:last )?message|ეს)$/i;

const MON = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const WD = `(?:${DAYS.join("|")})`;
const DATE = `(?:the\\s+)?(?:day before yesterday|yesterday|today|tomorrow|\\d+ days? ago|\\d{4}-\\d{2}-\\d{2}|(?:last\\s+|this\\s+)?(?:${WD},?\\s+)?(?:the\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}(?:,?\\s+\\d{4})?|(?:${WD},?\\s+)?${MON}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|(?:last\\s+|this\\s+)?${WD}|გუშინწინ|გუშინ|დღეს|ხვალ)`;
const LEAD = new RegExp(`^[\\s,]*(?:(?:for|on|to)\\s+(${DATE})(?=[\\s:,.\\-–]|$)|(${DATE})\\s*[:\\-–])\\s*[:,.\\-–]?\\s*`, "i");
const TAIL = new RegExp(`[\\s,]+(?:for|on|to)\\s+(${DATE})[\\s.!?]*$`, "i");

export function readDate(s: string, now: Date): string {
  const t = s.toLowerCase().trim();
  if (/day before yesterday|გუშინწინ/.test(t)) return iso(addDays(now, -2));
  if (/yesterday|გუშინ/.test(t)) return iso(addDays(now, -1));
  if (/tomorrow|ხვალ/.test(t)) return iso(addDays(now, 1));
  const ago = /(\d+) days? ago/.exec(t); if (ago) return iso(addDays(now, -Number(ago[1])));
  if (isDate(t)) return t;
  const dm = dayMonth(t.replace(/\bthe\s+/g, ""));
  if (dm) {
    let y = dm.year ?? now.getFullYear();
    if (!dm.year && new Date(y, dm.month, dm.day).getTime() - now.getTime() > 183 * 86400000) y--; // "30 December" said in January
    return iso(new Date(y, dm.month, dm.day));
  }
  const wd = DAYS.findIndex((d) => t.includes(d));
  if (wd >= 0) return iso(addDays(now, -((now.getDay() - wd + 7) % 7 || (/last/.test(t) ? 7 : 0))));
  return iso(now);
}

/**
 * Recognizes "Add to my journal: …" and similar. Plain rules, so an entry is saved in the person's own words and never rewritten by the model.
 * `before` is what "add this" could refer to.
 */
export function parseNote(message: string, now: Date, before: { mine: string; reply: string }): NoteDraft | null {
  const said = message.replace(POLITE, "").trim();
  let body: string | null = null;
  const ka = KA.exec(said), label = LABEL.exec(said), into = INTO.exec(said), entry = ENTRY.exec(said);
  if (ka) body = ka[1];
  else if (label) body = label[1];
  else if (into) { if (CREATIVE.test(into[1])) return null; body = /^(?:an?\s+|the\s+)?(?:new\s+)?(?:entry|entries|note|event|something)$/i.test(into[1].trim()) ? into[2] : into[1].trim() ? `${into[1].trim()} ${into[2].trim()}` : into[2]; }
  else if (entry && (entry[1] || /^\s*:/.test(entry[2]) || LEAD.test(entry[2]))) body = entry[2];
  if (body === null) return null;

  let date = iso(now);
  body = body.trim().replace(/^[:,\-–]\s*/, "");
  const lead = LEAD.exec(body), tail = lead ? null : TAIL.exec(" " + body);
  if (lead) { date = readDate(lead[1] ?? lead[2], now); body = body.slice(lead[0].length); }
  else if (tail) { date = readDate(tail[1], now); body = (" " + body).slice(0, tail.index); }
  body = body.trim().replace(/^(?:saying\s+(?:that\s+)?|that\s+|about\s+|[:,\-–]\s*)/i, "").replace(/\s*\?$/, "").trim();
  if (THIS.test(body.replace(/[.!:]+$/, ""))) {
    const reply = /^(?:your|the above)/i.test(body);
    return reply || !before.mine ? { date, text: before.reply || before.mine } : { date, text: before.mine, ...(before.reply ? { alt: before.reply } : {}) };
  }
  return { date, text: body.replace(/^[a-z]/, (c) => c.toUpperCase()) };
}
export const isFuture = (date: string) => fromIso(date) > new Date();
