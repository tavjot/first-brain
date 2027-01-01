// Reads one chat and works out what it said and what it made: pictures, pages, PDFs, documents, videos, links.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const KINDS = {
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', gif: 'image', avif: 'image', svg: 'image',
  html: 'page', htm: 'page',
  pdf: 'pdf',
  md: 'doc', markdown: 'doc', txt: 'doc',
  csv: 'table', tsv: 'table',
  mp4: 'video', webm: 'video', mov: 'video', m4v: 'video',
  mp3: 'audio', wav: 'audio', m4a: 'audio',
  docx: 'file', xlsx: 'file', pptx: 'file', zip: 'file',
};
// Plain mentions of a file count only for things you look at. Documents need a real link.
const LOOK_AT = new Set(['image', 'page', 'pdf', 'video']);
// Files that steer agents are not results.
const NOT_RESULTS = /(^|\/)(CLAUDE|AGENTS|SKILL|MEMORY|GEMINI)\.md$|\/\.(claude|codex|gemini|git|agents|cursor)\/|\/node_modules\//;

const LINK = /(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*(<[^>\n]+>|[^\s()]+(?:\([^\s()]*\)[^\s()]*)*)(?:\s+"[^"]*")?\s*\)/g;
const BARE = /(?<![\w/(<[\]=:.-])(\/(?:home|tmp|srv|Users|var|opt|mnt)\/[^\s`'"<>|*()[\]]+\.([a-z0-9]{2,5}))(?![\w/])/gi;
const ARTIFACT = /https:\/\/claude\.ai\/(?:[\w-]+\/)*artifacts?\/[\w-]+/g;

export const resultId = (threadId, target) =>
  crypto.createHash('sha256').update(`${threadId}\n${target}`).digest('base64url').slice(0, 16);

export const kindOf = (file) => KINDS[path.extname(file).slice(1).toLowerCase()] ?? null;

// Turns a link from a chat into a real file on this machine, or null.
export function resolveFile(link, base, home) {
  let target = link.replace(/^<|>$/g, '').replace(/^file:\/\//, '');
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return null;
  try {
    target = decodeURIComponent(target);
  } catch {}
  if (target.startsWith('~/')) target = path.join(home, target.slice(2));
  const tries = [target, target.replace(/[?#].*$/, ''), target.replace(/:\d+(?:-\d+)?(?::\d+)?$/, '')];
  for (const attempt of new Set(tries)) {
    if (!path.isAbsolute(attempt) && !base) continue;
    const file = path.resolve(base || '/', attempt);
    try {
      const stat = fs.statSync(file);
      if (stat.isFile()) return { file, stat };
    } catch {}
  }
  return null;
}

const stripCode = (text) => text.replace(/```[\s\S]*?(?:```|$)/g, ' ');

const capital = (text) => (/^[a-z]+(\s|$)/.test(text) ? text[0].toUpperCase() + text.slice(1) : text);

const niceName = (file) =>
  capital(
    path
      .basename(file)
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/_+/g, ' ')
      .replace(/(?<!\d)-|-(?!\d)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || path.basename(file),
  );

const cleanTitle = (text, file) => {
  const title = text.replace(/[`*_~]/g, '').replace(/\s+/g, ' ').trim();
  const isName = title.includes(path.basename(file)) || /^[~/]/.test(title) || /^(here|this|link|open|file|image|picture|screenshot)$/i.test(title);
  if (!title || isName) return niceName(file);
  return capital(title.length > 90 ? `${title.slice(0, 88).trimEnd()}…` : title);
};

const shorten = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const words = (markdown) => plainText(markdown).replace(/\s+/g, ' ').trim();
const cellsOf = (row) => row.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/);

// What the chat says about a result right next to its link: the words after "Name:", or the
// other cells of its table row, like "Good" and "Catch".
function aboutLink(text, from, to) {
  const start = text.lastIndexOf('\n', from - 1) + 1;
  const stop = text.indexOf('\n', to);
  const end = stop < 0 ? text.length : stop;
  if (/^\s*\|.*\|\s*$/.test(text.slice(start, end))) {
    const above = text.slice(0, start).split('\n').slice(0, -1);
    let top = above.length;
    while (top > 0 && /^\s*\|/.test(above[top - 1])) top--;
    if (top === above.length) return [];
    const head = cellsOf(above[top]).map(words);
    let at = 0;
    return cellsOf(text.slice(start, end))
      .map((cell, i) => {
        const here = start + text.slice(start, end).indexOf(cell, at);
        at = here - start + cell.length;
        const own = from >= here && from < here + cell.length;
        return { label: shorten(head[i] ?? '', 24), text: own ? '' : shorten(words(cell), 180) };
      })
      .filter((c) => c.text.length > 1 && !/^#?\d*$/.test(c.text) && !/^(#|no\.?|nr\.?)$/i.test(c.label))
      .slice(0, 4);
  }
  const rest = text.slice(to, end);
  const inside = /^[*_]{0,3}\s*\(([^()[\]]{3,120})\)/.exec(rest)?.[1];
  if (inside) return [{ text: capital(words(inside)) }];
  const after = /^[*_]{0,3}(?:\s*:[*_]{0,3}|\s+[-–—])\s+(.+)$/.exec(rest)?.[1];
  if (!after) return [];
  let said = '';
  for (const part of after.split(/(?<=[.!?])\s+/)) {
    if (part.includes('](') || (said && said.length + part.length > 200)) break;
    said += `${said ? ' ' : ''}${part}`;
  }
  said = words(said);
  return said.length > 5 ? [{ text: shorten(capital(said), 220) }] : [];
}

// Every file and artifact a message points at.
export function findInText(text, { base, home }) {
  const found = [];
  const plain = stripCode(text);
  const rest = plain.replace(LINK, (whole, bang, label, link, at) => {
    const about = () => aboutLink(plain, at, at + whole.length);
    const hit = resolveFile(link, base, home);
    if (hit) {
      const kind = kindOf(hit.file);
      if (kind && !NOT_RESULTS.test(hit.file)) found.push({ kind, path: hit.file, title: cleanTitle(label, hit.file), shown: bang === '!', about: about() });
    } else {
      const artifact = link.match(ARTIFACT)?.[0];
      if (artifact) found.push({ kind: 'link', url: artifact, title: capital(label.trim() || 'Claude artifact'), about: about() });
    }
    return ' ';
  });
  for (const m of rest.matchAll(BARE)) {
    const kind = KINDS[m[2].toLowerCase()];
    if (!LOOK_AT.has(kind) || NOT_RESULTS.test(m[1])) continue;
    const hit = resolveFile(m[1], base, home);
    if (hit) found.push({ kind, path: hit.file, title: niceName(hit.file) });
  }
  for (const m of rest.matchAll(ARTIFACT)) found.push({ kind: 'link', url: m[0], title: 'Claude artifact' });
  return found;
}

// Points the file links in a message at the results on the board. Links to other files on
// this machine become plain text, because the browser could not open them anyway.
export function withResultLinks(text, threadId, { base, home }, known) {
  const parts = text.split(/(```[\s\S]*?(?:```|$))/);
  return parts
    .map((part, i) =>
      i % 2
        ? part
        : part.replace(LINK, (whole, bang, label, link) => {
            const hit = resolveFile(link, base, home);
            if (hit) {
              const id = resultId(threadId, hit.file);
              return known.has(id) ? `${bang}[${label || niceName(hit.file)}](#r/${id})` : `**${label || path.basename(hit.file)}**`;
            }
            return /^<?(?:https?:|mailto:|t3-thread:|#)/i.test(link) ? whole : `**${label}**`;
          }),
    )
    .join('');
}

const isTool = (item, name) => item.type === 'dynamic_tool' && typeof item.toolName === 'string' && item.toolName.endsWith(name);

const LIVE_RUN = new Set(['preparing', 'queued', 'starting', 'running', 'waiting']);

/**
 * Turns a chat snapshot from T3 into what the board shows:
 * messages to read, results to look at, and one line that says where things stand.
 */
export function readChat(snapshot, { home, attachments, base }) {
  const { projection } = snapshot;
  const threadId = projection.thread.id;
  const texts = new Map(projection.messages.map((m) => [m.id, m]));
  const runs = new Map((projection.runs ?? []).map((r) => [r.id, r]));
  const messages = [];
  const results = new Map();

  const addResult = (hit, runId, at) =>
    put(results, {
      id: resultId(threadId, hit.path ?? hit.url),
      kind: hit.kind,
      title: hit.title,
      ...(hit.path ? { path: hit.path } : { url: hit.url }),
      ...(hit.source ? { source: hit.source } : {}),
      ...(hit.width ? { width: hit.width, height: hit.height } : {}),
      shown: Boolean(hit.shown),
      about: hit.about ?? [],
      firstAt: at,
      at,
      run: runId,
    });

  let from = null;
  let until = null;
  const senders = new Set(); // other chats that wrote here
  let gave = null; // the newest message from another chat
  const gives = {}; // the newest message of each of them: { at, run }
  let own = null; // the newest message from you
  let opened = null; // the oldest message in this part, and the chat that wrote it, if it was one
  for (const { item } of projection.visibleTurnItems) {
    const at = item.completedAt ?? item.startedAt ?? item.updatedAt;
    const began = item.startedAt ?? at;
    if (began && (!from || began < from)) from = began;
    if (began && (!until || began > until)) until = began;
    if (item.type === 'user_message') {
      const message = texts.get(item.messageId);
      const text = message?.text || item.text || '';
      const sender = item.senderThreadId ?? message?.senderThreadId ?? null;
      if (sender && sender !== threadId) {
        senders.add(sender);
        if (at && (!gave || at > gave.at)) gave = { at, by: sender };
        if (at && !(gives[sender]?.at > at)) gives[sender] = { at, run: item.runId ?? null };
      }
      if (began && (!opened || began < opened.at)) opened = { at: began, by: sender };
      const from = message?.createdBy === 'agent' || item.createdBy === 'agent' ? (item.creationSource === 'mcp' ? 'chat' : 'system') : 'you';
      if (from === 'you' && at && !(own?.at > at)) own = { at, run: item.runId ?? null };
      messages.push({ id: item.messageId, role: 'user', from, text: cleanUserText(text), at, run: item.runId, ...(sender ? { by: sender } : {}), pictures: userPictures(message, attachments) });
    } else if (item.type === 'assistant_message' || isTool(item, 'send_to_user')) {
      const text = item.type === 'assistant_message' ? texts.get(item.messageId)?.text || item.text || '' : item.input?.message || '';
      if (!text.trim()) continue;
      messages.push({ id: item.messageId ?? item.id, role: 'agent', text, at, run: item.runId, pinned: item.type !== 'assistant_message' });
      for (const hit of findInText(text, { base, home })) addResult(hit, item.runId, at);
    } else if (isTool(item, 'html_render') && item.output?.htmlRender) {
      const shown = item.output.htmlRender;
      const file = path.join(attachments, `${path.basename(String(shown.attachmentId))}.html`);
      if (!fs.existsSync(file)) continue;
      const size = pageSize(shown);
      addResult({ kind: 'page', path: file, title: shown.title || 'Page', source: item.input?.path, shown: true, ...size }, item.runId, at);
    }
  }

  // Agents write many short updates while they work. Keep them, but mark which message is the answer.
  const lastOfRun = new Map();
  for (const m of messages) if (m.role === 'agent') lastOfRun.set(m.run, m.id);
  for (const m of messages) {
    if (m.role !== 'agent') continue;
    const run = runs.get(m.run);
    const final = lastOfRun.get(m.run) === m.id && !LIVE_RUN.has(run?.status);
    m.answer = m.pinned || final;
    if (final && run?.startedAt && run.completedAt) m.took = Math.max(0, Date.parse(run.completedAt) - Date.parse(run.startedAt));
    delete m.pinned;
  }

  const agentMessages = messages.filter((m) => m.role === 'agent');
  const last = agentMessages.at(-1);
  const answer = messages.at(-1)?.answer ? messages.at(-1) : null;
  const request = (projection.runtimeRequests ?? []).filter((r) => r.status === 'pending').at(-1);
  return {
    messages,
    results: [...results.values()],
    line: last ? oneLine(last.text) : '',
    lineRun: last?.run ?? null,
    ask: answer ? question(answer.text) : '',
    question: request ? readQuestion(projection, request) : '',
    more: Boolean(snapshot.hasMoreHistory),
    from, // when the oldest and the newest thing in this part of the chat began
    until,
    senders: [...senders],
    opened,
    gave,
    gives,
    own,
  };
}

// Puts a result last, so the list keeps the order of the newest message that names each one.
function put(results, r) {
  const known = results.get(r.id);
  results.delete(r.id);
  results.set(
    r.id,
    known
      ? { ...r, title: known.shown && !r.shown ? known.title : r.title, shown: r.shown || known.shown, about: r.about?.length ? r.about : known.about, firstAt: known.firstAt < r.firstAt ? known.firstAt : r.firstAt }
      : r,
  );
}

// Results from several readings of the same chat as one list, oldest first.
export function mergeResults(...lists) {
  const results = new Map();
  for (const r of lists.flat().sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))) put(results, r);
  return [...results.values()];
}

