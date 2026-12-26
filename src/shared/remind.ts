import type { ReminderDraft, Repeat } from "./types";
import { addDays, DAYS, dayMonth } from "./dates";

/** A web address inside a reminder the person wrote. */
export const linkIn = (text: string) => /https?:\/\/[^\s<>"]+[^\s<>".,;:!?)]/i.exec(text)?.[0] ?? null;

const START = /^\s*(?:please\s+|hey\s+|ok(?:ay)?\s+|kira,?\s+|kera,?\s+|can you\s+|could you\s+)*(?:remind me|set (?:me )?a reminder|reminder:?|don'?t let me forget)\b[,:]?|^\s*(?:გთხოვ,?\s+)?(?:შემახსენე|მომახსენე|შემახსენო)[,:]?/i;

/** The same request made at the end, or in other words: "…save this in my reminders", "…and remind me tomorrow". */
const LATER = /(?:^|[\n.!?,;:]\s*|\s(?:and|so|then|please|pls)\s+)(?:(?:please|pls|can you|could you|then|and|also)\s+)*(?:(?:save|add|put|set|create|make|keep|include)\s+(?:(?:this|that|it|me|one)\s+)?(?:(?:in|to|into|on|as|up)\s+)?(?:an?\s+|my\s+|the\s+)?(?:new\s+)?reminders?(?:\s+list)?(?!\s+(?:email|letter|message|text|note|app|system|card))|remind me)\b[,:]?/i;
const LATER_KA = /(?:შემახსენე|შეხსენებებში\s+(?:დაამატე|შეინახე|ჩაწერე)|(?:დაამატე|შეინახე|ჩაწერე)\s+შეხსენებებში)/;
const POINTER = /^(?:(?:about|to|of|for)\s+)?(?:this|that|it|the above|ეს|ამის შესახებ)?(?:\s+(?:video|link|one|later|too|as well|please))*$/i;

/**
 * Turns "Remind me tomorrow at 10 to call the bank" into a reminder. Plain rules, no AI, because a small model gets dates wrong.
 * Returns null when the message isn't a reminder request. A missing time comes back as tomorrow at 10:00, and the person confirms it.
 * `before` is the person's previous message, for "remind me about this".
 */
export function parseReminder(message: string, now: Date, before = ""): ReminderDraft | null {
  if (message.length > 1500) return null;
  // Web addresses are set aside, so nothing inside them is read as a date or cut off.
  const urls: string[] = [];
  const hide = (t: string) => t.replace(/https?:\/\/\S+/gi, (u) => { urls.push(u); return `\uE000${urls.length - 1}\uE001`; });
  const show = (d: ReminderDraft): ReminderDraft => ({ ...d, text: d.text.replace(/\uE000(\d+)\uE001/g, (_, i) => urls[Number(i)]).slice(0, 500) });
  const said = hide(message), earlier = hide(before).replace(/\s+/g, " ").trim().slice(0, 400);
  const fill = ({ found, ...d }: Read): ReminderDraft => show(POINTER.test(d.text) && earlier ? { ...d, text: earlier } : { ...d, text: POINTER.test(d.text) ? "" : d.text });

  const first = START.exec(said);
  if (first) return fill(readWhen(said.slice(first[0].length), now));
  const later = LATER.exec(said) ?? LATER_KA.exec(said);
  if (!later) return null;
  const body = said.slice(0, later.index).trim(), rest = readWhen(said.slice(later.index + later[0].length), now);
  if (!body) return fill(rest);
  // The time can be beside the request ("…remind me at 5") or in what comes before it ("Dentist on Monday at 11, add it to my reminders").
  const own = readWhen(body, now);
  if (!rest.found && own.found) return fill(own);
  const plain = body.replace(/\s+/g, " ").replace(/[,.:;!?\s]+$/, "").replace(/^[a-z]/, (c) => c.toUpperCase());
  return fill({ ...rest, text: POINTER.test(rest.text) ? plain : `${plain}: ${rest.text}` });
}

type Read = ReminderDraft & { found: boolean };
/** Takes the date, time and repeat out of a sentence. What's left is what to remember. */
function readWhen(sentence: string, now: Date): Read {
  let s = " " + sentence.trim() + " ", found = false;
  const take = (re: RegExp) => { const x = re.exec(s); if (x) { found = true; s = s.slice(0, x.index) + " " + s.slice(x.index + x[0].length); } return x; };
  const at = (d: Date, h: number, min = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min);
  let repeat: Repeat = "none", day: Date | null = null, h: number | null = null, min = 0, night = false;

  const done = (when: Date | null, onOpen = false): Read => {
    let text = s.replace(/\s+/g, " ").trim().replace(/^[,.:;\s]+|[,.:;!?\s]+$/g, "");
    text = text.replace(/^(?:(?:to|that|about|for|რომ)\s+)+/i, "").replace(/\s+(?:at|on|in|by)$/i, "").replace(/^,?\s*/, "");
    return { text: text.replace(/^[a-z]/, (c) => c.toUpperCase()), at: when ? when.getTime() : null, repeat, onOpen, found };
  };

  if (take(/\b(?:the )?(?:next time|when|once)\s+i\s+(?:next\s+)?(?:open|start|turn on|wake)\s+(?:up\s+)?(?:my|the)\s+(?:mac|macbook|laptop|computer)\b/i)) return done(null, true);

  const rel = take(/\bin\s+(an?|\d+|half an)\s+(minute|min|hour|day|week)s?\b/i);
  if (rel) {
    const n = /half/i.test(rel[1]) ? 0.5 : Number(rel[1]) || 1, u = rel[2].toLowerCase();
    if (u === "day" || u === "week") day = addDays(now, n * (u === "week" ? 7 : 1));
    else return done(new Date(now.getTime() + n * (u === "hour" ? 60 : 1) * 60000));
  }
  const relKa = take(/(\d+)\s*(წუთში|საათში|დღეში)/);
  if (relKa) { const n = Number(relKa[1]); if (relKa[2] === "დღეში") day = addDays(now, n); else return done(new Date(now.getTime() + n * (relKa[2] === "საათში" ? 60 : 1) * 60000)); }

  if (take(/\b(?:every ?day|daily|each day)\b|ყოველდღე/i)) repeat = "daily";
  const every = take(new RegExp(`\\b(?:every|each)\\s+(week|${DAYS.join("|")})s?\\b`, "i"));
  if (every) { repeat = "weekly"; if (every[1].toLowerCase() !== "week") day = nextWeekday(now, DAYS.indexOf(every[1].toLowerCase()), true); }

  if (take(/\bday after tomorrow\b|ზეგ/i)) day = addDays(now, 2);
  else if (take(/\btomorrow\b|ხვალ/i)) day = addDays(now, 1);
  else if (take(/\btonight\b/i)) { day = now; h = 20; night = true; }
  else if (take(/\btoday\b|დღეს/i)) day = now;
  const wd = !every && take(new RegExp(`\\b(?:on\\s+|this\\s+|next\\s+)?(${DAYS.join("|")})\\b`, "i"));
  if (wd) day = nextWeekday(now, DAYS.indexOf(wd[1].toLowerCase()), false);
  const dm = dayMonth(s);
  if (dm) { found = true; s = s.replace(new RegExp(`(?:\\bon\\s+(?:the\\s+)?)?${dm.match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i"), " "); day = new Date(dm.year ?? now.getFullYear(), dm.month, dm.day); if (!dm.year && at(day, 23, 59) < now) day = new Date(day.getFullYear() + 1, dm.month, dm.day); }

  const t = take(/\b(?:at\s+|by\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?=[\s,.!?])/i) ?? take(/\b(?:at|by)\s+(\d{1,2})(?::(\d{2}))?(?:\s*o'?clock)?(?=[\s,.!?])/i) ?? take(/(\d{1,2})(?::(\d{2}))?\s*(?:საათზე|-ზე)/) ?? take(/\b(\d{1,2}):(\d{2})\b/);
  let loose = false;
  if (t && Number(t[1]) < 24 && Number(t[2] ?? 0) < 60) {
    h = Number(t[1]); min = Number(t[2] ?? 0);
    const ap = t[3]?.toLowerCase();
    if (ap?.startsWith("p") && h < 12) h += 12; else if (ap?.startsWith("a") && h === 12) h = 0;
    loose = !ap && !(t[1].startsWith("0"));
    if (night && loose && h >= 5 && h < 12) { h += 12; loose = false; } // "tonight at 8" is 20:00, also when it's already later than that
    if (loose && h >= 1 && h <= 6) h += 12; // "at 5" almost always means the afternoon
  }
  const part = take(/\b(?:in the |this )?(morning|noon|midday|afternoon|evening)\b/i);
  if (part) { const p = part[1].toLowerCase(); if (h === null) h = p === "morning" ? 9 : p === "afternoon" ? 15 : p === "evening" ? 19 : 12; else if ((p === "evening" || p === "afternoon") && h < 12) h += 12; if (!day && /this/i.test(part[0])) day = now; }

  if (h === null) { h = 10; if (!day || day === now) day = addDays(now, 1); }
  let when = at(day ?? now, h, min);
  if (when <= now) {
    if (repeat === "weekly") when = addDays(when, 7);
    else if (loose && h < 12 && at(day ?? now, h + 12, min) > now && (!day || day === now)) when = at(now, h + 12, min);
    else when = addDays(when, 1);
  }
  return done(when);
}
function nextWeekday(now: Date, d: number, today: boolean) { const n = (d - now.getDay() + 7) % 7; return addDays(now, n === 0 && !today ? 7 : n); }

/** The next time a repeating reminder should ring, always in the future. Counts in calendar days, so clock changes don't shift it. */
export function nextTime(base: number, repeat: Repeat, now: number): number {
  let d = new Date(base);
  while (d.getTime() <= now) d = addDays(d, repeat === "weekly" ? 7 : 1);
  return d.getTime();
}
export const whenText = (r: ReminderDraft) => {
  if (r.onOpen) return "When I open my Mac";
  if (r.at === null) return "";
  const d = new Date(r.at), time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (r.repeat === "daily") return `Every day, ${time}`;
  if (r.repeat === "weekly") return `Every ${d.toLocaleDateString("en-GB", { weekday: "long" })}, ${time}`;
  return `${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) })}, ${time}`;
};
