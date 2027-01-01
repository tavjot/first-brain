// Music for the naughty mode: a beat of its own, a song from this computer, or whatever plays in the room.
// It never starts by itself, nothing of it is kept, and nothing you play or say leaves the page.
import { ear } from './beats.js';
import { set, toast, ui } from './data.js';

const BPM = 98;
const BARS = 8;
const LOUD = 0.5;
let ctx = null;
let playing = null; // { from, stop, read, start }
let own = null; // the beat, once it is made
let turn = 0; // only the last click counts

const wake = async () => {
  ctx ??= new AudioContext({ latencyHint: 'playback' });
  if (ctx.state !== 'running') await ctx.resume();
  return ctx;
};
export function hush() {
  turn++;
  playing?.stop();
  playing = null;
  if (ui.music) set({ music: null });
}
const begin = (from, more, name) => {
  playing?.stop();
  playing = { from, ...more };
  set({ music: { from, name } });
};
/** A piece of sound, round and round. */
function loop(buffer) {
  const [source, gain] = [ctx.createBufferSource(), ctx.createGain()];
  Object.assign(source, { buffer, loop: true });
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(LOUD, ctx.currentTime + 0.06);
  source.connect(gain).connect(ctx.destination);
  const start = ctx.currentTime + 0.02;
  source.start(start);
  return { source, start, stop: () => { gain.gain.cancelScheduledValues(ctx.currentTime); gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05); source.stop(ctx.currentTime + 0.4); } };
}
/** Listens to it and finds the beat. */
function hears(node) {
  const a = ctx.createAnalyser();
  Object.assign(a, { fftSize: 1024, smoothingTimeConstant: 0 });
  node.connect(a);
  const [bins, wave] = [new Float32Array(a.frequencyBinCount), new Float32Array(a.fftSize)];
  const hear = ear(ctx.sampleRate, a.fftSize);
  return () => {
    a.getFloatFrequencyData(bins);
    a.getFloatTimeDomainData(wave);
    return hear(ctx.currentTime, bins, wave);
  };
}

/** So that the beat is there at once when you want it. */
export const ready = () => { own ??= make(); };
const failed = (text) => toast(text, { bad: true });
export async function playBeat() {
  const mine = ++turn;
  await wake();
  own ??= make();
  const buffer = await own;
  if (mine !== turn) return;
  begin('beat', loop(buffer));
}
export async function playSong(file) {
  const mine = ++turn;
  await wake();
  const buffer = await file.arrayBuffer().then((x) => ctx.decodeAudioData(x)).catch(() => null);
  if (mine !== turn) return;
  if (!buffer) return failed(`This browser cannot play “${file.name}”. An MP3, M4A or WAV file works.`);
  const it = loop(buffer);
  begin('song', { ...it, read: hears(it.source) }, file.name.replace(/\.\w+$/, ''));
}
export async function listen() {
  const mine = ++turn;
  await wake();
  if (!navigator.mediaDevices) return failed('This browser gives a page the microphone only at a localhost or https address. Open the board with its usual link.');
  let why = '';
  // All that makes a voice clearer takes the music away, so it is off.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true } }).catch((error) => { why = error.name; });
  const stop = () => stream?.getTracks().forEach((t) => t.stop());
  if (mine !== turn) return stop();
  if (!stream) return failed(why === 'NotFoundError' ? 'This computer has no microphone the browser can use.' : 'The microphone is blocked for the board. Allow it with the sign next to the address at the top, then click Listen again.');
  const [track] = stream.getAudioTracks();
  track.onended = () => mine === turn && hush();
  const source = ctx.createMediaStreamSource(stream);
  begin('room', { stop: () => { source.disconnect(); stop(); }, source, read: hears(source) }, track.label.replace(/^Default - |\s*\((Built-in|[\da-f]{4}:[\da-f]{4})\)$/gi, ''));
}

/** What to tell you while it listens. level: how loud it is, from 0 to 1. */
export function hearing() {
  if (playing?.from !== 'room') return null;
  const { heard } = playing;
  const level = heard ? Math.min(1, Math.max(0, (Math.log10(heard.loud + 1e-7) + 3.6) / 2.6)) : 0;
  if (!heard || heard.since < 1.5) return { is: 'start', level };
  // A microphone that is shut for the browser gives nothing at all. A quiet room always makes a little noise.
  playing.dead = heard.silent ? playing.dead ?? heard.since : null;
  if (playing.dead !== null && heard.since - playing.dead > 2) return { is: 'dead', level: 0 };
  return { is: heard.music ? 'music' : heard.sounds ? 'sound' : 'quiet', level };
}

