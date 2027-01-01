import assert from 'node:assert/strict';
import test from 'node:test';
import { beats } from '../public/js/beats.js';

const dice = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// One bar of drums: when, how loud the low tones are, how loud the high ones.
const BARS = {
  house: [[0, 1, 0.3], [1, 1, 0.8], [2, 1, 0.3], [3, 1, 0.8], [0.5, 0.3, 0.4], [1.5, 0.3, 0.4], [2.5, 0.3, 0.4], [3.5, 0.3, 0.4]],
  pop: [[0, 1, 0.3], [2, 1, 0.3], [2.5, 0.9, 0.2], [1, 0.2, 1], [3, 0.2, 1], [0.5, 0, 0.2], [1.5, 0, 0.2], [3.5, 0, 0.2]],
  hiphop: [[0, 1, 0.3], [0.75, 0.8, 0.1], [2.5, 0.8, 0.2], [1, 0.2, 1], [3, 0.2, 1], [0.5, 0, 0.2], [1.5, 0, 0.2], [2, 0, 0.2], [3.5, 0, 0.2]],
};
/** Listens to it the way a page does: about sixty times a second, a little unevenly. */
function listen(bar, bpm, { long = 16, first = 0.23, noise = 0.01, rate = 60, loud = 1 } = {}) {
  const [b, some, B] = [beats(), dice(5), 60 / bpm];
  const off = [];
  let [out, before, was] = [null, 0, [0, 0]];
  for (let t = 0; t < long; t += (0.7 + 0.6 * some()) / rate) {
    let [low, high] = [noise * some(), noise * some()];
    for (const [when, l, h] of BARS[bar]) {
      const since = (((t - first - when * B) % (4 * B)) + 4 * B) % (4 * B);
      if (t < first + when * B) continue;
      low += l * Math.exp(-since * 11);
      high += h * Math.exp(-since * 24);
    }
    // It is told how much louder it got.
    out = b.push(t, Math.max(0, low - was[0]) * loud, Math.max(0, high - was[1]) * loud);
    was = [low, high];
    assert.ok(out.beat >= before, 'it never counts back');
    before = out.beat;
    if (t > 9) { const d = out.beat - (t - first) / B; off.push(Math.abs(d - Math.round(d))); }
  }
  return { ...out, bpm: 60 / out.period, off: off.sort((x, y) => x - y)[Math.floor(off.length * 0.9)] };
}

for (const [bar, bpm] of [['house', 118], ['house', 128], ['pop', 96], ['pop', 120], ['pop', 138], ['hiphop', 86], ['hiphop', 98]]) {
  test(`it hears ${bpm} beats a minute in ${bar} and stays on them`, () => {
    const got = listen(bar, bpm);
    assert.ok(Math.abs(got.bpm - bpm) < 1.5, `${got.bpm.toFixed(1)} instead of ${bpm}`);
    assert.ok(got.off < 0.1, `off by ${got.off.toFixed(2)} of a beat`);
    assert.ok(got.sure > 0.5, `${got.sure}`);
  });
}

test('also quietly, and when only thirty pictures a second look at it', () => {
  for (const how of [{ rate: 30 }, { loud: 0.004, noise: 0.05 }]) {
    const got = listen('pop', 104, how);
    assert.ok(Math.abs(got.bpm - 104) < 2, `${got.bpm}`);
    assert.ok(got.off < 0.12, `${got.off}`);
  }
});

test('silence and talking are no music', () => {
  const b = beats();
  let got;
  for (let t = 0; t < 8; t += 1 / 60) got = b.push(t, 0, 0);
  assert.ok(got.sure < 0.1 && got.trust < 0.1);
  // Syllables of every length
  const some = dice(11);
  let [next, from, high, was] = [0, 0, 0, [0, 0]];
  let most = 0;
  for (let t = 0; t < 20; t += 1 / 60) {
    if (t > next) { from = t; next = t + 0.09 + some() * 0.7; high = some(); }
    const now = [0.3 * Math.exp(-(t - from) * 9), 0.3 * high * Math.exp(-(t - from) * 5)];
    got = b.push(t, Math.max(0, now[0] - was[0]), Math.max(0, now[1] - was[1]));
    was = now;
    most = Math.max(most, got.sure);
  }
  assert.ok(most < 0.5, `${most}`);
});
