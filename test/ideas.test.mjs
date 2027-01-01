// Ideas that reach several chats at once, and who works with whom.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ago, startBoard, until } from './sample.mjs';

let b;
before(async () => {
  b = await startBoard();
  await b.ready();
});
after(() => b.close());

const idea = async (text, links) => {
  const { sticky } = await b.act('sticky.add', { text: '…' });
  assert.equal((await b.act('sticky.set', { sticky, text, links })).status, 200);
  return sticky;
};
const find = async (id) => (await b.state()).stickies.find((s) => s.id === id);
const since = (n) => b.t3.commands.slice(n);

test('one idea goes to each chat, and a project gets a new chat', async () => {
  const to = ['chat:prices', 'chat:read', 'project:app'];
  const sticky = await idea('What is left to do?', to);
  const n = b.t3.commands.length;
  const sent = await b.act('idea.send', { sticky, text: 'What is left to do?', to });
  assert.deepEqual([sent.sent, sent.failed], [3, []]);
  const sends = since(n).filter((c) => c.type === 'message.dispatch');
  assert.deepEqual(sends.map((c) => [c.threadId, c.text]), [['prices', 'What is left to do?'], ['read', 'What is left to do?']]);
  const [started] = since(n).filter((c) => c.tag === 'orchestration.launchThread');
  assert.deepEqual([started.projectId, started.initialMessage.text], ['app', 'What is left to do?']);
  // It stays connected to the chats that got it, also to the new one.
  const kept = await find(sticky);
  assert.ok(kept.sent);
  assert.deepEqual(kept.links, ['chat:prices', 'chat:read', `chat:${started.threadId}`]);
  await b.act('sticky.set', { sticky, text: 'Something else' });
  assert.equal((await find(sticky)).sent, undefined, 'other words are a new idea');
});

test('one new chat can look at several others together', async () => {
  const to = ['chat:banners', 'chat:stuck', 'project:site'];
  const sticky = await idea('What do these have in common?', to);
  const n = b.t3.commands.length;
  const sent = await b.act('idea.send', { sticky, text: 'What do these have in common?', to, together: 'app' });
  assert.equal(sent.sent, 1);
  const calls = since(n);
  assert.equal(calls.filter((c) => c.type === 'message.dispatch').length, 0, 'nothing is written into the chats it is about');
  const [started] = calls.filter((c) => c.tag === 'orchestration.launchThread');
  assert.deepEqual([started.projectId, started.threadId], ['app', sent.chat]);
  const { text } = started.initialMessage;
  assert.match(text, /^What do these have in common\?\n/);
  assert.match(text, /\[Compare two banners\]\(t3-thread:\/\/v2\/test-environment\/banners\) \(waiting for me\)/);
  assert.match(text, /Last: Which one do you want\?/);
  assert.match(text, /Made: Bold \(`.+bold\.png`\); Calm/);
  assert.match(text, /\*\*Studio site\*\*, everything that is going on/);
  assert.equal(text.match(/Compare two banners/g).length, 1, 'a chat is named once, also when its project is picked too');
  assert.deepEqual((await find(sticky)).links, [...to, `chat:${sent.chat}`]);
});

test('an idea that did not reach anybody stays unsent', async () => {
  const sticky = await idea('Hello', ['chat:prices']);
  assert.equal((await b.act('idea.send', { sticky, text: '  ', to: ['chat:prices'] })).status, 400);
  assert.equal((await b.act('idea.send', { sticky, text: 'Hello', to: [] })).status, 400);
  assert.equal((await b.act('idea.send', { sticky, text: 'Hello', to: ['chat:nobody', 'folder:x'] })).status, 400);
  b.t3.state.refuse = 'Not now.';
  const refused = await b.act('idea.send', { sticky, text: 'Hello', to: ['chat:prices'] });
  b.t3.state.refuse = null;
  assert.match(refused.error, /Not now/);
  const kept = await find(sticky);
  assert.deepEqual([kept.sent, kept.links], [undefined, ['chat:prices']]);
});

test('connections are checked before they are kept', async () => {
  const sticky = await idea('Hi', ['chat:prices', 'chat:prices', 'nonsense', 7, 'project:app']);
  assert.deepEqual((await find(sticky)).links, ['chat:prices', 'project:app']);
  assert.equal((await b.act('sticky.set', { sticky, links: 'chat:prices' })).status, 400);
});

test('it knows which chats write to each other and who started one', async () => {
  const ask = b.talks.slots.projection;
  ask.messages[0].senderThreadId = 'banners';
  ask.messages[0].createdBy = 'agent';
  ask.messages.push({ id: 'slots-3', role: 'user', text: 'One more thing', createdBy: 'agent', senderThreadId: 'prices', attachments: [] });
  ask.visibleTurnItems.push({ item: { type: 'user_message', messageId: 'slots-3', runId: 'slots-run', completedAt: ago(1) } });
  b.t3.update('slots', { createdBy: 'agent', itemCount: 3, status: 'completed', activityRunStatus: null, latestRunCompletedAt: ago(0) });
  const slots = await until(async () => {
    const chat = await b.chat('slots');
    return chat.from?.length === 2 && chat;
  }, 'the links between the chats');
  assert.deepEqual([slots.from.sort(), slots.by], [['banners', 'prices'], 'banners']);
  assert.equal((await b.chat('banners')).by, undefined, 'you started this one');
});

test('an idea about a folder reaches what is going on in it', async () => {
  const { folder } = await b.act('folder.add', { project: 'app', name: 'Clients' });
  await b.act('chat.file', { chat: 'stuck', folder });
  await b.act('chat.file', { chat: 'long', folder });
  const sticky = await idea('Use the short names', [`folder:${folder}`, 'folder:nobody']);
  const n = b.t3.commands.length;
  const sent = await b.act('idea.send', { sticky, text: 'Use the short names', to: [`folder:${folder}`] });
  assert.deepEqual([sent.sent, sent.failed], [1, []]);
  assert.deepEqual(since(n).filter((c) => c.type === 'message.dispatch').map((c) => c.threadId), ['stuck'], 'the quiet chat in it is left alone');
  assert.ok((await find(sticky)).links.includes(`folder:${folder}`), 'it stays tied to the folder');
  const m = b.t3.commands.length;
  await b.act('idea.send', { sticky, text: 'Look at these', to: [`folder:${folder}`], together: 'app' });
  const [started] = since(m).filter((c) => c.tag === 'orchestration.launchThread');
  assert.match(started.initialMessage.text, /\*\*Booking app\*\*, folder “Clients”/);
  await b.act('folder.remove', { folder });
});

test('the page can name a new idea itself, so typing never waits', async () => {
  const id = 'idea-from-the-page';
  assert.equal((await b.act('sticky.add', { sticky: id, text: 'One', links: ['project:site', 'project:app'] })).sticky, id);
  await b.act('sticky.add', { sticky: id, text: 'One', links: ['project:site', 'project:app'] });
  await b.act('sticky.set', { sticky: id, text: 'One home for all' });
  const kept = (await b.state()).stickies.filter((s) => s.id === id);
  assert.deepEqual(kept.map((s) => [s.text, s.links]), [['One home for all', ['project:site', 'project:app']]], 'sent twice, kept once');
  await b.act('sticky.remove', { sticky: id });
  assert.equal(await find(id), undefined);
});

test('colours are yours', async () => {
  await b.act('settings', { color: { project: 'app', name: 'teal' } });
  assert.deepEqual((await b.state()).settings.colors, { app: 'teal' });
  await b.act('settings', { color: { project: 'app' } });
  assert.deepEqual((await b.state()).settings.colors, {});
});
