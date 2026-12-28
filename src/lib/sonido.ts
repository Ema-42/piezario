export type Sonido = "toma" | "suelta" | "gira" | "une" | "encaja" | "fin";

let ctx: AudioContext | null = null;

function nota(frec: number, dur: number, vol: number, tipo: OscillatorType = "sine", espera = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + espera, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = tipo;
  o.frequency.setValueAtTime(frec, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function golpe(frec: number, dur: number, vol: number) {
  if (!ctx) return;
  const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b;
  f.type = "bandpass";
  f.frequency.value = frec;
  f.Q.value = 1.2;
  g.gain.value = vol;
  s.connect(f).connect(g).connect(ctx.destination);
  s.start();
}

/** `avance` (0–1) sube un poco el tono conforme se completa el rompecabezas. */
export function sonar(s: Sonido, avance = 0) {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    return;
  }
  if (s === "toma") golpe(1400, 0.05, 0.16);
  if (s === "suelta") golpe(700, 0.06, 0.2);
  if (s === "gira") golpe(2000, 0.04, 0.16);
  if (s === "une") { golpe(1000, 0.05, 0.4); nota(420, 0.12, 0.05, "triangle"); }
  if (s === "encaja") { golpe(850, 0.06, 0.5); nota(392 * Math.pow(2, avance), 0.22, 0.08, "triangle", 0.015); }
  if (s === "fin") [523, 659, 784, 1047, 1319].forEach((f, i) => nota(f, 0.7, 0.09, "triangle", i * 0.11));
}
