// A made-up workspace for the tests: two projects, one chat in every state, one that another chat started,
// and files to look at.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFakeT3 } from './fake-t3.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const ago = (minutes) => new Date(Date.now() - minutes * 60e3).toISOString();
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function until(check, what = 'it', ms = 10e3) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`waited too long for ${what}`);
    await sleep(40);
  }
}

// A one-page PDF with a line of text.
const pdf = () => {
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 600] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length 44 >>\nstream\nBT /F1 24 Tf 60 500 Td (Price list) Tj ET    \nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const at = parts.map((part, i) => {
    const start = out.length;
    out += `${i + 1} 0 obj\n${part}\nendobj\n`;
    return start;
  });
  const start = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`;
  return out;
};

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export function writeFiles(dir) {
  fs.mkdirSync(path.join(dir, 'out', '.hidden'), { recursive: true });
  const write = (name, body) => fs.writeFileSync(path.join(dir, name), body);
  write('out/bold.png', PIXEL);
  write('out/calm.png', PIXEL);
  write('out/home.html', '<!doctype html><title>Home</title><link rel="stylesheet" href="home.css"><body><h1>Studio Larkspur</h1></body>');
  write('out/home.css', 'h1 { color: teal }');
  write('out/.hidden/secret.css', 'nope');
  write('out/prices.pdf', pdf());
  write('out/plan.md', '# Launch plan\n\nFirst the banner, then the prices.\n');
  write('out/sizes.csv', 'page,size\nhome,"400 KB, about"\nprices,90 KB\n');
  write('secret.txt', 'not yours');
}

export function thread(id, projectId, title, more = {}) {
  return {
    id, projectId, title, createdBy: 'user', creationSource: 'web', createdAt: ago(600), updatedAt: ago(5), archivedAt: null, deletedAt: null, delegatedFrom: null, forkedFrom: null,
    lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: id }, modelSelection: { instanceId: 'claudeAgent', model: 'sample-model', options: [{ id: 'effort', value: 'high' }] },
    runtimeMode: 'full-access', interactionMode: 'default', worktreePath: null, status: 'completed', activityRunStatus: null, pendingBackgroundTasks: [], pendingRuntimeRequest: null, pendingGuestMessageCount: 0,
    latestRunId: `${id}-run`, latestRunRequestedAt: ago(20), latestRunStartedAt: ago(20), latestRunCompletedAt: ago(10), latestUserMessageAt: ago(20), lastVisitedAt: ago(30), itemCount: 2,
    settledOverride: null, pinnedAt: null, pinOrderKey: null, lastError: null, lastErrorClass: null, usageLimitResetAt: null, snoozedUntil: null, hasActionableProposedPlan: false, ...more,
  };
}

export const talk = (id, ask, answer, status = 'completed', from = null) => ({
  projection: {
    thread: { id }, runs: [{ id: `${id}-run`, status }], runtimeRequests: [],
    messages: [
      { id: `${id}-1`, role: 'user', text: ask, createdBy: from ? 'agent' : 'user', ...(from ? { senderThreadId: from } : {}), attachments: [] },
      { id: `${id}-2`, role: 'assistant', text: answer, createdBy: 'agent', attachments: [] },
    ],
    visibleTurnItems: [
      { item: { type: 'user_message', messageId: `${id}-1`, runId: `${id}-run`, completedAt: ago(20) } },
      { item: { type: 'assistant_message', messageId: `${id}-2`, runId: `${id}-run`, completedAt: ago(10) } },
    ],
  },
});

// One part of a long chat: what an agent said and when.
export const said = (id, minutes, text) => ({ item: { type: 'assistant_message', messageId: id, runId: `run-${id}`, text, startedAt: ago(minutes), completedAt: ago(minutes) } });

export function sample(dir) {
  const site = path.join(dir, 'site');
  writeFiles(site);
  const answers = {
    banners: `Two banners are ready.\n\n- [Bold](${site}/out/bold.png): big type, one button.\n- [Calm](${site}/out/calm.png): more air, softer colours.\n\nWhich one do you want?`,
    prices: `The price list is done: [Price list](${site}/out/prices.pdf). The page is [Home page](out/home.html), the plan is [Launch plan](out/plan.md) and the sizes are in [Sizes](out/sizes.csv).`,
    slots: 'Reading the calendar code.',
    read: 'All fine.',
    old: 'Done long ago.',
    stuck: 'It worked until here.',
    long: `The newest one: [Bold](${site}/out/bold.png)`,
  };
  const threads = [
    thread('banners', 'site', 'Compare two banners', { latestUserMessageAt: ago(19) }),
    thread('prices', 'site', 'Make a price list', { latestRunCompletedAt: ago(12) }),
    thread('slots', 'app', 'Show free slots', { createdBy: 'agent', status: 'running', activityRunStatus: 'running', latestRunCompletedAt: null, latestRunStartedAt: ago(3) }),
    thread('read', 'app', 'Check the footer', { lastVisitedAt: ago(1), pinnedAt: ago(50), pinOrderKey: 'c' }),
    thread('old', 'app', 'First sketch', { settledOverride: 'settled' }),
    thread('stuck', 'app', 'Import the clients', { status: 'failed', lastErrorClass: 'usage_limit', usageLimitResetAt: ago(-60) }),
    thread('long', 'app', 'A long chat', { latestRunCompletedAt: ago(26 * 60), lastVisitedAt: ago(1), updatedAt: ago(300) }),
    thread('helper', 'site', 'A helper agent', { lineage: { parentThreadId: 'banners', relationshipToParent: 'subagent', rootThreadId: 'banners' } }),
    thread('gone', 'site', 'An archived chat', { archivedAt: ago(100) }),
  ];
  const shell = {
    projects: [
      { id: 'site', title: 'Studio site', workspaceRoot: site, projectIcon: { kind: 'emoji', emoji: '🌿' }, archivedAt: null },
      { id: 'app', title: 'Booking app', workspaceRoot: path.join(dir, 'app'), projectIcon: { kind: 'monogram', text: 'BA', color: 'sky' }, archivedAt: null },
    ],
    threads,
  };
  const talks = Object.fromEntries(Object.entries(answers).map(([id, answer]) => [id, talk(id, 'Please do this', answer, id === 'slots' ? 'running' : 'completed', id === 'slots' ? 'banners' : null)]));
  // T3 sends only the newest part of a long chat. Two older parts wait behind it.
  Object.assign(talks.long, {
    hasMoreHistory: true,
    historyCursor: 'p1',
    older: {
      p1: { items: [said('l2', 200, `Then [Calm](${site}/out/calm.png) and [Bold](${site}/out/bold.png)`)], hasMoreHistory: true, nextCursor: 'p2' },
      p2: {
        items: [{ item: { type: 'dynamic_tool', id: 'l1', toolName: 'mcp__t3-code__html_render', runId: 'run-l1', startedAt: ago(400), completedAt: ago(400), input: { path: '/tmp/sketch.html' }, output: { htmlRender: { attachmentId: 'shown', title: 'First sketch', height: 300, heights: [[728, 500]] } } } }],
        hasMoreHistory: false,
        nextCursor: null,
      },
    },
  });
  return { site, shell, threads: talks };
}

// A chat on another machine: the line T3 has for it in its list, and what reading it gives.
export function farChat(projectId, title, { id = title, answer = 'All fine.', asked = 20, done = 10, seen = null, running = false, from = null, thread: more = {}, ...item } = {}) {
  const run = `${id}-run`;
  const base = talk(id, 'Please do this', answer, running ? 'running' : 'completed', from);
  const { projection: p } = base;
  p.thread = { id, title, projectId, lastVisitedAt: seen === null ? null : ago(seen), modelSelection: { instanceId: 'claudeAgent', model: 'claude-opus-5-6' }, ...more };
  p.runs = [{ id: run, ordinal: 1, status: running ? 'running' : 'completed', requestedAt: ago(asked), startedAt: ago(asked), completedAt: running ? null : ago(done) }];
  p.messages[0].createdAt = ago(asked);
  if (item.delegatedFrom) for (const one of [p.messages[0], p.visibleTurnItems[0].item]) Object.assign(one, { createdBy: 'agent', creationSource: 'mcp' }); // T3 does not say which chat wrote it
  p.messages[1].createdAt = ago(done);
  return {
    item: { projectId, title, status: running ? 'running' : 'completed', settled: false, pinned: false, snoozedUntil: null, createdBy: 'user', createdAt: ago(60), updatedAt: ago(running ? 0 : done), itemCount: 2, latestRunId: run, model: 'claude-opus-5-6', relationshipToParent: null, ...item },
    talk: base,
  };
}

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

// The folder of the topic chats, made up. The tests never look at the real one.
export const LISTS = {
  ideas: '# Ideas\n',
  money: '# Money\n- [open] Studio site | say yes to the yearly plan | needs: owner | by: 20 Jan 2099 | 2 Jan 2099, from you\n- [open] Booking app | compare two payment tools | needs: nobody | by: - | 1 Jan 2099, from you\n',
  design: '# Design\n- [open] Booking app | one set of icons | needs: nobody | by: - | 1 Jan 2099, from you\n',
  tech: '# Tech (also security)\n- [open] Studio site | renew the certificate | needs: owner, one click | by: 10 Jan 2099 | 1 Jan 2099, chat "Price list" t3-thread://v2/test-environment/prices\n- [doing] Booking app | faster pages; chat "Free slots" t3-thread://v2/test-environment/slots | needs: nobody | by: - | 1 Jan 2099, from you\n- [done 1 Jan 2099] general | sign in with two steps | needs: nobody | by: - | 1 Jan 2099, from you\n',
  marketing: '# Marketing\n- [later] general | a short film | needs: owner | by: - | 1 Jan 2099, from you\n',
  decisions: '# Decisions\n- [open] general | one day without meetings | needs: owner | by: - | 3 Jan 2099, from you\n',
};
export function writeLists(dir) {
  for (const name of ['lists', 'prompts']) fs.mkdirSync(path.join(dir, name), { recursive: true });
  for (const [name, text] of Object.entries(LISTS)) fs.writeFileSync(path.join(dir, 'lists', `${name}.md`), text);
  for (const name of ['ideas', 'money', 'design', 'tech', 'marketing']) fs.writeFileSync(path.join(dir, 'prompts', `${name}.md`), `You are the ${name} chat. Keep your list.\n`);
}

// Starts the real board against the stand-in T3, in its own empty folder.
export async function startBoard(extra = {}, { peers } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'first-brain-test-'));
  const made = sample(dir);
  const t3Home = path.join(dir, 't3');
  fs.mkdirSync(t3Home, { recursive: true });
  const t3 = await startFakeT3({ dir: t3Home, shell: made.shell, threads: made.threads, peers });
  fs.writeFileSync(path.join(t3Home, 'userdata', 'attachments', 'shown.html'), '<h1>First sketch</h1>');
  const conductor = path.join(dir, 'conductor');
  writeLists(conductor);
  const port = await freePort();
  const base = `http://localhost:${port}`;
  const env = { ...process.env, FIRST_BRAIN_PORT: String(port), FIRST_BRAIN_DATA: path.join(dir, 'data'), FIRST_BRAIN_T3_HOME: t3Home, FIRST_BRAIN_T3_BIN: t3.bin, FIRST_BRAIN_CONDUCTOR: conductor, ...extra };
  let child;
  let log = '';
  const start = async () => {
    child = spawn(process.execPath, [path.join(root, 'server.mjs')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => (log += d));
    child.stderr.on('data', (d) => (log += d));
    await until(() => fetch(`${base}/`).then(() => true, () => false), `the board to start\n${log}`);
  };
  const stop = () =>
    new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      child.on('exit', resolve);
      child.kill('SIGTERM');
    });
  await start();
  const key = fs.readFileSync(path.join(dir, 'data', 'key'), 'utf8').trim();
  const opened = await fetch(`${base}/?key=${key}`, { redirect: 'manual' });
  const cookie = opened.headers.get('set-cookie').split(';')[0];
  const get = (url, options = {}) => fetch(base + url, { ...options, headers: { cookie, ...options.headers } });
  const state = () => get('/api/state').then((r) => r.json());
  const board = {
    dir, conductor, base, key, cookie, t3, get, state, start, stop, port, site: made.site, talks: made.threads,
    log: () => log,
    saved: () => JSON.parse(fs.readFileSync(path.join(dir, 'data', 'board.json'), 'utf8')),
    chat: async (id) => (await state()).chats.find((c) => c.id === id),
    act: async (op, input = {}) => {
      const response = await get('/api/do', { method: 'POST', headers: { 'x-board': '1', 'content-type': 'application/json' }, body: JSON.stringify({ op, ...input }) });
      return { status: response.status, ...(await response.json()) };
    },
    // Waits until every chat was read once.
    ready: () =>
      until(async () => {
        const { chats, status } = await state();
        return status.state === 'online' && chats.length && chats.filter((c) => c.state !== 'done').every((c) => c.read);
      }, 'the chats to be read'),
    close: async () => {
      await stop();
      await t3.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
  return board;
}
