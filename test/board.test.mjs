// The whole board against a stand-in T3: what it shows, what it sends, what it keeps.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Media } from '../lib/media.mjs';
import { png, sizeOf } from '../lib/pixels.mjs';
import { ago, said, sleep, startBoard, until, writeFiles } from './sample.mjs';

let b;
before(async () => {
  b = await startBoard();
  await b.ready();
});
after(() => b.close());

test('every chat gets the right state', async () => {
  const { chats, projects, status } = await b.state();
  assert.equal(status.state, 'online');
  assert.deepEqual(projects.map((p) => p.title).sort(), ['Booking app', 'Studio site']);
  const states = Object.fromEntries(chats.map((c) => [c.id, c.state]));
  // Helper agents and archived chats are not on the board.
  assert.deepEqual(states, { banners: 'needs', prices: 'ready', slots: 'running', read: 'idle', old: 'done', stuck: 'needs', long: 'idle' });
  const by = Object.fromEntries(chats.map((c) => [c.id, c]));
  assert.equal(by.banners.ask, 'Which one do you want?');
  assert.equal(by.stuck.note, 'It stopped at the usage limit.');
  assert.equal(by.slots.note, 'Reading the calendar code.');
  assert.equal(by.read.star, 'c');
});

test('results come with their kind, words and pictures', async () => {
  const banners = await b.chat('banners');
  assert.deepEqual(banners.results.map((r) => [r.title, r.kind, r.about[0].text]), [
    ['Bold', 'image', 'Big type, one button.'],
    ['Calm', 'image', 'More air, softer colours.'],
  ]);
  const { results } = await b.chat('prices');
  assert.deepEqual(results.map((r) => r.kind), ['pdf', 'page', 'doc', 'table']);
  assert.equal(results[0].pages, 1);
  assert.equal(results[2].peek.title, 'Launch plan');
  assert.deepEqual(results[3].peek.rows[1], ['home', '400 KB, about']);
  for (const r of [banners.results[0], results[0]]) {
    const picture = await fetch(`${b.base}${r.src}/picture?w=480&v=${r.v}`);
    assert.equal(picture.status, 200, `${r.title} has a picture`);
    assert.match(picture.headers.get('content-type'), /^image\/(webp|png)$/);
  }
});

test('pictures without ffmpeg, and with one that can not write WebP', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pictures-'));
  const at = (name) => path.join(dir, name);
  // 30 x 20 points, as a browser shows them. The JPEG is one a phone took on its side.
  const exif = Buffer.from('ffd8ffe1002245786966000049492a0008000000010012010300010000000600000000000000ffc0000b080014001e01011100ffd9', 'hex');
  const files = {
    'a.png': png({ data: Buffer.alloc(30 * 20 * 4, 200), width: 30, height: 20 }),
    'b.gif': Buffer.from('4749463839611e0014000000003b', 'hex'),
    'c.jpg': exif,
    'd.webp': Buffer.from('524946461a000000574542505650384c0d0000002f1dc00400000000000000000000', 'hex'),
    'f.txt.png': Buffer.from('not a picture at all, only its name says so'),
  };
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(at(name), body);
  writeFiles(at('site'));
  const sizes = {};
  for (const name of Object.keys(files)) sizes[name] = await sizeOf(at(name)).then(({ w, h }) => `${w}x${h}`, (e) => e.message);
  assert.deepEqual(sizes, { 'a.png': '30x20', 'b.gif': '30x20', 'c.jpg': '20x30', 'd.webp': '30x20', 'f.txt.png': 'it has no picture' });

  const kind = (file) => (fs.readFileSync(file).toString('latin1', 1, 4) === 'PNG' ? 'png' : 'other');
  const image = { id: 'a', kind: 'image', path: at('a.png') };
  const sheet = { id: 'p', kind: 'pdf', path: at('site/out/prices.pdf') };
  const look = async (name, ffmpeg) => {
    const media = new Media({ cache: at(name), ffmpeg, chrome: null }, () => {});
    await media.start();
    try {
      return { media, image: await media.picture(image), sheet: await media.picture(sheet), film: await media.picture({ id: 'v', kind: 'video', path: at('b.gif') }) };
    } finally {
      media.stop();
    }
  };
  const none = await look('none', null);
  assert.equal(none.image, image.path, 'the image itself');
  assert.equal(kind(none.sheet), 'png');
  assert.equal(none.film, null, 'a film shows its name instead');
  assert.deepEqual(await sizeOf(none.sheet), { w: 480, h: 720 });

  fs.writeFileSync(at('ffmpeg'), '#!/bin/sh\ncase "$*" in *libwebp*) exit 1;; esac\nfor last; do :; done\ncp "$FROM" "$last"\n', { mode: 0o755 });
  fs.writeFileSync(at('ffprobe'), '#!/bin/sh\necho \'{"streams":[{"width":30,"height":20}]}\'\n', { mode: 0o755 });
  process.env.FROM = at('a.png');
  const old = await look('old', at('ffmpeg'));
  delete process.env.FROM;
  assert.notEqual(old.image, image.path);
  assert.deepEqual([old.image, old.sheet].map((f) => [path.extname(f), kind(f)]), [['.png', 'png'], ['.png', 'png']]);
  fs.rmSync(dir, { recursive: true });
});

