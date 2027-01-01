// How much of each plan is used, and how many helpers a chat has. Neither may ever get in the way of the board.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { limitsOf, windowName } from '../lib/limits.mjs';
import { full, resetWords, tightest } from '../public/js/used.js';
import { ago, sleep, startBoard, thread, until } from './sample.mjs';

const claude = (used, more = {}) => ({
  driver: 'claudeAgent', instanceId: 'claude-1', displayName: 'Claude', enabled: true, installed: true, auth: { email: 'someone@example.com' }, settings: { token: 'not for the page' },
  usageLimits: { checkedAt: ago(1), accountId: 'secret-account', windows: [{ id: 'w', kind: 'weekly', label: 'Weekly', usedPercent: used, resetsAt: ago(-600) }] }, ...more,
});
let b;
before(async () => {
  b = await startBoard();
  await b.ready();
});
after(() => b.close());

test('every limit gets a name people use', () => {
  const names = [['session', 'Session', 300], ['weekly', 'Weekly'], ['weekly', 'Weekly · Fable'], ['session', 'Gemini Models · 5-hour', 300], ['weekly', 'Claude and GPT models · Weekly'], ['other', 'Requests'], ['other', ''], ['session', 'Session']];
  assert.deepEqual(names.map(([kind, label, windowDurationMins]) => windowName({ kind, label, windowDurationMins })), ['5 hours', 'Week', 'Week, Fable', '5 hours, Gemini', 'Week, Claude and GPT', 'Requests', 'Limit', '5 hours']);
});

test('only the numbers leave the server, never an account', () => {
  const [one] = limitsOf([claude(63.6)]);
  assert.deepEqual(Object.keys(one).sort(), ['at', 'id', 'name', 'windows']);
  assert.deepEqual({ name: one.name, used: one.windows[0].used, window: one.windows[0].name }, { name: 'Claude', used: 64, window: 'Week' });
  assert.doesNotMatch(JSON.stringify(limitsOf([claude(1, { displayName: 'someone@example.com' })])), /example|secret|token/);
  assert.deepEqual(limitsOf([claude(5, { enabled: false }), { driver: 'cursor' }, null, claude(NaN)]), [], 'what is off or says nothing is not shown');
  assert.deepEqual(limitsOf(undefined), []);
});

test('the page shows the limit that ends first', () => {
  const plan = { windows: [{ name: '5 hours', used: 95, resetAt: ago(5) }, { name: 'Week', used: 64, resetAt: ago(-60) }] };
  assert.equal(tightest(plan).name, 'Week', 'a limit that has started again is empty');
  assert.equal(full(89), false);
  assert.equal(full(90), true);
  const now = new Date(2026, 11, 28, 12);
  assert.match(resetWords(new Date(2026, 11, 28, 17, 30).toISOString(), now), /^(5:30|17:30)/);
  assert.match(resetWords(new Date(2026, 11, 30, 3).toISOString(), now), /^Wed/);
  assert.equal(resetWords(undefined, now), '');
});

test('limits reach the page, and change with T3', async () => {
  assert.deepEqual((await b.state()).limits, []);
  b.t3.providers([claude(64)]);
  await until(async () => (await b.state()).limits[0]?.windows[0].used === 64, 'the limits');
  b.t3.providers([claude(71)]);
  const { limits } = await until(async () => { const s = await b.state(); return s.limits[0]?.windows[0].used === 71 && s; }, 'the new numbers');
  assert.doesNotMatch(JSON.stringify(limits), /example|secret|token/);
});

test('T3 looks again when a page wants to know, but not all the time', async () => {
  const asked = () => b.t3.commands.filter((c) => c.tag === 'server.refreshProviders');
  b.t3.state.next = [claude(75)];
  assert.equal((await b.act('limits.look')).status, 200);
  await until(async () => (await b.state()).limits[0].windows[0].used === 75, 'the numbers of right now');
  assert.deepEqual(asked(), [{ tag: 'server.refreshProviders', limitsOnly: true }]);
  await b.act('limits.look');
  await b.act('limits.look');
  await sleep(200);
  assert.equal(asked().length, 1, 'once is enough for ten minutes');
});

test('when T3 ends that answer, the board stays connected and keeps the numbers', async () => {
  const before = b.t3.signIns().length;
  const asked = b.t3.state.asked;
  b.t3.endConfig();
  await sleep(300);
  const state = await b.state();
  assert.equal(state.status.state, 'online');
  assert.equal(state.limits[0].windows[0].used, 75);
  assert.equal(b.t3.state.asked, asked, 'it does not ask again at once');
  assert.equal(b.t3.signIns().length, before);
});

test('a T3 that does not know the question is asked once, then never again', async () => {
  b.t3.state.config = null;
  const asked = b.t3.state.asked;
  b.t3.drop();
  await until(async () => b.t3.state.asked === asked + 1, 'the question', 20e3);
  await until(async () => (await b.state()).status.state === 'online', 'online', 20e3);
  await sleep(1500);
  await until(async () => (await b.state()).status.state === 'online', 'online', 20e3);
  await sleep(1500);
  assert.equal(b.t3.state.asked, asked + 1);
  assert.equal((await b.state()).status.state, 'online');
});

test('a chat says how many helpers work for it, and they are not chats of their own', async () => {
  const helper = (id, parent, more = {}) => ({ ...thread(id, 'site', `Helper ${id}`), lineage: { parentThreadId: parent, relationshipToParent: 'subagent', rootThreadId: 'slots' }, status: 'running', activityRunStatus: 'running', ...more });
  const say = (t) => b.t3.push({ kind: 'thread.updated', location: 'active', thread: t });
  say(helper('h1', 'slots'));
  say(helper('h2', 'slots'));
  say(helper('h3', 'h2')); // a helper of a helper counts for the chat
  await until(async () => (await b.chat('slots')).helpers === 3, 'three helpers');
  assert.equal(await b.chat('h1'), undefined);
  say(helper('h1', 'slots', { status: 'completed', activityRunStatus: null }));
  b.t3.push({ kind: 'thread.removed', threadId: 'h2' });
  await until(async () => (await b.chat('slots')).helpers === 1, 'one helper');
  say(helper('h3', 'h2', { archivedAt: ago(0) }));
  await until(async () => !('helpers' in (await b.chat('slots'))), 'no helpers');
});
