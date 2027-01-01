// The chats of the other machines T3 is linked to: there by themselves, read only, and they stay when a machine sleeps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { detailOf, joinProjects, kindOf, loadOf, shortNames } from '../lib/machines.mjs';
import { wayOf } from '../lib/t3.mjs';
import { ago, farChat, sleep, startBoard, until } from './sample.mjs';

test('a machine gets a short name', () => {
  const names = (...labels) => Object.values(shortNames(labels.map((label, i) => ({ id: `m${i}`, label }))));
  assert.deepEqual(names("Anna's MacBook Air"), ['MacBook Air']);
  assert.deepEqual(names('Jonas’ Mac mini', 'vps-1234', 'studio.local', ''), ['Mac mini', 'vps-1234', 'studio', 'Other machine']);
  // Two that would be called the same keep their whole names.
  assert.deepEqual(names("Anna's MacBook Air", "Ben's MacBook Air", 'Mini'), ["Anna's MacBook Air", "Ben's MacBook Air", 'Mini']);
  assert.deepEqual(names('Mac', 'Mac'), ['Mac 1', 'Mac 2']);
});

test('what kind of machine it is, how busy and how it is connected', () => {
  assert.deepEqual([kindOf({ machine: 'mac-mini', os: 'darwin' }, 'x'), kindOf({ machine: 'toaster', os: 'linux' }), kindOf({}, "Anna's MacBook Air"), kindOf({}, 'vps-12'), kindOf(undefined, 'Office PC'), kindOf({ os: 'darwin' }, 'x')], ['mac-mini', 'server', 'laptop', 'server', 'desktop', 'laptop']);
  assert.deepEqual(loadOf({ pressure: { memory: 'none', cpu: 'none', io: 'high', disk: 'elevated' }, cpuUsedPercent: 20.6, memoryAvailableGb: 6, memoryTotalGb: 12, diskFreeGb: null }), { cpu: 21, memory: 50, disk: null, tight: ['disk'] });
  assert.equal(loadOf(undefined), null);
  const ways = { 'http://127.0.0.1:13773': 'tunnel', 'http://[::1]:3773': 'tunnel', 'http://localhost:1': 'tunnel', 'https://mini.tail12.ts.net': 'tailscale', 'http://100.101.2.3:3773': 'tailscale', 'http://100.20.2.3': 'web', 'http://192.168.1.4:3773': 'network', 'http://172.20.0.4': 'network', 'http://studio.local:3773': 'network', 'https://a1.t3coderelay.com': 'connect', 'https://t3coderelay.com.example.dev': 'web', nonsense: 'web' };
  for (const [url, way] of Object.entries(ways)) assert.equal(wayOf(url), way, url);
});

test('the same project on two machines is one, and only when that is certain', () => {
  const p = (id, title, repo, more = {}) => ({ id, title, workspaceRoot: `/w/${id}`, repositoryIdentity: repo ? { canonicalKey: `github.com/${repo}`, rootPath: `/w/${id}` } : null, ...more });
  const here = [p('a', 'Studio site', 'larkspur/site'), p('b', 'Booking app'), p('c', 'Shop', 'larkspur/shop'), p('d', 'Notes'), p('e', 'Notes')];
  const join = (...there) => joinProjects(here, there.map((t) => ({ machine: 'mac', ...t })));
  const home = (...there) => Object.fromEntries(join(...there).homes);
  // The repository decides, whatever it is called there.
  assert.deepEqual(home(p('1', 'site', 'Larkspur/Site')), { 'mac~1': 'a' });
  // Then the title, in any case.
  assert.deepEqual(home(p('2', ' booking  APP')), { 'mac~2': 'b' });
  assert.deepEqual(home(p('3', 'Booking app', 'larkspur/app')), { 'mac~3': 'b' });
  // Same title but another repository, a title that is there twice, or a name that is only similar: not the same.
  assert.deepEqual(home(p('4', 'Shop', 'somebody/shop')), { 'mac~4': 'mac~4' });
  assert.deepEqual(home(p('5', 'Notes')), { 'mac~5': 'mac~5' });
  assert.deepEqual(home(p('6', 'Booking')), { 'mac~6': 'mac~6' });
  // A folder inside a repository is not the repository.
  const inside = p('7', 'docs', 'larkspur/site', { workspaceRoot: '/w/7/docs' });
  assert.deepEqual(home(inside), { 'mac~7': 'mac~7' });
  // Two other machines find each other too.
  const { homes, extra } = joinProjects(here, [{ ...p('8', 'Garden', 'larkspur/garden'), machine: 'mac' }, { ...p('9', 'garden-2', 'larkspur/garden'), machine: 'mini' }]);
  assert.deepEqual([...homes], [['mac~8', 'mac~8'], ['mini~9', 'mac~8']]);
  assert.deepEqual([...extra.keys()], ['mac~8']);
  assert.equal(extra.get('mac~8').far, 'mac');
});

