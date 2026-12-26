export const pad = (n: number) => String(n).padStart(2, "0");
/** Local calendar day as 2026-12-24. */
export const iso = (d: Date | number) => { const x = new Date(d); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(fromIso(s)) === s;
export const fromIso = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
export const longDate = (s: string) => fromIso(s).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const shortDate = (s: string) => fromIso(s).toLocaleDateString("en-GB", { day: "numeric", month: "long", ...(s.slice(0, 4) === iso(new Date()).slice(0, 4) ? {} : { year: "numeric" }) });
export const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
export const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const month = (s: string) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3)));
const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}\\b(?:\\s+(\\d{4}))?|\\b${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?`, "i");

/** Finds "25 December" or "Dec 25, 2026" in a sentence. */
export function dayMonth(s: string): { day: number; month: number; year: number | null; match: string } | null {
  const m = DAY_MONTH.exec(s);
  if (!m) return null;
  const day = Number(m[1] ?? m[5]), mo = month(m[2] ?? m[4]), year = Number(m[3] ?? m[6]) || null;
  return day >= 1 && day <= 31 ? { day, month: mo, year, match: m[0] } : null;
}

/** Understands "yesterday", "last week", "in November" and similar, so a question only looks at those days. */
export function dateRange(q: string, now: Date): { from: string; to: string; label: string } | null {
  const s = q.toLowerCase();
  const r = (from: Date, to: Date, label: string) => ({ from: iso(from), to: iso(to), label });
  const monday = addDays(now, -((now.getDay() + 6) % 7));
  if (/\bday before yesterday\b|გუშინწინ/.test(s)) return r(addDays(now, -2), addDays(now, -2), "the day before yesterday");
  if (/\byesterday\b|გუშინ/.test(s)) return r(addDays(now, -1), addDays(now, -1), "yesterday");
  if (/\btoday\b|დღეს/.test(s)) return r(now, now, "today");
  const ago = /\b(\d+)\s+days?\s+ago\b/.exec(s); if (ago) { const d = addDays(now, -Number(ago[1])); return r(d, d, ago[0]); }
  const past = /\b(?:last|past)\s+(\d+)\s+(day|week|month)s?\b/.exec(s);
  if (past) return r(addDays(now, -Number(past[1]) * { day: 1, week: 7, month: 30 }[past[2] as "day"]), now, past[0]);
  if (/\bthis week\b|ამ კვირა/.test(s)) return r(monday, now, "this week");
  if (/\blast week\b|(?:გასულ|წინა) კვირა/.test(s)) return r(addDays(monday, -7), addDays(monday, -1), "last week");
  if (/\bthis month\b|ამ თვე/.test(s)) return r(new Date(now.getFullYear(), now.getMonth(), 1), now, "this month");
  if (/\blast month\b|(?:გასულ|წინა) თვე/.test(s)) return r(new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 0), "last month");
  const dm = dayMonth(s);
  if (dm) { let y = dm.year ?? now.getFullYear(); if (!dm.year && new Date(y, dm.month, dm.day) > now) y--; const d = new Date(y, dm.month, dm.day); return r(d, d, dm.match); }
  const mo = new RegExp(`\\b(?:in|during|last|since)\\s+${MON}\\b(?:\\s+(\\d{4}))?`, "i").exec(s);
  if (mo) { const k = month(mo[1]); let y = Number(mo[2]) || now.getFullYear(); if (!mo[2] && k > now.getMonth()) y--; return r(new Date(y, k, 1), /^since/.test(mo[0]) ? now : new Date(y, k + 1, 0), mo[0]); }
  return null;
}
