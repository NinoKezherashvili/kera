/** Two short beeps, made on the spot, so there's no sound file to load. */
export function beep() {
  const ctx = new AudioContext();
  for (const start of [0, 0.22]) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + 0.05 + start;
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 0.18);
  }
  setTimeout(() => void ctx.close(), 1000);
}
