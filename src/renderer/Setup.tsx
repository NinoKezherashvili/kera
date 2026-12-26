import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { EMBER, EMBER_EYES, HOUSE } from "./logo";
import type { PullEvent, Status, Theme, Use } from "../shared/types";
import { DISK_MARGIN_GB, MODELS, recommend } from "../shared/models";
import { kera } from "./api";
import { applyTheme } from "./applyTheme";
import { ColorControls } from "./Colors";
import { AboutBasics, AboutMore, useAbout } from "./About";
import { PasswordField, QuestionFields, useAction } from "./Lock";

export function Mark({ size = 40 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="14 30 374 364" aria-hidden="true"><path d={HOUSE} fillRule="evenodd" fill="var(--accent)" /><path d={EMBER} fill="var(--ember)" /><path d={EMBER_EYES} fill="var(--bg)" /></svg>;
}
export const downloading = (p: PullEvent | null) => !!p && (p.phase === "downloading" || p.phase === "finishing");
export function Progress({ pull, onCancel }: { pull: PullEvent; onCancel: () => void }) {
  const gb = (n: number) => (n / 1e9).toFixed(1);
  const pct = pull.total ? Math.min(100, (pull.done / pull.total) * 100) : 0;
  const text = pull.phase === "finishing" ? "Checking the download…" : pull.total ? `${gb(pull.done)} of ${gb(pull.total)} GB` : "Starting the download…";
  return (
    <div className="progress">
      <div className="bar" role="progressbar" aria-label="Model download" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>
      <div className="row"><span className="num">{text}</span><button type="button" className="link" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

/** The hearth: a doorway with a light inside. It takes the person's own colors. */
const Hearth = ({ children }: { children?: ReactNode }) => <div className="hearth" aria-hidden={!children}><div className="door"><div className="fire" /></div>{children}</div>;

function Preview({ name }: { name: string }) {
  return <Hearth><div className="peek" aria-hidden="true">
    <div className="peekside"><b>Personal journal</b><span>Reminders</span><span>Chats</span><div className="peekcal">{Array.from({ length: 21 }, (_, i) => <i key={i} className={i === 17 ? "sel" : [2, 5, 9, 12, 16].includes(i) ? "has" : ""} />)}</div></div>
    <div className="peekpage"><small>Today</small><b>{name ? `${name}'s day` : "Your day"}</b><p>Coffee by the window, then a long walk with no phone.</p><span>Ask</span></div>
  </div></Hearth>;
}

type Step = "hello" | "password" | "questions" | "about" | "hobbies" | "colors" | "model" | "welcome";

/** First start: greeting, account, making it yours, welcome. `replay` shows it again from Settings without the account steps. */
export function Onboarding({ status, pull, refresh, replay, onDone }: { status: Status; pull: PullEvent | null; refresh: () => Promise<void>; replay: boolean; onDone: () => void }) {
  const [steps] = useState<Step[]>(() => replay ? ["hello", "about", "hobbies", "colors", "welcome"] : [
    ...(status.vault === "none" ? (["hello", "password", "questions"] as const) : []), "about", "hobbies", "colors", ...(status.settings.setupDone && status.settings.model ? [] : (["model"] as const)), "welcome"]);
  const [at, setAt] = useState(0);
  const step = steps[at];
  const [name, setName] = useState(status.settings.name);
  const [p, setP] = useState(""), [p2, setP2] = useState(""), [q, setQ] = useState(["", "", ""]), [a, setA] = useState(["", "", ""]), [sure, setSure] = useState(false);
  const [theme, setThemeState] = useState<Theme>(status.settings.theme);
  const timer = useRef(0);
  const { about, change, load, flush } = useAbout();
  useEffect(() => { if (step === "about") void load(); }, [step]);
  const { busy, error, setError, run } = useAction();
  const next = () => { setError(""); setAt((i) => i + 1); };
  const back = () => { setError(""); setAt((i) => i - 1); };
  const setTheme = (t: Theme) => { applyTheme(t); setThemeState(t); clearTimeout(timer.current); timer.current = window.setTimeout(() => void kera.saveSettings({ theme: t }), 200); };
  useEffect(() => { document.querySelector<HTMLElement>(".onb h1")?.focus(); }, [step]);

  const parts = steps.filter((s) => s !== "hello" && s !== "welcome");
  // Once the password exists, there's no way back to the account steps.
  const canBack = at > 0 && step !== "welcome" && !(step === "about" && steps.includes("questions"));
  const top = <div className="dragbar" />;
  const foot = (go: ReactNode) => <div className="onbfoot">{go}{canBack && <button type="button" className="link quiet" onClick={back}>Back</button>}<span className="dots" role="img" aria-label={`Step ${(parts as Step[]).indexOf(step) + 1} of ${parts.length}`}>{parts.map((s) => <i key={s} className={s === step ? "on" : ""} />)}</span></div>;
  const split = (form: ReactNode, side: ReactNode) => <main className="onb split">{top}<div className="onbform">{form}</div>{side}</main>;

  if (step === "hello") return <main className="onb hello">{top}<div className="hi">
    <h1 tabIndex={-1}>Hello.<br />This is Kera.</h1>
    <p>A quiet place on your Mac to write, remember and think things through. What you put here stays here.</p>
    <button className="primary big" onClick={next}>Let's begin</button>
    {!replay && <button className="link quiet" onClick={async () => { let did = false; if (await run(async () => { const r = await kera.restore(); did = r.ok && r.value; return r; }) && did) await refresh(); }}>I have a Kera backup from another Mac</button>}
    {error && <p className="warn" role="alert">{error}</p>}
  </div><Hearth /></main>;

  if (step === "password") return split(<form onChange={() => error && setError("")} onSubmit={(e) => {
    e.preventDefault();
    if (p.trim().length < 10) return setError("Use at least 10 characters.");
    if (p !== p2) return setError("The two passwords are different.");
    void kera.saveSettings({ name }); next();
  }}>
    <h1 tabIndex={-1}>Make it yours alone</h1>
    <p>There's no online account. Your name and password stay on this Mac.</p>
    <label className="stackl">Your name<input className="field" value={name} maxLength={40} placeholder="What should Kera call you?" onChange={(e) => setName(e.target.value)} /></label>
    <PasswordField label="Password" value={p} onChange={setP} /><PasswordField label="Type it again" value={p2} onChange={setP2} />
    <p className="fine">At least 10 characters. A few random words are easy to remember and hard to guess.</p>
    {error && <p className="warn" role="alert">{error}</p>}
    {foot(<button className="primary big" disabled={!p}>Continue</button>)}
  </form>, <Preview name={name.trim()} />);

  if (step === "questions") return split(<form onChange={() => error && setError("")} onSubmit={async (e) => { e.preventDefault(); if (await run(() => kera.createVault(p, q, a))) { setP(""); setP2(""); setA(["", "", ""]); await refresh(); next(); } }}>
    <h1 tabIndex={-1}>If you forget your password</h1>
    <p>Choose three questions. All three answers together open Kera again.</p>
    <QuestionFields q={q} a={a} setQ={setQ} setA={setA} />
    <p className="fine">People close to you may know the real answers. Made-up ones are safer, if you're sure you'll remember them. Capital letters and extra spaces don't matter.</p>
    <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /><span>I understand that if I forget my password and any of these answers, nobody can open my journal again.</span></label>
    {error && <p className="warn" role="alert">{error}</p>}
    {foot(<button className="primary big" disabled={!sure || busy}>{busy ? "Encrypting…" : "Lock it"}</button>)}
  </form>, <Hearth />);

  if (step === "about") return split(<div className="stepbox">
    <h1 tabIndex={-1}>{name.trim() ? `Nice to meet you, ${name.trim()}` : "Nice to meet you"}</h1>
    <p>A few things about you, so answers fit you better. Skip anything you like.</p>
    <AboutBasics about={about} change={change} />
    {foot(<button className="primary big" onClick={() => { flush(); next(); }}>Continue</button>)}
  </div>, <Hearth />);
  if (step === "hobbies") return split(<div className="stepbox">
    <h1 tabIndex={-1}>What do you enjoy?</h1><p>Pick as many as you like.</p>
    <AboutMore about={about} change={change} />
    <p className="fine">Encrypted on this Mac, like your journal. You can change it in Settings, under Personalization.</p>
    {foot(<button className="primary big" onClick={() => { flush(); next(); }}>Continue</button>)}
  </div>, <Hearth />);
  if (step === "colors") return split(<div className="stepbox">
    <h1 tabIndex={-1}>Choose your colors</h1><p>Start from a palette or mix your own. You can change this whenever you like.</p>
    <ColorControls theme={theme} setTheme={setTheme} />
    {foot(<button className="primary big" onClick={next}>Continue</button>)}
  </div>, <Preview name={name.trim()} />);

  if (step === "model") return split(<ModelStep status={status} pull={pull} refresh={refresh} foot={foot} next={next} />, <Hearth />);

  return <main className="onb hello done">{top}<div className="hi">
    <h1 tabIndex={-1}>{name.trim() ? `Welcome\u00a0home, ${name.trim()}` : "Welcome home"}</h1>
    <p>Your journal is ready.{downloading(pull) ? " The model is still downloading, so chats will start working when it's done. You can write in the meantime." : ""}</p>
    <ul className="tips"><li><b>Write</b><span>Click any day in the calendar.</span></li><li><b>Remember</b><span>In a chat, type “Add to my journal: …” or “Remind me tomorrow at 10 to…”.</span></li><li><b>Come back</b><span>Click the round button on your screen.</span></li></ul>
    {downloading(pull) && <Progress pull={pull!} onCancel={() => kera.cancelPull()} />}
    {pull?.phase === "error" && <p className="warn" role="alert">{pull.error} You can restart the download in Settings.</p>}
    <button className="primary big" onClick={async () => { await kera.saveSettings({ setupDone: true }); onDone(); }}>Open my journal</button>
  </div><Hearth /></main>;
}

const USES: { id: Use; title: string; text: string }[] = [
  { id: "everyday", title: "Everyday questions and writing", text: "Ask things, draft emails, rewrite and translate text" },
  { id: "documents", title: "Long documents", text: "Attach contracts, reports or articles and ask about them" },
];

function ModelStep({ status, pull, refresh, foot, next }: { status: Status; pull: PullEvent | null; refresh: () => Promise<void>; foot: (go: ReactNode) => ReactNode; next: () => void }) {
  const [uses, setUses] = useState<Use[]>(status.settings.uses.length ? status.settings.uses : ["everyday"]);
  const [choice, setChoice] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false), [login, setLogin] = useState(true);
  const [starting, setStarting] = useState(false), [startFailed, setStartFailed] = useState(false);
  const { engine } = status;
  // Notice by itself when Ollama gets installed or opened.
  useEffect(() => { if (engine === "running") return; const t = setInterval(refresh, 2000); return () => clearInterval(t); }, [engine, refresh]);
  const start = useCallback(async () => { setStarting(true); setStartFailed(false); setStartFailed(!(await kera.startEngine())); await refresh(); setStarting(false); }, [refresh]);
  useEffect(() => { if (engine === "stopped") void start(); }, [engine === "stopped"]);
  const later = <button type="button" className="link quiet" onClick={async () => { await kera.saveSettings({ uses, openAtLogin: login }); next(); }}>Do this later</button>;

  if (engine !== "running") return <div className="stepbox">
    <h1 tabIndex={-1}>{engine === "missing" ? "One free helper to install" : "Starting Ollama"}</h1>
    {engine === "missing" ? <>
      <p>Ollama is the free program that runs the AI model on your Mac. Download it, move it to Applications and open it once. Kera will continue by itself.</p>
      <p className="waiting"><i />Waiting for Ollama…</p>{foot(<><button className="primary big" onClick={() => kera.openEngineDownload()}>Get Ollama</button>{later}</>)}
    </> : <><p>{startFailed && !starting ? "Ollama didn't start. Open it from your Applications folder, or try again." : "This usually takes a few seconds."}</p>{foot(<>{startFailed && !starting && <button className="primary big" onClick={start}>Try again</button>}{later}</>)}</>}
  </div>;

  const rec = recommend(status.memGB, status.freeGB, uses);
  // A model that's already here comes first, so nobody downloads one they don't need.
  const installed = MODELS.filter((m) => status.models.includes(m.name) && m.minMemGB <= status.memGB).at(-1);
  const model = MODELS.find((m) => m.name === choice) ?? installed ?? rec.model;
  const better = status.models.includes(model.name) && MODELS.indexOf(rec.model) > MODELS.indexOf(model) && !status.models.includes(rec.model.name) ? rec.model : null;
  const have = status.models.includes(model.name), fits = have || model.sizeGB + DISK_MARGIN_GB <= status.freeGB;
  const changed = model !== rec.model;
  const busy = downloading(pull);
  const go = async () => {
    await kera.saveSettings({ uses, openAtLogin: login, ...(have ? { model: model.name } : {}) });
    if (!have) void kera.pull(model.name); // carries on in the background
    await refresh(); next();
  };
  return <div className="stepbox">
    <h1 tabIndex={-1}>What will you use chats for?</h1>
    <div className="uses">{USES.map((u) => <label key={u.id} className={uses.includes(u.id) ? "card on" : "card"}><input type="checkbox" checked={uses.includes(u.id)} onChange={() => setUses((v) => (v.includes(u.id) ? v.filter((x) => x !== u.id) : [...v, u.id]))} /><span><b>{u.title}</b><small>{u.text}</small></span></label>)}</div>
    <section className="rec">
      <h2>{have ? "Your model" : changed ? "Your choice" : "Best model for this Mac"}</h2>
      <div className="row"><b className="big2">{model.label}</b><span className="num">{have ? "Already on this Mac" : `Up to ${model.sizeGB.toFixed(1)} GB download`}</span></div>
      <p>{changed ? model.about : rec.reason}</p>
      {better && <p>{better.label} would also fit this Mac and gives better answers. It's a new download of up to {better.sizeGB.toFixed(1)} GB. <button type="button" className="link" onClick={() => setChoice(better.name)}>Use {better.label} instead</button></p>}
      {status.memGB < model.minMemGB && <p className="warn">This model is made for Macs with {model.minMemGB} GB of memory or more. It may be very slow on yours.</p>}
      {!fits && <p className="warn">You have {Math.floor(status.freeGB)} GB of free disk space. Free up some space first so your Mac keeps running well.</p>}
      {showAll ? <div className="options">{MODELS.map((m) => <label key={m.name}><input type="radio" name="model" checked={m.name === model.name} onChange={() => setChoice(m.name)} /><span>{m.label}{status.models.includes(m.name) ? ", already on this Mac" : ""}<small>{m.about}</small></span></label>)}</div>
        : <button type="button" className="link" onClick={() => setShowAll(true)}>Choose a different model</button>}
    </section>
    <label className="check"><input type="checkbox" checked={login} onChange={(e) => setLogin(e.target.checked)} />Show the Kera button whenever I log in to my Mac</label>
    {foot(busy ? <button className="primary big" onClick={next}>Continue</button> : <><button className="primary big" disabled={!fits || !uses.length} onClick={go}>{have ? "Continue" : "Download and continue"}</button>{!have && later}</>)}
  </div>;
}
