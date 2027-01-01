// The board with made-up chats, to try it without T3 Code: npm run demo
// A stand-in for T3 (test/fake-t3.mjs) plays a busy week: one chat leads and hands out work, others finish, ask, and answer you.
// Nothing leaves this machine and no agent runs.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findChrome } from '../lib/config.mjs';
import { startFakeT3 } from '../test/fake-t3.mjs';
import { farChat, sleep, until } from '../test/sample.mjs';
import { writeLists } from './lists.mjs';
import { filed, folders, world } from './world.mjs';

const root = path.dirname(import.meta.dirname);
const port = process.env.FIRST_BRAIN_PORT || '4748';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-brain-demo-'));
fs.mkdirSync(path.join(dir, 't3'));
const w = world(path.join(dir, 'files'));
const inHours = (h) => new Date(Date.now() + h * 3600e3).toISOString();

// ---- other devices ----

const titleOf = (id) => w.shell.projects.find((p) => p.id === id).title;
const project = (id, title) => ({ id, title, workspaceRoot: `/Users/anna/${id}`, archivedAt: null });
const load = (cpuUsedPercent, memoryAvailableGb, memoryTotalGb, diskFreeGb) => ({ pressure: { memory: 'none', cpu: 'none', io: 'none', disk: 'none' }, cpuCount: 8, cpuUsedPercent, memoryAvailableGb, memoryTotalGb, diskFreeGb });
const peers = [
  {
    id: 'mac-env', label: 'MacBook Air', up: true, urls: ['https://a1b2.t3coderelay.com'], platform: { os: 'darwin', arch: 'arm64', machine: 'laptop' }, machine: load(23, 9.1, 16, 212), ends: inHours(30 * 24),
    projects: [project('m-fern', titleOf('fern')), project('m-pod', 'Podcast')],
    chats: {
      store: farChat('m-fern', 'fern_App Store pictures', { id: 'store', done: 8, answer: 'Six pictures are ready in both sizes.\n\nShall I use the green set or the cream set?' }),
      mic: farChat('m-pod', 'Clean up the second episode', { id: 'mic', running: true, asked: 4, answer: 'Taking out the hum of the fridge.' }),
      notes: farChat('m-pod', 'Show notes for episode one', { id: 'notes', done: 34, answer: 'The show notes are written, with seven links and the chapter times.' }),
    },
  },
  {
    id: 'mini-env', label: 'Mac mini', up: true, urls: ['https://mini.tail1234.ts.net'], platform: { os: 'darwin', arch: 'arm64', machine: 'mac-mini' }, machine: load(61, 3.9, 24, 38), ends: inHours(4 * 24),
    projects: [project('i-tern', titleOf('tern'))],
    chats: { night: farChat('i-tern', 'Nightly backup of the office', { id: 'night', running: true, asked: 12, answer: 'Copying the third disk.' }) },
  },
  { id: 'pc-env', label: 'Office PC', up: false, urls: ['https://office.tail1234.ts.net'], reached: inHours(-20), projects: [], chats: {}, ends: inHours(22 * 24) },
];

// ---- this server ----

const t3 = await startFakeT3({ dir: path.join(dir, 't3'), shell: w.shell, threads: w.threads, peers });
t3.state.own = { label: 'my-server', platform: { os: 'linux', arch: 'x64', machine: 'cloud' }, machine: load(21, 6.5, 12.2, 94) };

const MODELS = [['claude-opus-5-6', 'high'], ['claude-opus-5-6', 'xhigh'], ['claude-fable-5-2', 'high'], ['gpt-6.3', 'medium'], ['gemini-4-neon', 'low'], ['claude-sonnet-5-5', 'medium']];
w.shell.threads.forEach((t, i) => {
  const [model, effort] = MODELS[(i * 5) % MODELS.length];
  t3.update(t.id, { modelSelection: { instanceId: 'demo', model, options: [{ id: 'effort', value: effort }] } });
});
const plan = (driver, displayName, windows) => ({ driver, instanceId: driver, displayName, enabled: true, installed: true, usageLimits: { checkedAt: inHours(-0.05), windows } });
t3.providers([
  plan('codex', 'Codex', [{ id: 'w', kind: 'weekly', label: 'Weekly', usedPercent: 31, resetsAt: inHours(120) }]),
  plan('claudeAgent', 'Claude', [{ id: 's', kind: 'session', label: 'Session', usedPercent: 42, windowDurationMins: 300, resetsAt: inHours(2.4) }, { id: 'w', kind: 'weekly', label: 'Weekly', usedPercent: 64, resetsAt: inHours(41) }]),
]);

// ---- the board ----

const env = { ...process.env, FIRST_BRAIN_PORT: port, FIRST_BRAIN_DATA: path.join(dir, 'data'), FIRST_BRAIN_T3_HOME: path.join(dir, 't3'), FIRST_BRAIN_T3_BIN: t3.bin, FIRST_BRAIN_CONDUCTOR: writeLists(path.join(dir, 'conductor'), path.join(root, 'examples', 'conductor', 'prompts')), FIRST_BRAIN_CHROME: findChrome(path.join(os.homedir(), '.t3')) ?? '' };
const board = spawn(process.execPath, [path.join(root, 'server.mjs')], { env, stdio: ['ignore', 'ignore', 'inherit'] });
let over = false;
async function stop(code = 0) {
  if (over) return;
  over = true;
  board.kill('SIGTERM');
  await Promise.race([new Promise((resolve) => board.once('close', resolve)), sleep(4000)]);
  await t3.close();
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(code);
}
process.on('SIGINT', () => stop());
process.on('SIGTERM', () => stop());
board.on('close', (code) => {
  if (!over) console.error(`The board stopped. Is port ${port} in use? FIRST_BRAIN_PORT=5000 npm run demo takes another one.`);
  stop(code || 1);
});

