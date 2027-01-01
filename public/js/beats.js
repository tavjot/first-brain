// Finds the beat in music it does not know: how fast it is, and when the next one comes.
// ear() listens, beats() counts. push() gets how much louder it just got, as often as there is a new picture.
const STEP = 0.01; // the past is kept in steps of ten milliseconds
const N = 700; // seven seconds of it
const [FAST, SLOW] = [40, 80]; // steps from beat to beat: 150 to 75 a minute
const HIGH = 0.8; // how much the other tones count next to the low ones
// The bands it listens in, in Hertz. A phone on the table has no deep tones at all, and across a room the highest are
// gone too. So every band counts for itself, and only as much as it stands out from the noise of the room.
const BANDS = [40, 90, 180, 320, 560, 1000, 1800, 3200, 5600, 10000];
const AGE = 6; // seconds after which a loud moment is forgotten

/**
 * What the microphone hears, or a song. rate: samples a second. size: how many of them each look takes in.
 * Returns hear(t, bins, wave): bins as decibels for every tone, wave as it is. It says { beat, sure, music, sounds, loud }.
 */
export function ear(rate, size) {
  const one = rate / size;
  // Some microphones, such as the ones in earphones, give nothing above 8000.
  const edges = BANDS.filter((f, i) => !i || BANDS[i - 1] < rate * 0.4).map((f) => Math.min(size / 2, Math.max(1, Math.round(f / one))));
  const bands = edges.slice(1).map((to, i) => ({ from: edges[i], to: Math.max(to, edges[i] + 1), top: 0, high: 0, low: Infinity, soft: 0, was: 0 }));
  const count = beats();
  let [time, began, still, heard, music] = [null, 0, 0, -9, false];
  return (t, bins, wave) => {
    let loud = 0;
    for (const v of wave) loud += v * v;
    loud = Math.sqrt(loud / wave.length);
    time ??= began = still = t;
    // Until the microphone is awake there is nothing at all, then it fades in. That says nothing about the room.
    const silent = loud < 1e-6;
    if (silent) still = t;
    const waking = t - still < 0.4;
    const dt = Math.min(0.1, Math.max(0.001, t - time));
    time = t;
    const ups = bands.map((b) => {
      let v = 0;
      for (let k = b.from; k < b.to; k++) v += 10 ** (Math.max(-160, bins[k]) / 10);
      v = Math.sqrt(v / (b.to - b.from)) + 1e-9;
      b.soft = waking ? v : b.soft + (v - b.soft) * (1 - Math.exp(-dt / 0.15));
      // The quietest it was lately is the room, the loudest is what plays.
      if (!waking) b.low = Math.min(b.low * Math.exp(dt / 9), b.soft);
      b.high = waking ? 0 : Math.max(b.soft, b.high * Math.exp(-dt / AGE));
      b.top = Math.max(v, b.top * Math.exp(-dt / AGE));
      const clear = Math.min(1, Math.max(0, Math.log2(b.high / b.low) - 0.9) / 1.2);
      const x = Math.log2(1 + (15 * v) / b.top) / 4;
      const up = Math.max(0, x - b.was);
      b.was = x > b.was ? x : b.was + (x - b.was) * (1 - Math.exp(-dt / 0.05));
      return { up, clear };
    });
    const sum = (list) => { let [s, w] = [0, 0.6]; for (const { up, clear } of list) { s += up * clear; w += clear; } return s / w; };
    // The deepest bands that can be heard tell where the beat is.
    const deep = ups.filter((u) => u.clear > 0.35).slice(0, 3);
    const clear = ups.reduce((a, u) => a + u.clear, 0) / ups.length;
    if (clear > 0.11 && !waking) heard = t;
    const sounds = t - heard < 1.5;
    const found = count.push(t, sum(deep), sum(ups));
    // Talking has a beat now and then, but never for long. Music keeps its tempo.
    music = sounds && (found.trust > (music ? 0.18 : 0.26) || found.sure > 0.6);
    return { ...found, music, sounds, loud, clear, silent, since: t - began };
  };
}