test('a chat knows who started it', async () => {
  const [slots, prices] = [await b.chat('slots'), await b.chat('prices')];
  assert.equal(slots.by, 'banners');
  assert.deepEqual(slots.from, ['banners']);
  assert.ok(slots.agent && Date.parse(slots.made));
  assert.equal(prices.by ?? prices.agent, undefined, 'you started this one');
});

test('results from before the board was started are found too, once', async () => {
  const titles = async () => (await b.chat('long')).results.map((r) => r.title).join();
  await until(async () => (await titles()) === 'First sketch,Calm,Bold', 'the older results');
  const sketch = await until(async () => (await b.chat('long')).results.find((r) => r.name === 'sketch.html' && r.w), 'its size, which comes a moment later');
  assert.deepEqual([sketch.kind, sketch.name, sketch.w, sketch.h], ['page', 'sketch.html', 728, 500]);
  assert.deepEqual(b.t3.reads.filter((r) => r.startsWith('long')), ['long', 'long p1', 'long p2']);

  // The chat worked on while nobody read it. Only the new gap is looked through.
  b.t3.reads.length = 0;
  Object.assign(b.talks.long, { historyCursor: 'p9' });
  b.talks.long.projection.visibleTurnItems = [said('l9', 0, 'All done.')];
  b.talks.long.projection.messages = [];
  b.talks.long.older.p9 = { items: [said('l7', 19, 'Before.'), said('l8', 5, `Also [Prices](${b.site}/out/prices.pdf)`)], hasMoreHistory: true, nextCursor: 'p1' };
  b.t3.update('long', { itemCount: 9 });
  await until(async () => (await titles()) === 'First sketch,Calm,Bold,Prices', 'the result in the gap');
  await sleep(600);
  assert.deepEqual(b.t3.reads.filter((r) => r.startsWith('long')), ['long', 'long p9']);
});

test('stars, done and seen go to T3', async () => {
  b.t3.commands.length = 0;
  await b.act('chat.star', { chat: 'prices', on: true });
  await until(async () => (await b.chat('prices')).star, 'the star');
  await b.act('chat.star', { chat: 'prices', on: false });
  await b.act('chat.done', { chat: 'stuck', on: true });
  await until(async () => (await b.chat('stuck')).state === 'done', 'done');
  await b.act('chat.done', { chat: 'stuck', on: false });
  await b.act('chat.seen', { chat: 'read' }); // was seen already, so T3 is not asked
  assert.deepEqual(b.t3.commands.map((c) => `${c.type} ${c.threadId}`), ['thread.pin prices', 'thread.unpin prices', 'thread.settle stuck', 'thread.unsettle stuck']);
});

