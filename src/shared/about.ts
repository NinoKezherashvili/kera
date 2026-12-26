import type { About } from "./types";

export const AGES = ["Under 18", "18–24", "25–34", "35–44", "45–54", "55–64", "65 or older"];
export const OCCUPATIONS = ["Employed", "Self-employed", "Running my own business", "Student", "Looking for work", "At home with family", "On a break", "Retired"];
export const PROFESSIONS = ["Architecture", "Art and illustration", "Beauty and wellness", "Construction and trades", "Customer support", "Data and analytics", "Design", "Education", "Engineering", "Film and video", "Finance and accounting", "Government", "Healthcare", "Hospitality and food", "Human resources", "Law", "Logistics", "Marketing", "Music", "Operations", "Photography", "Product management", "Real estate", "Retail", "Sales", "Science and research", "Software development", "Sport and fitness", "Translation and languages", "Writing and journalism"];
export const HOBBIES = ["Archery", "Astronomy", "Baking", "Board games", "Cooking", "Crafts", "Cycling", "Dancing", "Drawing", "Fashion", "Film and series", "Fitness", "Gaming", "Gardening", "Hiking", "Languages", "Music", "Pets", "Photography", "Reading", "Running", "Swimming", "Table tennis", "Theatre", "Travel", "Volunteering", "Writing", "Yoga"];
export const REASONS = ["Remember my days", "Clear my head", "Goals and habits", "Gratitude", "Ideas", "Work notes", "Travel", "Learning"];

const CODES = "AF AL DZ AD AO AG AR AM AU AT AZ BS BH BD BB BY BE BZ BJ BT BO BA BW BR BN BG BF BI KH CM CA CV CF TD CL CN CO KM CG CD CR CI HR CU CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GA GM GE DE GH GR GD GT GN GW GY HT HN HK HU IS IN ID IR IQ IE IL IT JM JP JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MR MU MX FM MD MC MN ME MA MZ MM NA NR NP NL NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TV UG UA AE GB US UY UZ VU VA VE VN YE ZM ZW XK";
export const countries = () => { const n = new Intl.DisplayNames(["en"], { type: "region" }); return CODES.split(" ").map((c) => n.of(c) ?? c).sort((a, b) => a.localeCompare(b, "en")); };

export const EMPTY_ABOUT: About = { use: true, age: "", country: "", occupation: "", profession: "", hobbies: [], reasons: [], extra: "", memories: [] };
export const EXTRA_MAX = 800, MEMORY_MAX = 300;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => str(x, 60)).filter(Boolean))].slice(0, 40) : []);
/** Only known fields with sensible lengths are kept. */
export const cleanAbout = (a: any): Omit<About, "memories"> => ({ use: a?.use !== false, age: str(a?.age, 60), country: str(a?.country, 80), occupation: str(a?.occupation, 80), profession: str(a?.profession, 80), hobbies: list(a?.hobbies), reasons: list(a?.reasons), extra: str(a?.extra, EXTRA_MAX) });

const EVERYTHING = /\b(?:about me|know me|who (?:am i|i am)|my (?:profile|personality|life))\b|ჩემ(?:ს|ზე)? შესახებ/i;
const ADVICE = /\b(?:recommend\w*|suggest\w*|ideas?|advice|inspir\w*|gift|for me|should i|(?:can|could) i (?:do|try|eat|cook|make|read|watch|learn)|plan (?:my|a|the)|help me (?:plan|choose|decide|pick))\b|მირჩიე|იდეა/i;
const WRITING = /\b(?:e-?mail|letter|bio|cv|resume|introduc\w*|sign(?:ed|ature)?|application|linkedin)\b/i;
const stems = (s: string) => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).map((w) => w.slice(0, 6)));
/**
 * Picks what fits the message. A small model brings up whatever it's given, so personal things are only handed over
 * when the message is about them, asks for advice, or needs a name to sign with.
 */
export function relevantAbout(lines: string[], message: string): string[] {
  if (EVERYTHING.test(message)) return lines;
  const said = stems(message), advice = ADVICE.test(message), writing = WRITING.test(message);
  return lines.filter((l) => {
    const [label, text] = [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1)];
    if (writing && /^(?:Name|Occupation|Field)$/.test(label)) return true;
    if (advice && !/^(?:Name|In their own words)$/.test(label)) return true;
    return label !== "Name" && [...stems(text)].some((w) => said.has(w));
  });
}

/** Short plain lines for the model, newest memories first so the oldest are the ones that get left out. */
export function aboutLines(a: About, name: string): string[] {
  return [
    name && `Name: ${name}`, a.age && `Age: ${a.age}`, a.country && `Lives in: ${a.country}`, a.occupation && `Occupation: ${a.occupation}`, a.profession && `Field: ${a.profession}`,
    a.hobbies.length && `Hobbies: ${a.hobbies.join(", ")}`, a.reasons.length && `Keeps a journal for: ${a.reasons.join(", ")}`, a.extra.trim() && `In their own words: ${a.extra.trim().replace(/\s+/g, " ")}`,
    ...[...a.memories].reverse().map((m) => `Asked you to remember: ${m.text}`),
  ].filter((x): x is string => !!x);
}

const REMEMBER = /^\s*(?:(?:please|hey|ok(?:ay)?|kira|kera|can you|could you)[,\s]+)*(?:(?:remember|keep in mind)\s+(?:that\s+|this\s*:\s*)|(?:remember|keep in mind)\s*:\s*|remember\s+(?=(?:i|i'm|i’m|i've|i’ve|i'd|my|we|our)\s))(.{3,})$/is;
const REMEMBER_KA = /^\s*(?:გთხოვ,?\s+)?დაიმახსოვრე[,:]?\s+(?:რომ\s+)?(.{3,})$/s;
/** "Remember that I'm vegetarian" → "I'm vegetarian". Questions and "remember to…" are left alone. */
export function parseMemory(message: string): string | null {
  const m = REMEMBER.exec(message) ?? REMEMBER_KA.exec(message);
  if (!m || /\?\s*$/.test(message) && !/^\s*(?:can|could)/i.test(message)) return null;
  const t = m[1].trim().replace(/[?\s]+$/, "").replace(/^[a-z]/, (c) => c.toUpperCase());
  return t.slice(0, MEMORY_MAX);
}
