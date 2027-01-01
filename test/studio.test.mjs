// The studio: who leads, work that goes from one chat to another, and the places around the middle.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { across, along, around, fan, spoke, unfold } from '../public/js/flow.js';
import { ago, startBoard, until } from './sample.mjs';

let b;
before(async () => {
  b = await startBoard();
  await b.ready();
});
after(() => b.close());

const seats = async () => (await b.state()).studio.seats;
const since = (n) => b.t3.commands.slice(n);

test('one chat has one seat, and a seat can be free again', async () => {
  assert.deepEqual(await seats(), {});
  await b.act('studio.seat', { seat: 'conductor', chat: 'banners' });
  await b.act('studio.seat', { seat: 'design', chat: 'prices' });
  assert.deepEqual(await seats(), { conductor: 'banners', design: 'prices' });
  await b.act('studio.seat', { seat: 'tech', chat: 'prices' });
  assert.deepEqual(await seats(), { conductor: 'banners', tech: 'prices' }, 'it moved');
  await b.act('studio.seat', { seat: 'tech', chat: null });
  assert.deepEqual(await seats(), { conductor: 'banners' });
  assert.equal((await b.act('studio.seat', { seat: 'king', chat: 'prices' })).status, 400);
  assert.equal((await b.act('studio.seat', { seat: 'tech', chat: 'nobody' })).status, 400);
  await until(() => b.saved().studio?.seats.conductor === 'banners', 'it to be saved');
});

test('all five topics are seats, and giving a seat tells nobody', async () => {
  const n = b.t3.commands.length;
  for (const seat of ['ideas', 'money', 'design', 'tech', 'marketing']) {
    assert.equal((await b.act('studio.seat', { seat, chat: 'prices' })).status, 200);
    assert.deepEqual(await seats(), { conductor: 'banners', [seat]: 'prices' });
  }
  await b.act('studio.seat', { seat: 'marketing', chat: null });
  assert.equal((await b.act('studio.tell', { chat: 'banners' })).status, 400, 'there is no such thing any more');
  assert.deepEqual(since(n), []);
});

test('a new topic chat is one new chat with your words, and takes its seat', async () => {
  const n = b.t3.commands.length;
  const { chat } = await b.act('studio.start', { seat: 'ideas', project: 'site', text: 'You look after ideas.' });
  const [started, ...more] = since(n);
  assert.deepEqual([started.tag, started.threadId, started.projectId, started.initialMessage.text, more.length], ['orchestration.launchThread', chat, 'site', 'You look after ideas.', 0]);
  assert.equal((await seats()).ideas, chat);
  assert.equal((await b.act('studio.start', { seat: 'king', project: 'site', text: 'Hello' })).status, 400);
  assert.equal((await b.act('studio.start', { seat: 'tech', project: 'site', text: ' ' })).status, 400);
  assert.equal(since(n).length, 1, 'a wrong seat or an empty message starts nothing');
});

test('it sees when one chat hands work to another', async () => {
  assert.equal((await b.chat('slots')).gave.by, 'banners', 'the message that started it');
  const talk = b.talks.read.projection;
  const at = new Date().toISOString();
  talk.messages.push({ id: 'read-3', role: 'user', text: 'Please look at the footer again', createdBy: 'agent', senderThreadId: 'banners', attachments: [] });
  talk.visibleTurnItems.push({ item: { type: 'user_message', messageId: 'read-3', runId: 'read-run-2', completedAt: at } });
  talk.runs.push({ id: 'read-run-2', status: 'running' });
  b.t3.update('read', { itemCount: 3, status: 'running', activityRunStatus: 'running', latestRunId: 'read-run-2', latestRunCompletedAt: null, latestRunStartedAt: at, latestUserMessageAt: at });
  const read = await until(async () => { const c = await b.chat('read'); return c.gave && c; }, 'the hand-over');
  assert.deepEqual(read.gave, { at, by: 'banners' });
  assert.deepEqual(read.work, [{ by: 'banners', at }], 'it is on their work');
  // What you write yourself is not a hand-over. In the middle of it, it is still their work.
  talk.messages.push({ id: 'read-4', role: 'user', text: 'And the header', createdBy: 'user', attachments: [] });
  talk.visibleTurnItems.push({ item: { type: 'user_message', messageId: 'read-4', runId: 'read-run-2', completedAt: ago(-0.1) } });
  b.t3.update('read', { itemCount: 4, latestUserMessageAt: ago(-0.1), status: 'completed', activityRunStatus: null, latestRunCompletedAt: ago(-0.2) });
  await until(async () => (await b.chat('read')).state !== 'running', 'the end of it');
  assert.deepEqual((await b.chat('read')).gave, { at, by: 'banners' });
  assert.deepEqual((await b.chat('read')).work, [{ by: 'banners', at }]);
  // Something new from you later is yours.
  const mine = ago(-0.3);
  talk.messages.push({ id: 'read-5', role: 'user', text: 'Now something else', createdBy: 'user', attachments: [] });
  talk.visibleTurnItems.push({ item: { type: 'user_message', messageId: 'read-5', runId: 'read-run-3', completedAt: mine } });
  talk.runs.push({ id: 'read-run-3', status: 'running' });
  b.t3.update('read', { itemCount: 5, status: 'running', activityRunStatus: 'running', latestRunId: 'read-run-3', latestRunCompletedAt: null, latestRunStartedAt: mine, latestUserMessageAt: mine });
  await until(async () => { const c = await b.chat('read'); return c.state === 'running' && !c.work; }, 'your own work');
  b.t3.update('read', { itemCount: 6, status: 'completed', activityRunStatus: null, latestRunCompletedAt: ago(-0.4) });
  await until(async () => (await b.chat('read')).state !== 'running', 'the end of that');
});