test('a snoozed chat is quiet and comes back by itself', async () => {
  b.t3.commands.length = 0;
  const soon = new Date(Date.now() + 1500).toISOString();
  assert.equal((await b.chat('read')).state, 'idle');
  await b.act('chat.snooze', { chat: 'prices', until: soon });
  await until(async () => (await b.chat('prices')).snoozed === soon, 'the snooze');
  assert.equal((await b.chat('prices')).state, 'idle');
  await until(async () => (await b.chat('prices')).state === 'ready', 'it to be back');
  assert.equal((await b.chat('prices')).snoozed, undefined);
  // A chat you had read already asks for a look when its time has come.
  await b.act('chat.snooze', { chat: 'read', until: new Date(Date.now() + 700).toISOString() });
  await until(async () => (await b.chat('read')).snoozed, 'the second snooze');
  await until(async () => (await b.chat('read')).state === 'ready', 'the second one to be back');
  await b.act('chat.seen', { chat: 'read' });
  await until(async () => (await b.chat('read')).state === 'idle', 'it to be read again');
  // Taking it back, and what T3 would not do.
  await b.act('chat.snooze', { chat: 'slots', until: new Date(Date.now() + 60e3).toISOString() });
  await until(async () => (await b.chat('slots')).state === 'idle', 'a working chat to sleep');
  b.t3.update('slots', { pendingRuntimeRequest: { id: 'ok', kind: 'command_approval', createdAt: new Date().toISOString() } });
  await until(async () => (await b.chat('slots')).state === 'needs', 'it to wake up when it needs you');
  assert.match((await b.act('chat.snooze', { chat: 'slots', until: new Date(Date.now() + 60e3).toISOString() })).error, /waits for your OK/);
  b.t3.update('slots', { pendingRuntimeRequest: null });
  await b.act('chat.snooze', { chat: 'slots', until: null });
  await until(async () => (await b.chat('slots')).state === 'running', 'it to work on');
  assert.equal((await b.act('chat.snooze', { chat: 'prices', until: '2020-01-01' })).error, 'This time is over already.');
  assert.deepEqual(b.t3.commands.map((c) => `${c.type} ${c.threadId}`), ['thread.snooze prices', 'thread.snooze read', 'thread.visit read', 'thread.snooze slots', 'thread.unsnooze slots']);
});

test('notes and a choice go out as one message, once', async () => {
  b.t3.commands.length = 0;
  const [bold, calm] = (await b.chat('banners')).results;
  await b.act('note.add', { chat: 'banners', result: bold.id, x: 0.9, y: 0.1, of: [1, 1], text: 'Make this smaller' });
  await b.act('note.add', { chat: 'banners', text: 'Use our green' });
  await b.act('pick', { chat: 'banners', result: calm.id });
  const both = await Promise.all([b.act('notes.send', { chat: 'banners' }), b.act('notes.send', { chat: 'banners' })]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
  assert.equal(b.t3.commands.length, 1);
  const [{ type, text, createdBy, dispatchMode }] = b.t3.commands;
  assert.deepEqual([type, createdBy, dispatchMode.type], ['message.dispatch', 'user', 'queue_after_active']);
  assert.match(text, /^I choose \*\*Calm\*\* \(`.*calm\.png`\)\.\n\n2\. Use our green\n\nNotes on \*\*Bold\*\* \(`.*bold\.png`\):\n1\. \(top right, 90% from the left and 10% from the top, pixel 1, 0 of 1×1\) Make this smaller$/);
  const { notes, picks } = await b.state();
  assert.deepEqual(notes.map((n) => n.status), ['sent', 'sent']);
  assert.ok(picks.banners.sent);
  assert.equal((await b.act('notes.send', { chat: 'banners' })).error, 'There is nothing to send.');
  assert.equal((await b.chat('banners')).state, 'running');
  // The chat finishes the round that answers them.
  b.t3.update('banners', { status: 'completed', activityRunStatus: null, latestRunCompletedAt: new Date(Date.now() + 1000).toISOString() });
  await until(async () => (await b.state()).notes.every((n) => n.status === 'answered'), 'the notes to be answered');
});

test('when T3 refuses, notes stay unsent and you see why', async () => {
  await b.act('note.add', { chat: 'prices', text: 'Add the tax' });
  b.t3.state.refuse = 'This chat is locked.';
  const answer = await b.act('notes.send', { chat: 'prices' });
  b.t3.state.refuse = null;
  assert.deepEqual([answer.status, answer.error], [502, 'This chat is locked.']);
  assert.equal((await b.state()).notes.find((n) => n.chat === 'prices').status, 'draft');
});

test('a new chat starts like your last one in that project', async () => {
  b.t3.commands.length = 0;
  const { chat } = await b.act('chat.new', { project: 'site', text: 'Compare three buttons' });
  const [command] = b.t3.commands;
  assert.equal(command.tag, 'orchestration.launchThread');
  assert.deepEqual([command.projectId, command.modelSelection.model, command.initialMessage.text], ['site', 'sample-model', 'Compare three buttons']);
  assert.equal((await until(() => b.chat(chat), 'the new chat')).state, 'running');
  assert.equal((await b.act('chat.new', { project: 'nope', text: 'x' })).status, 400);
});

test('folders, ideas and places survive a restart', async () => {
  const { folder } = await b.act('folder.add', { project: 'site', name: 'Banners' });
  assert.equal((await b.act('folder.add', { project: 'site', name: 'banners' })).folder, folder, 'the same name is the same folder');
  await b.act('chat.file', { chat: 'prices', folder });
  await b.act('sticky.add', { text: 'Call the printer', links: ['project:site', 'project:app'] });
  const { wall, chats } = await b.state();
  const active = chats.filter((c) => ['needs', 'ready', 'running'].includes(c.state)).map((c) => c.id);
  assert.deepEqual([...wall.slots.site, ...wall.slots.app].filter((id) => active.includes(id)).sort(), active.sort(), 'every active chat has a place');
  await b.act('settings', { theme: 'light', hidden: ['app'] });
  await b.stop();
  assert.deepEqual(b.t3.signIns().map((l) => l.split(' ')[2]), ['issue', 'revoke'], 'it signs out of T3 when it stops');
  b.t3.reads.length = 0;
  await b.start();
  await until(async () => (await b.state()).chats.length > 4, 'the chats');
  const s = await b.state();
  assert.equal(s.chats.find((c) => c.id === 'prices').folder, folder);
  assert.deepEqual([s.stickies[0].text, s.stickies[0].links, s.wall, s.settings.theme, s.settings.hidden], ['Call the printer', ['project:site', 'project:app'], wall, 'light', ['app']]);
  assert.equal(s.chats.find((c) => c.id === 'prices').results.length, 4, 'results are there at once');
  assert.equal(s.chats.find((c) => c.id === 'long').results.length, 4, 'older ones too');
  await b.act('folder.remove', { folder });
  assert.equal((await b.chat('prices')).folder, null, 'chats of a removed folder go back to the list');
});

test('it comes back when T3 was away', async () => {
  b.t3.state.down = true;
  b.t3.drop();
  await until(async () => (await b.state()).status.state === 'offline', 'offline');
  assert.equal((await b.act('chat.star', { chat: 'read', on: false })).error, 'T3 Code is not connected right now.');
  b.t3.state.down = false;
  await until(async () => (await b.state()).status.state === 'online', 'online', 20e3);
});

test('changes reach an open page', async () => {
  const stream = await b.get('/api/events?page=test');
  const reader = stream.body.getReader();
  let heard = '';
  const listen = (async () => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      heard += Buffer.from(value).toString();
    }
  })().catch(() => {});
  await until(() => heard.startsWith('event: state'), 'the first picture of the board');
  b.t3.update('read', { title: 'Check the new footer', latestRunCompletedAt: ago(0), lastVisitedAt: ago(5) });
  await until(() => /event: change\ndata: .*Check the new footer/.test(heard), 'the change');
  await reader.cancel();
  await listen;
});

