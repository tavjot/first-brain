import assert from 'node:assert/strict';
import { test } from 'node:test';
import { across, along, bounds, down, downward, nook, relax, sideways, thread, unfold } from '../public/js/flow.js';

// A made-up project: folders with so many chats, and chats without a folder. Sizes like the real bubbles.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const chat = (id) => ({ id, w: 180 + Math.round(rand() * 200), h: [30, 62, 72, 118][Math.floor(rand() * 4)] });
function project(name, folders, bare) {
  const root = { id: name, w: 150, h: 64 };
  const groups = folders.map((n, i) => ({ id: `${name}/${i}`, w: 60, h: 28, kids: Array.from({ length: n }, (_, k) => chat(`${name}/${i}/${k}`)) }));
  if (bare) groups.push({ id: `${name}/bare`, w: 0, h: 0, bare: true, kids: Array.from({ length: bare }, (_, k) => chat(`${name}/bare/${k}`)) });
  return [root, groups];
}
const solid = (map) => [...map.values()].filter((n) => n.w && !n.bare);
const clash = (list, gap = 0) => list.flatMap((a, i) => list.slice(i + 1).filter((b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + gap - 0.01 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + gap - 0.01).map((b) => `${a.id}+${b.id}`));
const SHAPES = [[[], 1], [[], 2], [[], 7], [[1], 0], [[3, 2, 7], 3], [[6, 6], 0], [[1, 1, 1, 1], 1], [[12], 9]];

test('no bubble lies on another one, in any shape', () => {
  for (const [folders, bare] of SHAPES) {
    const [root, groups] = project('p', folders, bare);
    const many = 1 + folders.length + folders.reduce((n, x) => n + x, 0) + bare;
    for (const [name, map] of Object.entries({ across: across(root, groups), phone: down(root, groups) })) {
      assert.equal(solid(map).length, many, `${name} ${folders}/${bare}: everybody has a place`);
      assert.deepEqual(clash(solid(map)), [], `${name} ${folders}/${bare}`);
    }
  }
});

test('a project flows away from its name, on a phone it only ever flows down', () => {
  const [root, groups] = project('p', [3, 2, 7], 3);
  const a = across(root, groups);
  for (const g of groups) for (const k of g.kids) assert.ok(a.get(k.id).x - k.w / 2 > (g.bare ? root.w / 2 : a.get(g.id).x + g.w / 2), 'a chat is behind its folder');
  const d = down(root, groups);
  for (const g of groups) for (const k of g.kids) assert.ok(d.get(k.id).y - k.h / 2 > d.get(g.id).y, 'a chat is below its folder');
  assert.ok(groups.every((g) => d.get(g.id).y > d.get('p').y + root.h / 2));
});

// Three projects next to and below each other, the way the map hands them over.
function world() {
  const at = [[0, 0], [1500, 60], [200, 1000]];
  return ['a', 'b', 'c'].flatMap((name, i) => {
    const [root, groups] = project(name, [3, 2], 2);
    const map = across(root, groups);
    return [root, ...groups.flatMap((g) => [g, ...g.kids.map((k) => ({ ...k, up: g.bare ? name : g.id }))])].filter((n) => n.w && !n.bare)
      .map((n) => ({ id: n.id, w: n.w, h: n.h, block: name, up: n.up ?? (n.id === name ? null : name), x: map.get(n.id).x + at[i][0], y: map.get(n.id).y + at[i][1] }));
  });
}

test('what blows up gets its room: nobody is covered, and it stays in the window', () => {
  const list = world();
  assert.deepEqual(clash(list), [], 'before');
  const box = bounds(list);
  const see = { l: box.x, t: box.y, r: box.x + box.w, b: box.y + box.h };
  for (const n of list) {
    const out = unfold(list, n.id, { w: 640, h: 520 }, see);
    assert.equal(out.size, list.length, 'everybody is still there');
    assert.deepEqual(clash([...out.values()]), [], n.id);
    const big = out.get(n.id);
    assert.deepEqual([big.w, big.h], [640, 520]);
    assert.ok(big.x - 320 >= see.l - 0.1 && big.x + 320 <= see.r + 0.1 && big.y - 260 >= see.t - 0.1 && big.y + 260 <= see.b + 0.1, `${n.id} is all in the window`);
  }
});

test('other projects make room in one piece', () => {
  const list = world();
  const box = bounds(list);
  const out = unfold(list, 'a/0/0', { w: 900, h: 700 }, { l: box.x, t: box.y, r: box.x + box.w, b: box.y + box.h });
  for (const name of ['b', 'c']) {
    const ways = list.filter((n) => n.block === name).map((n) => [out.get(n.id).x - n.x, out.get(n.id).y - n.y].map(Math.round).join());
    assert.equal(new Set(ways).size, 1, name);
  }
  assert.ok(list.every((n) => n.w !== 900), 'the places at rest are not touched, so everybody finds the way back');
});

test('what you move stays, and the others give way', () => {
  const list = [{ id: 'a', x: 0, y: 0, w: 200, h: 60 }, { id: 'b', x: 10, y: 20, w: 200, h: 60 }, { id: 'c', x: 10, y: 90, w: 200, h: 60 }, { id: 'far', x: 900, y: 0, w: 200, h: 60 }];
  const out = new Map(relax(list, new Set(['a']), 10).map((n) => [n.id, n]));
  assert.deepEqual([out.get('a').x, out.get('a').y], [0, 0]);
  assert.deepEqual([out.get('far').x, out.get('far').y], [900, 0]);
  assert.deepEqual(clash([...out.values()], 9), []);
});

test('an idea finds a free place near its goal, off the bubbles and off the strings', () => {
  const [root, groups] = project('p', [3, 2, 7], 3);
  const map = across(root, groups);
  const all = solid(map);
  const points = groups.filter((g) => !g.bare).flatMap((g) => [along(sideways(map.get('p'), map.get(g.id))), ...g.kids.map((k) => along(sideways(map.get(g.id), map.get(k.id))))]).flat();
  const me = { w: 212, h: 80 };
  const box = bounds(all);
  const full = Math.max(box.w / 1600, box.h / 900);
  const at = nook(me, all, points, [0, 0], [1600, 900], { full });
  assert.deepEqual(clash([...all, { ...me, ...at, id: 'idea' }], 20).filter((x) => x.includes('idea')), []);
  assert.ok(points.every(([x, y]) => Math.abs(x - at.x) > me.w / 2 || Math.abs(y - at.y) > me.h / 2));
  const now = bounds([...all, { ...me, ...at }]);
  assert.ok(Math.max(now.w / 1600, now.h / 900) <= full + 0.001, 'nothing gets smaller because of it');
  assert.ok(nook(me, all, points, [0, 0], [390, 1e6], { below: true }).y - me.h / 2 >= box.y + box.h, 'on a phone it goes below');
});

test('every string starts and ends at the edge of its bubbles', () => {
  const [a, b] = [{ x: 0, y: 0, w: 100, h: 40 }, { x: 400, y: 200, w: 200, h: 60 }];
  assert.deepEqual([sideways(a, b)[0], sideways(a, b)[6]], [[50, 0], [300, 200]]);
  assert.deepEqual([downward(a, b)[0], downward(a, b)[6]], [[0, 20], [400, 170]]);
  for (const f of [sideways, downward, thread]) assert.equal(f(a, b).length, 7);
  // One above the other: around the outside, away from the stem.
  const [c, d, stem] = [{ x: 400, y: 0, w: 200, h: 60 }, { x: 420, y: 300, w: 240, h: 60 }, { x: 0, y: 100 }];
  assert.ok(along(thread(c, d, stem)).every(([x]) => x >= 500), 'outside');
  assert.ok(along(thread(c, d, { x: 900, y: 0 })).every(([x]) => x <= 300), 'the other outside');
});