// The widest measured size of a shown page, at the width T3 shows it on a desktop.
function pageSize(shown) {
  const width = 728;
  const at = (shown.heights ?? []).find(([w]) => w >= width);
  return { width, height: Math.max(80, Math.min(20000, Math.round(at?.[1] ?? shown.height ?? 600))) };
}

const cleanUserText = (text) => text.replace(/!?\[[^\]]*\]\(t3-context:\/\/[^)]*\)/g, '').replace(/[ \t]{2,}/g, ' ').trim();

function userPictures(message, dir) {
  const out = [];
  for (const a of message?.attachments ?? []) {
    if (a.type !== 'image' || typeof a.id !== 'string') continue;
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[a.mimeType];
    if (!ext) continue;
    const base = path.join(dir, path.basename(a.id));
    const file = [ext, ext === 'jpg' ? 'jpeg' : ext].map((e) => `${base}.${e}`).find((f) => fs.existsSync(f));
    if (file) out.push({ path: file, name: a.name || 'Picture' });
  }
  return out;
}

function readQuestion(projection, request) {
  const item = projection.visibleTurnItems.map((v) => v.item).find((i) => i.nodeId === request.nodeId || i.requestId === request.id);
  const questions = item?.questions ?? item?.input?.questions;
  if (Array.isArray(questions) && questions[0]?.question) return String(questions[0].question);
  return typeof item?.title === 'string' ? item.title : '';
}

// Markdown reduced to plain words.
export function plainText(markdown) {
  return stripCode(markdown)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, ' ')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, '')
    .replace(/[`*]|~~|(?<!\w)_|_(?!\w)/g, '')
    .replace(/\|/g, ' ');
}

function oneLine(markdown) {
  const line = plainText(markdown)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .find((l) => l.length > 2);
  return !line ? '' : line.length > 200 ? `${line.slice(0, 198).trimEnd()}…` : line;
}

const ASKING = 4000; // a question is shown whole, this only stops something that is none
// The question an answer ends on, if it asks one. Looks only at the closing lines, so a
// question the agent already answered further up does not count.
export function question(markdown) {
  const lines = plainText(markdown)
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 2);
  const tail = lines.slice(-Math.max(12, Math.ceil(lines.length * 0.35)));
  const asking = tail.findLast((l) => /\?(?=\s|$|["”')\]])/.test(l) && !/^["“'].*["”']$/.test(l) && l.length > 12);
  if (!asking) return '';
  return asking.length > ASKING ? `${asking.slice(0, ASKING - 1).trimEnd()}…` : asking;
}