export function beats() {
  const [lows, all] = [new Float32Array(N), new Float32Array(N)]; // how much louder it got at each step
  let [step, last] = [null, [0, 0]];
  let [period, sure, count, ahead] = [0.6, 0, 0, 0]; // ahead: by how much the count should be moved, in beats
  let [time, look, zero, trust] = [0, 0, 0, 0]; // zero: its first step. trust: how sure it was lately, while the tempo stayed the same
  const at = (list, i) => list[(((step - i) % N) + N) % N];
  const near = (list, i) => { const n = Math.round(i); return at(list, n) + 0.6 * (at(list, n + 1) + at(list, Math.max(0, n - 1))); };

  /** The tempo that fits, and where in it the hits are. */
  function find(t) {
    const n = Math.min(N, step - zero); // as much as there is already
    let [mean, power] = [0, 0];
    for (let i = 0; i < n; i++) mean += at(all, i) / n;
    for (let i = 0; i < n; i++) power += (at(all, i) - mean) ** 2;
    if (n < 250 || power < 1e-5) return void ([sure, trust] = [sure * 0.4, trust * 0.7]);
    const known = new Map();
    const like = (lag) => {
      if (known.has(lag)) return known.get(lag);
      let s = 0;
      for (let i = 0; i + lag < n; i++) s += (at(all, i) - mean) * (at(all, i + lag) - mean);
      s = lag < n * 0.8 ? (s / power) * (n / (n - lag)) : 0;
      known.set(lag, s);
      return s;
    };
    const top = (lag, wide) => { let v = -1; for (let i = Math.round(lag) - wide; i <= Math.round(lag) + wide; i++) v = Math.max(v, like(i)); return v; };
    // What fits also fits after two beats and after a whole bar. Most music for dancing has about a hundred a minute.
    const score = (lag) => (top(lag, 1) + 0.7 * top(2 * lag, 1) + 0.9 * top(4 * lag, 2)) * Math.exp(-0.5 * (Math.log2(lag / 58) / 0.8) ** 2);
    let [best, most] = [0, 0];
    for (let lag = FAST; lag <= SLOW; lag += 0.5) { const s = score(lag); if (s > most) [best, most] = [lag, s]; }
    sure += (Math.min(1, most / 1.6) - sure) * 0.5;
    if (!best) return;
    // It keeps the tempo it has, unless another one is clearly better.
    const now = period / STEP;
    if (sure > 0.3 && score(now) > most * 0.86) best = now;
    // A bar away the same step is four times as exact.
    let [bar, much] = [4 * best, -1];
    for (let lag = Math.round(4 * best) - 5; lag <= 4 * best + 5; lag++) if (like(lag) > much) [bar, much] = [lag, like(lag)];
    const [a, b] = [like(bar - 1), like(bar + 1)];
    // Between two steps, where the top of the curve is
    const bend = a + b - 2 * much;
    const found = ((bar + (bend < -1e-6 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - b)) / bend)) : 0)) * STEP) / 4;
    const same = Math.abs(found - period) < 0.03;
    trust += ((Math.abs(found - period) < 0.02 * period ? sure : 0) - trust) * 0.2;
    period = same ? period + (found - period) * 0.5 : found;
    // The deep hits say where the beat is, the others help.
    const wide = period / STEP;
    const hits = (o) => { let s = 0; for (let k = 0; o + k * wide < N - 2; k++) s += (near(lows, o + k * wide) + HIGH * near(all, o + k * wide)) * 0.94 ** k; return s; };
    let [off, strong] = [0, -1];
    for (let o = 0; o < wide; o++) { const s = hits(o); if (s > strong) [off, strong] = [o, s]; }
    const rest = t / STEP - step;
    const mine = (((((count + ahead) % 1) * wide - rest) % wide) + wide) % wide;
    if (same) { let [o1, s1] = [mine, -1]; for (let o = mine - 4; o <= mine + 4; o++) { const s = hits((o + wide) % wide); if (s > s1) [o1, s1] = [(o + wide) % wide, s]; } if (s1 > strong * 0.8) off = o1; }
    const wrong = (off + rest) / wide - (count % 1);
    ahead = wrong - Math.round(wrong);
  }

  return {
    /** low: how much louder the deep tones got since the last time, all: everything together. */
    push(t, low, all_) {
      const dt = Math.min(0.1, Math.max(0, t - time));
      time = t;
      const now = Math.floor(t / STEP);
      if (step === null || now - step > N) { lows.fill(0); all.fill(0); step = zero = now; }
      const from = last;
      last = [low, low * 0.5 + HIGH * all_];
      for (let i = step + 1; i <= now; i++) { const u = (i - step) / (now - step); lows[i % N] = from[0] + (last[0] - from[0]) * u; all[i % N] = from[1] + (last[1] - from[1]) * u; }
      step = Math.max(step, now);
      if (t - look > 0.5) { look = t; find(t); }
      const move = ahead * (1 - Math.exp(-dt * 5));
      ahead -= move;
      count += Math.max(0, dt / period + move);
      return { beat: count, period, sure, trust };
    },
  };
}
