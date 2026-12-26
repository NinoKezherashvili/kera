import type { Load } from "../shared/types";

const names = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

/** Says that memory is short and which apps to close. `blocked` means Kera held a message back. */
export function LoadNote({ load, blocked, onRetry, onForce, onHide }: { load: Load; blocked: boolean; onRetry: () => void; onForce: () => void; onHide: () => void }) {
  return <div className="warn load" role="alert">
    <b>{blocked ? "Your Mac doesn't have enough free memory right now" : load.state === "critical" ? "Your Mac is almost out of memory" : "Your Mac is getting low on memory"}</b>
    <p>{blocked ? "Starting the model now could freeze it, so your message is still below, unsent. " : "Kera may be slow. "}{load.apps.length ? `Closing ${names(load.apps.slice(0, 2).map((a) => a.name))} would help most.` : "Close apps you don't need."}</p>
    {!!load.apps.length && <ul>{load.apps.map((a) => <li key={a.name}><span>{a.name}</span><span>about {a.gb.toFixed(1)} GB</span></li>)}</ul>}
    <div>{blocked ? <><button className="primary" onClick={onRetry}>Try again</button><button className="link" onClick={onForce}>Send anyway</button></> : <button className="link" onClick={onHide}>Hide</button>}</div>
  </div>;
}