test('reading a chat tells what its line in the list does not', () => {
  const run = (id, ordinal, more) => ({ id, ordinal, requestedAt: `${ordinal}0`, startedAt: `${ordinal}1`, completedAt: `${ordinal}2`, status: 'completed', ...more });
  const of = (more, id) => detailOf({ thread: { lastVisitedAt: 'v' }, runs: [run('r1', 1), run('r2', 2)], messages: [], ...more }, id);
  assert.equal(of({}).completed, '22');
  assert.equal(of({}, 'r1').completed, '12');
  assert.equal(of({}).visited, 'v');
  assert.deepEqual(of({ runtimeRequests: [{ id: 'a', status: 'resolved', createdAt: '9' }, { id: 'b', kind: 'command', status: 'pending', createdAt: '1' }] }).request, { id: 'b', kind: 'command', createdAt: '1' });
  const failed = { runs: [run('r2', 2, { status: 'failed' })], turnItems: [{ type: 'error', runId: 'r2', updatedAt: '1', failure: { message: 'Limit', class: 'usage_limit', resetAt: 'z' } }] };
  assert.deepEqual(of(failed).error, { text: 'Limit', class: 'usage_limit', resetAt: 'z' });
});

// ---- the whole board ----

const MAC = 'mac-environment';
const far = (id) => `${MAC}~${id}`;
const mac = {
  id: MAC,
  label: "Anna's MacBook Air",
  up: true,
  urls: ['https://a1.t3coderelay.com', 'http://127.0.0.1:13773'],
  platform: { os: 'darwin', arch: 'arm64', machine: 'laptop' },
  machine: { pressure: { disk: 'none' }, cpuUsedPercent: 12, memoryAvailableGb: 4, memoryTotalGb: 16, diskFreeGb: 200 },
  ends: new Date(Date.now() + 30 * 24 * 3600e3).toISOString(),
  projects: [
    { id: 'mac-site', title: 'studio site', workspaceRoot: '/Users/anna/site', archivedAt: null },
    { id: 'mac-garden', title: 'Garden plan', workspaceRoot: '/Users/anna/garden', archivedAt: null },
    { id: 'mac-old', title: 'Old sketches', workspaceRoot: '/Users/anna/old', archivedAt: null },
  ],
  chats: {
    fonts: farChat('mac-site', 'Choose the fonts', { id: 'fonts', answer: 'Two pairs fit.\n\nWhich one do you want?' }),
    beds: farChat('mac-garden', 'Plan the beds', { id: 'beds', answer: 'The plan is done.' }),
    water: farChat('mac-garden', 'Work out the watering', { id: 'water', running: true, answer: 'Reading the weather.', createdBy: 'agent', delegatedFrom: { environmentId: 'test-environment', threadId: 'banners', title: 'Compare two banners' } }),
    deploy: farChat('mac-site', 'Put it online', { id: 'deploy', pinned: true, seen: 5 }),
    forgotten: farChat('mac-site', 'Pinned weeks ago', { id: 'forgotten', pinned: true, asked: 30000, done: 29000, seen: 28000 }),
    own: farChat('mac-site', 'A helper over there', { id: 'own', relationshipToParent: 'subagent' }),
    sketch: farChat('mac-old', 'Finished long ago', { id: 'sketch', settled: true, settledAt: ago(20 * 24 * 60) }),
  },
};

let b;
before(async () => {
  b = await startBoard({ FIRST_BRAIN_PACE: '{"look":150,"rest":300,"again":80,"slow":400,"measure":100}' });
  await b.ready();
});
after(() => b.close());
const titles = async () => (await b.state()).projects.map((p) => p.title).sort();
const fars = async () => (await b.state()).chats.filter((c) => c.machine).map((c) => c.title).sort();

test('without another machine there is no second sign-in', async () => {
  await until(() => b.t3.asked.some((a) => a.name === 'names'), 'the question for their names');
  await sleep(400);
  assert.deepEqual([...new Set(b.t3.asked.map((a) => a.name))], ['names']);
  assert.equal(b.t3.signIns().some((c) => c.includes('pairing')), false);
  assert.deepEqual((await b.state()).machines, { trouble: '', here: { name: 'test-server', kind: 'cloud', os: 'linux', connect: null }, list: [] });
});