test('only you get in', async () => {
  const status = (url, options) => fetch(b.base + url, { redirect: 'manual', ...options }).then((r) => r.status);
  assert.equal(await status('/'), 401);
  assert.equal(await status('/api/state'), 401);
  assert.equal(await status('/?key=wrong'), 401);
  const post = (headers) => status('/api/do', { method: 'POST', headers: { cookie: b.cookie, ...headers }, body: '{"op":"settings","theme":"dark"}' });
  assert.equal(await post({}), 403);
  assert.equal(await post({ 'x-board': '1', origin: 'http://localhost:9' }), 403);
  assert.equal(await post({ 'x-board': '1', origin: b.base }), 200);
  const { results } = await b.chat('prices');
  const page = results.find((r) => r.kind === 'page');
  assert.equal(await status(`${page.src}/page/home.css`), 200);
  assert.equal(await status(`${page.src}x/page/`), 404, 'a changed signature');
  assert.equal(await status(`${page.src}/page/..%2F..%2Fsecret.txt`), 404, 'a file outside the folder');
  assert.equal(await status(`${page.src}/page/.hidden/secret.css`), 404, 'a hidden file');
  const shown = await fetch(`${b.base}${page.src}/page/`);
  assert.match(shown.headers.get('content-security-policy'), /^sandbox allow-scripts/);
  assert.ok(!/allow-same-origin/.test(shown.headers.get('content-security-policy')));
});

test('a website cannot use its own name to reach the board', async () => {
  const http = await import('node:http');
  const code = await new Promise((resolve) => http.get({ port: b.port, host: '127.0.0.1', path: '/', headers: { host: 'evil.example' } }, (r) => resolve(r.statusCode)));
  assert.equal(code, 403);
});

test('nothing odd was logged', async () => {
  await sleep(50);
  assert.ok(!/Error|undefined|stack/.test(b.log()), b.log());
});
