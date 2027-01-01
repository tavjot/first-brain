// Listening to what plays in the room. The sounds are made here: a drum kit and chords, as they come out of a phone on
// the other side of the table, and what is not music at all.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ear } from '../public/js/beats.js';

const RATE = 16000;
const SIZE = 512;
let seed = 1;
const some = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const noise = () => some() * 2 - 1;

/** A phone has no deep tones. */
function small(x) {
  for (let pass = 0; pass < 3; pass++) {
    let [was, out] = [0, 0];
    for (let i = 0; i < x.length; i++) { const v = x[i]; out = 0.86 * (out + v - was); was = v; x[i] = out; }
  }
  return x;
}
/** How loud it is at the microphone, with the noise of the room on top. */
function at(level, x) {
  let sum = 0;
  for (const v of x) sum += v * v;
  const by = level / Math.sqrt(sum / x.length || 1);
  return x.map((v) => v * by + noise() * 0.0009);
}
function band(bpm, long) {
  const x = new Float32Array(long * RATE);
  const hit = (t, len, make) => { const from = Math.floor(t * RATE); for (let i = 0; i < len * RATE && from + i < x.length; i++) x[from + i] += make(i / RATE); };
  const beat = 60 / bpm;
  for (let n = 0; n * beat < long; n++) {
    const t = n * beat;
    if (n % 2 === 0) hit(t, 0.25, (s) => 1.2 * Math.sin(2 * Math.PI * (55 * s + 4 * (1 - Math.exp(-s * 30)))) * Math.exp(-s * 14) + 0.3 * noise() * Math.exp(-s * 180));
    else hit(t, 0.2, (s) => 0.6 * noise() * Math.exp(-s * 24));
    for (const off of [0, 0.5]) hit(t + off * beat, 0.05, (s) => 0.16 * noise() * Math.exp(-s * 90));
    const root = [220, 196, 174.6, 196][Math.floor(n / 4) % 4];
    hit(t, beat, (s) => [1, 1.26, 1.5, 2].reduce((a, m) => a + 0.06 * Math.sin(2 * Math.PI * root * m * s), 0));
  }
  return x;
}
/** Words: a voice that goes up and down, with a pause here and there. */
function words(long) {
  const x = new Float32Array(long * RATE);
  for (let t = 0.2; t < long - 1; ) {
    const [len, pitch, tone] = [0.08 + some() * 0.2, 110 + some() * 60, 400 + some() * 1600];
    for (let i = 0; i < len * RATE; i++) { const s = i / RATE; x[Math.floor(t * RATE) + i] += Math.sin(Math.PI * (s / len)) * (Math.sin(2 * Math.PI * pitch * s) + 0.5 * Math.sin(2 * Math.PI * tone * s) + 0.1 * noise()); }
    t += len + some() * 0.12 + (some() < 0.16 ? 0.3 + some() * 0.8 : 0);
  }
  return x;
}
/** Decibels for every tone, as a browser gives them. */
function tones(wave) {
  const [re, im] = [Float64Array.from(wave, (v, i) => v * (0.42 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE) + 0.08 * Math.cos((4 * Math.PI * i) / SIZE))), new Float64Array(SIZE)];
  for (let i = 1, j = 0; i < SIZE; i++) { let b = SIZE >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) [re[i], re[j]] = [re[j], re[i]]; }
  for (let l = 2; l <= SIZE; l <<= 1) for (let i = 0; i < SIZE; i += l) for (let k = 0; k < l / 2; k++) {
    const [c, s, p, q] = [Math.cos((2 * Math.PI * k) / l), -Math.sin((2 * Math.PI * k) / l), i + k, i + k + l / 2];
    const [x, y] = [re[q] * c - im[q] * s, re[q] * s + im[q] * c];
    re[q] = re[p] - x; im[q] = im[p] - y; re[p] += x; im[p] += y;
  }
  return Float32Array.from({ length: SIZE / 2 }, (_, i) => 20 * Math.log10(Math.hypot(re[i], im[i]) / SIZE + 1e-12));
}
function listen(x) {
  const hear = ear(RATE, SIZE);
  const out = [];
  for (let t = SIZE / RATE; t * RATE < x.length; t += 0.02 + some() * 0.01) { const wave = x.subarray(Math.floor(t * RATE) - SIZE, Math.floor(t * RATE)); out.push({ t, ...hear(t, tones(wave), wave) }); }
  return out;
}
const share = (list, is) => list.filter(is).length / list.length;

test('it hears the beat of a phone across the table, whatever the tempo', () => {
  for (const bpm of [84, 100, 126]) for (const level of [0.02, 0.005]) {
    const heard = listen(at(level, small(band(bpm, 20))));
    const first = heard.find((x) => x.music)?.t ?? Infinity;
    assert.ok(first < 11, `${bpm} at ${level}: music after ${first} seconds`);
    const later = heard.filter((x) => x.t > 12);
    assert.ok(share(later, (x) => x.music) > 0.9, `${bpm} at ${level}: and it stays`);
    const tempo = later.map((x) => 60 / x.period).sort((a, b) => a - b)[Math.floor(later.length / 2)];
    assert.ok(Math.abs(tempo - bpm) < 2, `${bpm} at ${level}: it counts ${tempo.toFixed(1)}`);
  }
});

test('a quiet room is quiet, and words are not music', () => {
  const room = listen(at(0, new Float32Array(20 * RATE))).filter((x) => x.t > 2);
  assert.equal(share(room, (x) => x.music), 0);
  assert.ok(share(room, (x) => x.sounds) < 0.1, 'nothing plays');
  const talk = listen(at(0.02, words(24)));
  assert.ok(share(talk, (x) => x.sounds) > 0.7, 'it hears them');
  assert.ok(share(talk, (x) => x.music) < 0.1, 'but nobody dances to them');
});

test('a microphone that gives nothing at all is noticed', () => {
  const heard = listen(new Float32Array(4 * RATE));
  assert.equal(share(heard, (x) => x.silent && !x.sounds && !x.music), 1);
});