test('the chats of a machine you link are on the board by themselves, each in its project', async () => {
  b.t3.state.peers.push(mac);
  await until(async () => (await b.chat(far('fonts')))?.state === 'needs' && (await b.chat(far('beds')))?.state === 'ready', 'the chats');
  assert.deepEqual(await fars(), ['Choose the fonts', 'Pinned weeks ago', 'Plan the beds', 'Put it online', 'Work out the watering']);
  const [fonts, beds, water, banners] = await Promise.all([far('fonts'), far('beds'), far('water'), 'banners'].map(b.chat));
  assert.deepEqual([fonts.state, fonts.ask, fonts.project, fonts.machine, fonts.away], ['needs', 'Which one do you want?', 'site', MAC, undefined]);
  assert.deepEqual([beds.project, water.state], [far('mac-garden'), 'running']);
  assert.equal(banners.machine, undefined, 'your own carry no mark');
  // Who gave the work is on this machine.
  assert.equal(water.by, 'banners');
  assert.deepEqual(water.work?.map((w) => w.by), ['banners'], 'and it is on that work now');
  // A pin counts while the chat is in use. You could not take an old one off from here.
  assert.deepEqual([(await b.chat(far('deploy'))).star !== null, (await b.chat(far('forgotten'))).star], [true, null]);
  // A project that is only there is here while a chat is open in it. The old one is not.
  assert.deepEqual(await titles(), ['Booking app', 'Garden plan', 'Studio site']);
  assert.ok((await b.state()).machines.list[0].ends);
  assert.equal((await b.state()).settings.machines, undefined, 'nobody had to switch it on');
});

test('the list of devices tells how they are connected and how busy they are', async () => {
  const { machines } = await until(async () => {
    const s = await b.state();
    return s.machines.list[0].via.length && s;
  }, 'how it is connected');
  assert.deepEqual([machines.list[0].kind, machines.list[0].os, machines.list[0].via, machines.here.connect], ['laptop', 'darwin', ['connect', 'tunnel'], true]);
  assert.doesNotMatch(JSON.stringify(machines), /127\.0\.0\.1|t3coderelay/, 'the addresses stay on the server');
  // How busy they are is asked when somebody looks, and then for this machine too.
  b.t3.state.own.machine = { pressure: { disk: 'elevated' }, cpuUsedPercent: 30, memoryAvailableGb: 3, memoryTotalGb: 12, diskFreeGb: 9 };
  mac.machine.cpuUsedPercent = 77;
  await b.act('devices.look');
  const busy = await until(async () => {
    const { machines: m } = await b.state();
    return m.here.load && m.list[0].load?.cpu === 77 && m;
  }, 'how busy they are');
  assert.deepEqual(busy.here.load, { cpu: 30, memory: 75, disk: 9, tight: ['disk'] });
  assert.deepEqual(busy.list[0].load, { cpu: 77, memory: 75, disk: 200, tight: [] });
});

test('a chat of another machine can be read and not changed', async () => {
  const commands = b.t3.commands.length;
  const talk = await b.get(`/api/chat/${encodeURIComponent(far('fonts'))}`).then((r) => r.json());
  assert.match(JSON.stringify(talk), /Two pairs fit/);
  for (const [op, input] of [['chat.send', { text: 'The first' }], ['chat.star', { on: true }], ['chat.done', { on: true }], ['chat.snooze', { until: new Date(Date.now() + 9e5).toISOString() }]]) {
    const said = await b.act(op, { chat: far('fonts'), ...input });
    assert.ok(said.status >= 400, `${op} is refused`);
    assert.match(said.error, /MacBook Air/);
  }
  // Reading it here is kept here.
  await b.act('chat.seen', { chat: far('beds') });
  await until(async () => (await b.chat(far('beds'))).state === 'idle', 'it was seen');
  assert.equal(b.t3.commands.length, commands, 'nothing was sent to T3');
});

test('the board hears when you read a chat over there', async () => {
  mac.chats.beds.talk.projection.thread.lastVisitedAt = null;
  mac.chats.fonts.talk.projection.messages[1].text = 'Done, as you wanted.';
  mac.chats.fonts.item.itemCount = 3;
  // Somebody looks at the board.
  const watching = new AbortController();
  const live = await b.get('/api/events?page=test', { signal: watching.signal });
  assert.equal(live.status, 200);
  await until(async () => (await b.chat(far('fonts'))).state === 'ready', 'the new answer');
  await until(() => [...b.t3.lines.values()].some((l) => l.chat === 'fonts'), 'the board to listen');
  mac.chats.fonts.talk.projection.thread.lastVisitedAt = new Date().toISOString();
  b.t3.peerEvent('fonts', { type: 'thread.visited' });
  await until(async () => (await b.chat(far('fonts'))).state === 'idle', 'it was read');
  watching.abort();
  await until(() => b.t3.lines.size === 0, 'the board to stop listening');
});