// ---- what everybody dances to ----
const STILL = { on: false, wait: false, beat: 0, hit: 0 };
let seen = { at: -1, ...STILL };
/** on: there is a beat right now. beat: how many there were, with fractions. hit: 1 on the beat, and then less and less. */
export function pulse() {
  if (!playing) return STILL;
  const at = performance.now();
  if (at - seen.at < 6) return seen;
  if (playing.from === 'beat') {
    // What you hear is a little later than what is being made.
    const t = Math.max(0, ctx.currentTime - playing.start - (ctx.outputLatency || 0));
    const beat = (t * BPM) / 60;
    return (seen = { at, on: true, wait: false, beat, hit: Math.exp(-(beat % 1) * 4.5) });
  }
  const { beat, music, sounds, loud } = (playing.heard = playing.read());
  // Your song counts at once. In the room he waits until he hears a beat, and does not dance to talking.
  const on = playing.from === 'song' ? sounds : music;
  return (seen = { at, on, wait: !on, beat, hit: on ? Math.exp(-(beat % 1) * 4.5) * Math.min(1, 0.6 + loud * 3) : 0 });
}

// ---- the beat ----
/** Eight bars, made here from plain waves and noise. */
export async function make(rate = 44100) {
  const B = 60 / BPM;
  const long = BARS * 4 * B;
  const c = new OfflineAudioContext(2, Math.ceil((long + 2) * rate), rate);
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);
  const out = c.createDynamicsCompressor();
  Object.assign(out.threshold, { value: -16 }); Object.assign(out.ratio, { value: 3.5 }); Object.assign(out.attack, { value: 0.004 }); Object.assign(out.release, { value: 0.16 });
  // The loudest moments become round instead of hard.
  const [push, round] = [c.createGain(), c.createWaveShaper()];
  push.gain.value = 1.5;
  round.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh(1.3 * (i / 512 - 1)));
  round.oversample = '2x';
  out.connect(push).connect(round).connect(c.destination);
  const bus = (level, to = out) => { const g = c.createGain(); g.gain.value = level; g.connect(to); return g; };
  const [drums, low, keys, bells] = [bus(0.92), bus(0.5), bus(0.5), bus(0.34)];
  // An echo, three sixteenths later
  const [echo, again, soft] = [c.createDelay(2), c.createGain(), c.createBiquadFilter()];
  echo.delayTime.value = B * 0.75; again.gain.value = 0.34; Object.assign(soft, { type: 'lowpass' }); soft.frequency.value = 2600;
  echo.connect(soft).connect(again).connect(echo); soft.connect(bus(0.5));
  keys.connect(echo); bells.connect(echo);

  const hiss = c.createBuffer(1, rate, rate);
  { const d = hiss.getChannelData(0); let seed = 9; for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 2147483647) * 2 - 1; } }
  // The second and fourth sixteenth come a little late: that is the swing.
  const time = (beat) => { const s = beat * 4; const odd = Math.round(s) % 2 === 1; return (beat + (odd ? 0.04 : 0)) * B; };
  const shape = (t, peak, fall, to, rise = 0.002) => { const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + rise + fall); g.connect(to); return g; };
  const wave = (type, f, t, len, to, cents = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = cents; o.connect(to); o.start(t); o.stop(t + len); return o; };
  const noise = (t, len, type, f, q, to) => { const [n, b] = [c.createBufferSource(), c.createBiquadFilter()]; n.buffer = hiss; b.type = type; b.frequency.value = f; b.Q.value = q; n.connect(b).connect(to); n.start(t, (t * 7.3) % 0.5, len); };
  const side = (x, to) => { const p = c.createStereoPanner(); p.pan.value = x; p.connect(to); return p; };

  const kick = (b, v = 1) => { const t = time(b); const o = wave('sine', 150, t, 0.5, shape(t, v, 0.34, drums)); o.frequency.exponentialRampToValueAtTime(49, t + 0.085); noise(t, 0.02, 'lowpass', 3000, 0.7, shape(t, 0.35 * v, 0.012, drums)); };
  const clap = (b, v = 1) => { const t = time(b); for (const late of [0, 0.011, 0.023]) noise(t + late, 0.1, 'bandpass', 1700, 0.8, shape(t + late, 1.05 * v, late === 0.023 ? 0.17 : 0.012, drums)); noise(t, 0.2, 'highpass', 5200, 0.6, shape(t, 0.3 * v, 0.12, drums)); wave('triangle', 196, t, 0.12, shape(t, 0.3 * v, 0.08, drums)); };
  const hat = (b, v = 1, open = false) => { const t = time(b); noise(t, open ? 0.3 : 0.08, 'highpass', 7000, 0.7, shape(t, 0.42 * v, open ? 0.19 : 0.035, side(0.18, drums))); };
  const bass = (b, n, len, v = 1) => { const t = time(b); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 5; f.frequency.setValueAtTime(950 * v, t); f.frequency.exponentialRampToValueAtTime(190, t + 0.18); f.connect(shape(t, 0.8 * v, len * B, low, 0.006)); wave('sawtooth', hz(n), t, len * B + 0.05, f); wave('sine', hz(n), t, len * B + 0.05, shape(t, 0.75 * v, len * B, low, 0.006)); };
  const stab = (b, notes, v = 1, len = 0.42) => { const t = time(b); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(3400 * v, t); f.frequency.exponentialRampToValueAtTime(620, t + len * B); const g = shape(t, 0.5 * v, len * B, keys, 0.004); f.connect(g); notes.forEach((n, i) => { for (const x of [-7, 7]) wave('sawtooth', hz(n), t, len * B + 0.05, side(x > 0 ? 0.35 : -0.35, f), x + i); }); };
  // A soft bed under all of it
  const bed = (b, notes, len) => { const t = time(b); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1250, t + (len * B) / 2); f.frequency.linearRampToValueAtTime(700, t + len * B); const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045, t + 0.12); g.gain.setValueAtTime(0.045, t + len * B - 0.1); g.gain.linearRampToValueAtTime(0.0001, t + len * B + 0.12); f.connect(g).connect(keys); for (const n of notes) for (const x of [-9, 8]) wave('triangle', hz(n), t, len * B + 0.2, side(x > 0 ? 0.6 : -0.6, f), x); };
  const bell = (b, n, v = 1) => { const t = time(b); const g = shape(t, v, 0.9, side(-0.22, bells), 0.003); const o = wave('sine', hz(n), t, 1, g); const [m, much] = [c.createOscillator(), c.createGain()]; m.frequency.value = hz(n) * 3; much.gain.setValueAtTime(hz(n) * 1.6, t); much.gain.exponentialRampToValueAtTime(1, t + 0.35); m.connect(much).connect(o.frequency); m.start(t); m.stop(t + 1); };

  // Two bars each: a warm minor, up a fourth, down to the sixth, and the one that wants to go home.
  const CHORDS = [[50, [65, 69, 72, 76]], [43, [65, 69, 71, 76]], [46, [65, 69, 72, 74]], [45, [64, 67, 70, 73]]];
  for (let bar = 0; bar < BARS; bar++) {
    const o = bar * 4;
    const last = bar % 4 === 3;
    const [root, chord] = CHORDS[bar % 4];
    bed(o, [...chord, chord[0] - 12], 4);
    for (const b of bar % 2 ? [0, 1.75, 2, 3.5] : [0, 1.5, 2]) kick(o + b, Number.isInteger(b) ? 1 : 0.72);
    for (const b of [1, 3]) { clap(o + b); kick(o + b, 0.55); }
    if (last) for (const b of [3.5, 3.75]) clap(o + b, 0.5);
    for (let i = 0; i < 16; i++) if (i % 4 !== 2) hat(o + i / 4, [1, 0.42, 0, 0.5][i % 4]);
    for (let i = 0; i < 4; i++) hat(o + i + 0.5, 0.75, true);
    for (const [b, up, len, v] of [[0, 0, 0.55, 1], [0.75, 0, 0.2, 0.7], [1.5, 12, 0.3, 0.8], [1.75, 10, 0.2, 0.6], [2.5, 0, 0.4, 0.95], [3.25, 7, 0.22, 0.7], [3.5, 12, 0.3, 0.8]]) bass(o + b, root - 12 + up, len, v);
    for (const [b, v, len] of bar % 2 ? [[0.5, 0.9, 0.3], [1.25, 0.7, 0.25], [2.75, 1, 0.6]] : [[0, 1, 0.7], [1.5, 0.8, 0.28], [2.5, 0.9, 0.3]]) stab(o + b, chord, v, len);
  }
  // A small answer from the bells in the second half
  for (const [b, n, v] of [[16.5, 81, 0.8], [17, 84, 0.9], [17.75, 86, 1], [19, 84, 0.7], [20.5, 81, 0.8], [21, 79, 0.8], [21.75, 81, 1], [24.5, 81, 0.8], [25, 84, 0.9], [25.75, 88, 1], [27, 86, 0.8], [28.5, 85, 0.9], [29.25, 82, 0.8], [30, 79, 0.9], [30.75, 76, 0.7]]) bell(b, n, v);

  const all = await c.startRendering();
  // What still sounds at the end goes on over the beginning, so that you do not hear where it starts again.
  const n = Math.round(long * rate);
  const done = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: rate });
  let top = 0;
  for (const ch of [0, 1]) { const [a, d] = [all.getChannelData(ch), done.getChannelData(ch)]; for (let i = 0; i < n; i++) { d[i] = a[i] + (a[n + i] ?? 0); top = Math.max(top, Math.abs(d[i])); } }
  for (const ch of [0, 1]) { const d = done.getChannelData(ch); for (let i = 0; i < n; i++) d[i] *= 0.86 / top; }
  return done;
}