// ---- the places ----

let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const part = (name, kids) => {
  const root = { id: name, w: 140, h: 62 };
  const list = Array.from({ length: kids }, (_, i) => ({ id: `${name}/${i}`, w: 170 + Math.round(rand() * 180), h: [34, 62, 100][Math.floor(rand() * 3)] }));
  return { id: name, map: across(root, kids ? [{ id: `${name}/bare`, w: 0, h: 0, bare: true, kids: list }] : [], new Map(), true) };
};
const HUB = { id: 'hub', w: 172, h: 172 };
const row = (a, c) => [{ id: a, w: 80 + Math.round(rand() * 180), h: 34 }, { id: c, w: 80 + Math.round(rand() * 80), h: 34 }];
const solid = (at) => [...at.values()].filter((n) => n.w && !n.bare);
const clash = (list) => list.flatMap((a, i) => list.slice(i + 1).filter((c) => Math.abs(a.x - c.x) < (a.w + c.w) / 2 - 0.01 && Math.abs(a.y - c.y) < (a.h + c.h) / 2 - 0.01).map((c) => `${a.id}+${c.id}`));
const WORLDS = [[], [1], [14, 3, 4, 0, 0], [0, 0, 0, 0, 0], [2, 2, 2], [6, 5, 4, 3, 2, 1, 0]];
const SEATS = ['tech', 'design', 'money', 'marketing', 'ideas'];
const three = () => { const [l, r] = row('money', 'ideas'); return [l, { id: 'marketing', w: 120 + Math.round(rand() * 180), h: 34 }, r]; };
const YOU = { id: 'you', w: 520, h: 250 };
const make = (sizes, view = [1672, 928], was, crown = null) => around(sizes.map((n, i) => part(`p${i}`, n)), HUB, [row('tech', 'design'), three()], view, was, crown);

test('the conductor is in the middle, and nobody lies on anybody', () => {
  for (const sizes of WORLDS) for (const view of [[1672, 928], [1144, 630], [2500, 1300]]) for (const crown of [null, YOU]) {
    const { at, X, Y } = make(sizes, view, undefined, crown);
    assert.equal(at.has('you'), Boolean(crown));
    assert.deepEqual([at.get('hub').x, at.get('hub').y], [0, 0]);
    const list = solid(at);
    assert.deepEqual(clash(list), [], sizes.join());
    assert.ok(list.every((n) => Math.abs(n.x) + n.w / 2 <= X + 0.1 && Math.abs(n.y) + n.h / 2 <= Y + 0.1), 'X and Y say how much room it takes');
  }
});

test('projects stay on their side', () => {
  const first = make([9, 5, 4, 1]);
  assert.deepEqual([...make([9, 6, 4, 1], [1672, 928], first.sides).sides], [...first.sides]);
});

test('no tube runs behind a topic, or behind what waits for you', () => {
  for (const sizes of WORLDS) for (const crown of [null, YOU]) {
    const { at, clear, free } = make(sizes, undefined, undefined, crown);
    for (const id of sizes.map((_, i) => `p${i}`)) for (const [x, y] of along(fan(at.get('hub'), at.get(id), clear))) {
      for (const seat of [...SEATS, ...(crown ? ['you'] : [])].map((s) => at.get(s))) assert.ok(Math.abs(x - seat.x) > seat.w / 2 || Math.abs(y - seat.y) > seat.h / 2, `${id} behind ${seat.id}`);
    }
    if (crown && free) for (const [x, y] of along(spoke(at.get('hub'), at.get('you')))) for (const seat of ['tech', 'design'].map((s) => at.get(s))) assert.ok(Math.abs(x - seat.x) > seat.w / 2 || Math.abs(y - seat.y) > seat.h / 2, `the way up is not behind ${seat.id}`);
    for (const id of ['tech', 'marketing', 'ideas']) {
      const way = along(spoke(at.get('hub'), at.get(id)));
      assert.ok(Math.abs(Math.hypot(...way[0]) - HUB.w / 2) < 0.5, 'it starts at the edge of the circle');
    }
  }
});

test('when a chat opens, nobody jumps over the middle', () => {
  const { at } = make([8, 4, 3, 0, 0]);
  const list = solid(at).map((n) => ({ id: n.id, x: n.x, y: n.y, w: n.w, h: n.h, up: n.id.includes('/') ? n.id.split('/')[0] : null, block: n.id.startsWith('p') ? n.id.split('/')[0] : 'hub' }));
  const see = { l: -1100, r: 1100, t: -700, b: 700 };
  const side = (n, hub) => Math.sign(n.x - hub.x);
  for (const n of list.filter((x) => x.up)) {
    const out = unfold(list, n.id, { w: 900, h: 700 }, see, 26, null, 'hub');
    assert.equal(out.size, list.length);
    assert.deepEqual(clash([...out.values()]), [], n.id);
    for (const p of list.filter((x) => /^p\d$/.test(x.id))) assert.equal(side(out.get(p.id), out.get('hub')), side(p, at.get('hub')), `${p.id} when ${n.id} opens`);
  }
});