test('the chats of a machine that sleeps stay, with the time it was last seen', async () => {
  const before = await fars();
  mac.up = false;
  const state = await until(async () => {
    const s = await b.state();
    return s.machines.list[0].state === 'away' && s;
  }, 'it to be away');
  assert.ok(Date.now() - Date.parse(state.machines.list[0].seen) < 10e3);
  assert.equal(state.machines.list[0].load, undefined, 'nobody knows how busy it is');
  assert.deepEqual(await fars(), before);
  assert.deepEqual(await titles(), ['Booking app', 'Garden plan', 'Studio site']);
  const water = await b.chat(far('water'));
  assert.ok(water.away);
  assert.equal(water.state, 'idle', 'nobody knows whether it still works');
  assert.match(water.note, /last seen/);
  assert.equal((await b.chat('banners')).state, 'needs', 'this machine goes on');

  // Also when the board starts while it sleeps.
  await b.stop();
  assert.equal(fs.statSync(path.join(b.dir, 'data', 'machines.json')).mode & 0o777, 0o600);
  await b.start();
  await b.ready();
  assert.deepEqual(await fars(), before);
  assert.ok((await b.chat(far('beds'))).away);

  mac.up = true;
  await until(async () => (await b.chat(far('water')))?.state === 'running', 'it to be back');
  assert.equal((await b.chat(far('beds'))).away, undefined);
});

test('a machine that never answered is in the list, with the time T3 last reached it', async () => {
  const reached = new Date(Date.now() - 3600e3).toISOString();
  b.t3.state.peers.push({ id: 'pc-environment', label: 'Office PC', up: false, reached, projects: [], chats: {} });
  const pc = await until(async () => {
    const m = (await b.state()).machines.list.find((x) => x.id === 'pc-environment');
    return m?.seen && m;
  }, 'it to be in the list');
  assert.deepEqual([pc.name, pc.kind, pc.state, pc.seen, pc.read, pc.via], ['Office PC', 'desktop', 'away', reached, false, ['tunnel']]);
  b.t3.state.peers.pop();
  await until(async () => (await b.state()).machines.list.length === 1, 'it to be gone');
});

test('a machine you link later is there by itself, and one you unlink is gone', async () => {
  const mini = { id: 'mini-environment', label: 'Mac mini', up: true, projects: [{ id: 'm-app', title: 'Booking app', workspaceRoot: '/w', archivedAt: null }], chats: { bells: farChat('m-app', 'Ring the bells', { id: 'bells' }) } };
  b.t3.state.peers.push(mini);
  const bells = await until(() => b.chat('mini-environment~bells'), 'the new machine');
  assert.equal(bells.project, 'app');
  assert.deepEqual((await b.state()).machines.list.map((m) => m.name).sort(), ['Mac mini', 'MacBook Air']);
  b.t3.state.peers.pop();
  await until(async () => !(await b.chat('mini-environment~bells')), 'it to be gone');
  assert.equal((await b.state()).machines.list.length, 1);
  // Also when it was the only one.
  const [only] = b.t3.state.peers.splice(0);
  await until(async () => (await fars()).length === 0, 'the last one to be gone');
  assert.deepEqual(await titles(), ['Booking app', 'Studio site']);
  b.t3.state.peers.push(only);
  await until(async () => (await fars()).length === 5, 'it to be linked again');
});

test('after a no nothing of them is kept and the sign-in is given back', async () => {
  await b.act('settings', { machines: false });
  await until(async () => (await fars()).length === 0, 'them to be gone');
  await until(() => b.t3.revoked.includes('reader-token'), 'the sign-in to be given back');
  const revokes = await until(() => {
    const list = b.t3.signIns().filter((c) => c.includes('session revoke'));
    return list.length && list;
  }, 'the left-behind one too');
  assert.ok(revokes.every((c) => !c.includes('somebody-else')), 'nobody else is signed out');
  b.t3.asked.length = 0;
  await sleep(700);
  assert.deepEqual([...new Set(b.t3.asked.map((a) => a.name))], ['names']);
  assert.doesNotMatch(fs.readFileSync(path.join(b.dir, 'data', 'machines.json'), 'utf8'), /fonts|Garden/);
  await b.stop();
  await b.start();
  await b.ready();
  assert.deepEqual(await fars(), []);
});

test('a T3 that knows nothing of other machines is fine', async () => {
  b.t3.state.old = true;
  await b.stop();
  await b.start();
  await b.ready();
  const { machines, chats } = await b.state();
  assert.deepEqual(machines.list, []);
  assert.equal(chats.length, 7);
});