const base = `http://localhost:${port}`;
const keyFile = path.join(dir, 'data', 'key');
// Something else may live on that port already: then the board stops by itself, and its key opens nothing there.
await until(() => fs.existsSync(keyFile) && fetch(base).then(() => true, () => false), 'the board', 20e3);
const key = fs.readFileSync(keyFile, 'utf8').trim();
const cookie = (await fetch(`${base}/?key=${key}`, { redirect: 'manual' })).headers.get('set-cookie')?.split(';')[0];
if (!cookie) await sleep(5000); // the board says why, and stop() ends this
const act = (op, input = {}) => fetch(`${base}/api/do`, { method: 'POST', headers: { cookie, 'x-board': '1', 'content-type': 'application/json' }, body: JSON.stringify({ op, ...input }) }).then((r) => r.json());
await until(() => fetch(`${base}/api/state`, { headers: { cookie } }).then((r) => r.json()).then((s) => s.chats?.length >= 30), 'the chats', 30e3);
for (const [id, name] of folders) {
  const { folder } = await act('folder.add', { project: id, name });
  for (const [chat, p, f] of filed) if (p === id && f === name) await act('chat.file', { chat, folder });
}
for (const [id, name] of [['loose', 'sky'], ['fern', 'cream'], ['harbor', 'yellow'], ['north', 'mint'], ['tern', 'clay']]) await act('settings', { color: { project: id, name } });
await act('settings', { order: ['loose', 'fern', 'harbor', 'tern', 'north'] });
await act('sticky.add', { text: 'The scanner could work for the rowing club too: scan a boat, see who has it', links: ['chat:scanner', 'project:harbor'] });
await act('studio.seat', { seat: 'conductor', chat: 'planner' });
console.log(`\n  First Brain with made-up chats:\n\n  ${base}/?key=${key}\n\n  Ctrl C stops it and removes everything.\n`);

// ---- life ----

const say = (id, message, item) => {
  const { projection } = w.threads[id];
  projection.messages.push({ attachments: [], ...message });
  projection.visibleTurnItems.push({ item: { messageId: message.id, completedAt: new Date().toISOString(), ...item } });
};
const count = (id) => (t3.thread(id).itemCount ?? 0) + 1;
let n = 0;
/** The chat that leads gives work to another one. */
function hand(id, text) {
  const now = new Date().toISOString();
  const run = `demo-${++n}`;
  w.threads[id].projection.runs = [{ id: run, status: 'running' }];
  say(id, { id: `ask-${n}`, role: 'user', text, createdBy: 'agent', senderThreadId: 'planner' }, { type: 'user_message', runId: run, senderThreadId: 'planner', createdBy: 'agent', creationSource: 'mcp' });
  t3.update(id, { status: 'running', activityRunStatus: 'running', latestRunId: run, latestRunRequestedAt: now, latestRunStartedAt: now, latestRunCompletedAt: null, latestUserMessageAt: now, itemCount: count(id) });
}
function done(id, text) {
  const run = t3.thread(id).latestRunId;
  say(id, { id: `said-${++n}`, role: 'assistant', text, createdBy: 'agent' }, { type: 'assistant_message', runId: run });
  t3.update(id, { status: 'completed', activityRunStatus: null, latestRunCompletedAt: new Date().toISOString(), itemCount: count(id) });
}
const WEEK = [
  ['photos', 'Pick the twelve best photos of the year.', 'Twelve photos are picked, one for each month.'],
  ['rules', 'Take out the four rules that contradict each other.', 'Four rules are gone. Nothing else changed.'],
  ['light', 'Add the hours of daylight to the room list.', 'Every room has its hours now.'],
  ['qr', 'Put the payment code on the poster.', 'The poster is ready. Shall I send it to the printer?'],
  ['backup', 'Make the second copy tonight.', 'The second copy is done and was read back once.'],
  ['dashboard', 'Show the new cooks of this week first.', 'New cooks stand at the top now.'],
];
// What you write yourself gets an answer too.
let read = t3.commands.length;
setInterval(() => {
  for (const c of t3.commands.slice(read)) {
    const id = c.type === 'message.dispatch' || c.tag === 'orchestration.launchThread' ? c.threadId : null;
    if (id) setTimeout(() => w.threads[id] && done(id, 'This is the demo, so no agent reads this. On your own board your message goes to the real chat in T3 Code, and its answer appears here.'), 5000);
  }
  read = t3.commands.length;
}, 400).unref();
for (let i = 0; !over; i++) {
  const [a, b] = [WEEK[(i * 2) % WEEK.length], WEEK[(i * 2 + 1) % WEEK.length]];
  await sleep(i ? 12e3 : 6e3);
  hand(a[0], a[1]);
  hand(b[0], b[1]);
  await sleep(14e3);
  done(a[0], a[2]);
  await sleep(6e3);
  done(b[0], b[2]);
}
