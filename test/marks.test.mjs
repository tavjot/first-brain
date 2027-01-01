// Small pieces of the map that are easy to get wrong: when a chat comes back, and what fits into a bubble.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cursorOf, edgeAt, formOf, tile } from '../public/js/forms.js';
import { snoozeTimes, untilWhen } from '../public/js/snooze.js';

const names = (now) => snoozeTimes(now).map((t) => t.name);

test('the times to snooze are the ones T3 offers', () => {
  const noon = new Date(2026, 11, 22, 12, 0); // a Tuesday
  assert.deepEqual(names(noon), ['In 1 hour', 'In 3 hours', 'This evening', 'Tomorrow', 'Next week', 'Until I wake it']);
  const [hour, , evening, tomorrow, week, forever] = snoozeTimes(noon).map((t) => t.until);
  assert.equal(Date.parse(hour) - noon, 3600e3);
  assert.equal(+new Date(evening), +new Date(2026, 11, 22, 18));
  assert.equal(+new Date(tomorrow), +new Date(2026, 11, 23, 9));
  assert.equal(+new Date(week), +new Date(2026, 11, 28, 9));
  assert.equal(forever, '9999-12-31T23:59:59.000Z');
  assert.ok(!names(new Date(2026, 11, 22, 19)).includes('This evening'), 'the evening is over');
  assert.ok(!names(new Date(2026, 11, 27, 12)).includes('Next week'), 'on a Sunday that is tomorrow');
  assert.equal(+new Date(snoozeTimes(new Date(2026, 11, 28, 12)).find((t) => t.name === 'Next week').until), +new Date(2027, 0, 4, 9), 'on a Monday it is the next one');
  assert.match(untilWhen(evening, noon), /^until (6:00 PM|18:00)/);
  assert.match(untilWhen(tomorrow, noon), /^until tomorrow, /);
  assert.equal(untilWhen(forever, noon), 'until you wake it');
});

test('pictures are shown whole, and never leave their bubble', () => {
  for (const ratios of [[0.6], [0.6, 0.6], [2.4, 0.5, 0.8], [0.2, 0.2, 0.2, 0.2]]) for (const [w, h] of [[132, 38], [240, 90], [320, 260], [600, 180], [900, 700], [140, 700]]) {
    const { tall, across, boxes, lines } = formOf([w, h], ratios);
    const long = boxes.reduce((n, b) => n + b[across ? 0 : 1], 8 * Math.max(0, boxes.length - 1));
    const wide = Math.max(0, ...boxes.map((b) => b[across ? 1 : 0]));
    const [bw, bh] = across ? [long, wide] : [wide, long];
    assert.ok(bw <= (tall ? w - 20 : w - 150) && bh <= (tall ? h - 60 : h - 20) || !boxes.length, `${w}x${h}: ${JSON.stringify(boxes)}`);
    assert.ok(lines >= 0 && lines * 20 < h);
  }
  assert.deepEqual(formOf([132, 38], [0.6]), { tall: false, across: true, boxes: [], lines: 0 });
  assert.equal(tile([0.6, 0.6], 560, 260).boxes.length, 2, 'two to compare stand next to each other');
  assert.equal(formOf([420, 330], [0.6]).tall, true);
  assert.equal(formOf([600, 120], [0.6]).tall, false);
});

test('edges and corners of a bubble', () => {
  const at = (x, y) => edgeAt(x, y, 300, 60, 7, 17);
  assert.equal(at(0, 0), null);
  assert.deepEqual(at(148, 0), [1, 0]);
  assert.deepEqual(at(-148, 28), [-1, 1]);
  assert.deepEqual(at(0, 28), [0, 1]);
  assert.equal(at(170, 0), null);
  assert.deepEqual([[1, 0], [0, 1], [1, 1], [-1, 1]].map(cursorOf), ['ew', 'ns', 'nwse', 'nesw']);
});
