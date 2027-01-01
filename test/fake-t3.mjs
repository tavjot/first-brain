// A stand-in for T3 Code, so tests never touch real chats. It answers like T3 does:
// one live channel, one snapshot per chat, and it writes down every command it gets.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const frame = (text) => {
  const body = Buffer.from(text);
  const head = body.length < 126 ? Buffer.from([0x81, body.length]) : body.length < 65536 ? Buffer.from([0x81, 126, body.length >> 8, body.length & 255]) : Buffer.alloc(10);
  if (head.length === 10) {
    head[0] = 0x81;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(body.length), 2);
  }
  return Buffer.concat([head, body]);
};

// Reads the short text messages a browser or Node sends.
function reader(onText, onClose) {
  let buffer = Buffer.alloc(0);
  return (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 6) {
      const op = buffer[0] & 15;
      let length = buffer[1] & 127;
      let at = 2;
      if (length === 126) {
        length = buffer.readUInt16BE(2);
        at = 4;
      } else if (length === 127) {
        length = Number(buffer.readBigUInt64BE(2));
        at = 10;
      }
      if (buffer.length < at + 4 + length) return;
      const mask = buffer.subarray(at, at + 4);
      const body = Buffer.from(buffer.subarray(at + 4, at + 4 + length));
      for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
      buffer = buffer.subarray(at + 4 + length);
      if (op === 8) onClose();
      else if (op === 1) onText(body.toString('utf8'));
    }
  };
}

// peers: the other machines it is linked to, { id, label, up, urls, reached, platform, machine, projects, chats: { id: { item, talk } } }. Tests change them as they go.
export async function startFakeT3({ dir, shell, threads, port = 0, react = true, peers = [] }) {
  const commands = [];
  const sockets = new Set();
  const streams = new Map();
  const configs = new Map();
  const reads = [];
  const byId = new Map(shell.threads.map((t) => [t.id, t]));
  const lines = new Map(); // who listens to a chat of another machine: request -> { socket, peer, chat }
  const asked = []; // what was asked about other machines
  const revoked = [];
  const state = { peers, letIn: true, old: false, own: { label: 'test-server', platform: { os: 'linux', arch: 'x64', machine: 'cloud' } }, connect: true, refuse: null, down: false, config: { providers: [] } }; // config: what it says about its providers, null when it is too old for that

  const push = (value) => {
    for (const [socket, id] of streams) socket.write(frame(JSON.stringify({ _tag: 'Chunk', requestId: id, values: [value] })));
  };
  // T3 has asked the providers again.
  const providers = (list) => {
    state.config = { providers: list };
    for (const [socket, id] of configs) socket.write(frame(JSON.stringify({ _tag: 'Chunk', requestId: id, values: [{ version: 1, type: 'providerStatuses', payload: { providers: list } }] })));
  };
  const endConfig = () => { for (const [socket, id] of configs) socket.write(frame(JSON.stringify({ _tag: 'Exit', requestId: id, exit: { _tag: 'Failure', cause: [{ _tag: 'Interrupt' }] } }))); };
  const update = (id, change) => {
    const thread = { ...byId.get(id), ...change, updatedAt: new Date().toISOString() };
    byId.set(id, thread);
    push({ kind: 'thread.updated', location: 'active', thread });
    return thread;
  };

  // Something happened in a chat on another machine.
  const peerEvent = (chat, event) => {
    for (const [id, line] of lines) if (line.chat === chat) line.socket.write(frame(JSON.stringify({ _tag: 'Chunk', requestId: id, values: [{ kind: 'event', event }] })));
  };
  // T3's own tools, as far as the board may ask for them.
  const tool = (name, { environmentId, settled }) => {
    asked.push({ name, environmentId });
    if (name === 't3_environment_links') return { links: state.peers.map((p) => ({ environmentId: p.id, label: p.label, status: p.up ? 'reachable' : 'unreachable', access: 'full-access', expiresAt: p.ends ?? null, lastError: null })) };
    const about = (p) => ({ environmentId: p.id, label: p.label, serverVersion: '0.1.14', platform: p.platform ?? { os: 'unknown', arch: 'other' }, preferences: {}, ...(p.machine ? { machine: p.machine } : {}) });
    if (name === 't3_environment_read' && !environmentId) return about({ id: 'test-environment', ...state.own });
    const peer = state.peers.find((p) => p.id === environmentId);
    if (!peer?.up) return { code: 'orchestration_error', message: 'It did not answer. It may be offline or asleep.' };
    if (name === 't3_environment_read') return about(peer);
    if (name === 't3_project_list') return { projects: peer.projects, nextCursor: null };
    if (name === 't3_thread_list') return { threads: Object.entries(peer.chats).map(([threadId, { item }]) => ({ threadId, ...item })).filter((t) => settled === undefined || Boolean(t.settled) === settled), nextCursor: null };
    return { code: 'capability_denied', message: 'This session has read-only access.' };
  };
  const outside = async (req, url, answer) => {
    let text = '';
    for await (const part of req) text += part;
    const body = req.headers['content-type']?.includes('json') ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text));
    if (url.pathname === '/oauth/mcp/register') return answer({ client_id: 'client' }, 201);
    if (url.pathname === '/oauth/mcp/decision') {
      const { authorization: a, decision: d } = body;
      if (!state.letIn || d.code !== 'once-code' || d.access !== 'read-only') return answer({ message: 'Not allowed.' }, 403);
      return answer({ redirectTo: `${a.redirect_uri}?code=secret&state=${encodeURIComponent(a.state)}` });
    }
    if (url.pathname === '/oauth/mcp/token') return answer({ access_token: 'reader-token', token_type: 'Bearer', scope: 'orchestration:read' });
    if (url.pathname === '/oauth/mcp/revoke') return revoked.push(body.token), answer({});
    if (req.headers.authorization !== 'Bearer reader-token') return answer({}, 401);
    if (body.id === undefined) return answer({}, 202);
    const said = body.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: {} } : null;
    const result = said ?? tool(body.params.name, body.params.arguments);
    answer({ jsonrpc: '2.0', id: body.id, result: said ?? { structuredContent: result, content: [], isError: Boolean(result.code) } });
  };

  const handle = (command) => {
    const now = new Date().toISOString();
    const id = command.threadId;
    if (!byId.has(id)) return { error: 'Thread not found.' };
    if (command.type === 'thread.pin') update(id, { pinnedAt: now, pinOrderKey: 'm', snoozedUntil: null, snoozedAt: null, ...(byId.get(id).settledOverride === 'settled' ? { settledOverride: 'active', settledAt: null } : {}) });
    if (command.type === 'thread.unpin') update(id, { pinnedAt: null, pinOrderKey: null });
    if (command.type === 'thread.settle') update(id, { settledOverride: 'settled', settledAt: now, pinnedAt: null, pinOrderKey: null, snoozedUntil: null, snoozedAt: null });
    if (command.type === 'thread.unsettle') update(id, { settledOverride: 'active', settledAt: null });
    if (command.type === 'thread.snooze') update(id, { snoozedUntil: command.snoozedUntil, snoozedAt: now });
    if (command.type === 'thread.unsnooze') update(id, { snoozedUntil: null, snoozedAt: null });
    if (command.type === 'thread.visit') update(id, { lastVisitedAt: command.visitedAt });
    if (command.type === 'message.dispatch') {
      const run = `run-${crypto.randomUUID()}`;
      const chat = threads[id];
      chat.projection.messages.push({ id: command.messageId, role: 'user', text: command.text, createdBy: 'user', attachments: [] });
      chat.projection.visibleTurnItems.push({ item: { type: 'user_message', messageId: command.messageId, runId: run, completedAt: now } });
      update(id, { status: 'running', activityRunStatus: 'running', latestRunId: run, latestRunRequestedAt: now, latestRunStartedAt: new Date(Date.now() + 5).toISOString(), latestRunCompletedAt: null, latestUserMessageAt: now, itemCount: (byId.get(id).itemCount ?? 0) + 1 });
    }
    return {};
  };

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const answer = (value, status = 200) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    // What its command says, which asks here.
    if (url.pathname === '/say/ways') return answer(state.peers.map((p) => ({ environmentId: p.id, label: p.label, urls: p.urls ?? ['http://127.0.0.1:13773'], status: p.up ? 'reachable' : 'unreachable', lastReachedAt: p.reached ?? null })));
    if (url.pathname === '/say/connect') return answer({ desired: state.connect, linked: true, revoked: false });
    if (state.down) return answer({}, 503);
    if (url.pathname === '/.well-known/t3/environment') return answer({ environmentId: 'test-environment', serverVersion: 'test', orchestrationProtocolVersion: state.protocol, ...state.own });
    if (url.pathname.startsWith('/oauth/mcp/') || url.pathname === '/mcp') return void outside(req, url, answer);
    const [, name, what] = /^\/api\/orchestration\/threads\/([^/]+)\/(bounded|history)$/.exec(url.pathname) ?? [];
    if (req.headers.authorization !== 'Bearer test-token') return answer({}, 401);
    const chat = name && threads[decodeURIComponent(name)];
    if (!chat) return answer({}, 404);
    if (what === 'bounded') {
      reads.push(decodeURIComponent(name));
      const { older, ...newest } = chat;
      return answer(newest);
    }
    // Older parts, if the test gave this chat some.
    const cursor = url.searchParams.get('cursor');
    reads.push(`${decodeURIComponent(name)} ${cursor}`);
    const page = chat.older?.[cursor];
    return page ? answer(page) : answer({}, 400);
  });

  server.on('upgrade', (req, socket) => {
    if (state.down || req.headers.authorization !== 'Bearer test-token') return socket.destroy();
    const accept = crypto.createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    sockets.add(socket);
    const say = (value) => socket.write(frame(JSON.stringify(value)));
    const gone = () => {
      sockets.delete(socket);
      streams.delete(socket);
      configs.delete(socket);
      for (const [id, line] of lines) if (line.socket === socket) lines.delete(id);
      socket.destroy();
    };
    socket.on('error', gone);
    socket.on('close', gone);
    socket.on(
      'data',
      reader((text) => {
        const message = JSON.parse(text);
        if (message._tag === 'Ping') return say({ _tag: 'Pong' });
        if (message._tag === 'Interrupt') return void lines.delete(message.requestId);
        if (message._tag !== 'Request') return;
        const fails = (error) => say({ _tag: 'Exit', requestId: message.id, exit: { _tag: 'Failure', cause: [error] } });
        if (message.tag.startsWith('peerLinks.') && state.old) return fails({ _tag: 'Die', defect: `Unknown request tag: ${message.tag}` });
        if (message.tag === 'peerLinks.names') {
          asked.push({ name: 'names' });
          return say({ _tag: 'Exit', requestId: message.id, exit: { _tag: 'Success', value: { links: state.peers.map((p) => ({ environmentId: p.id, label: p.label })) } } });
        }
        if (message.tag === 'peerLinks.subscribeThread') {
          const { environmentId, threadId } = message.payload;
          const peer = state.peers.find((p) => p.id === environmentId);
          asked.push({ name: 'chat', environmentId, threadId });
          const chat = peer?.up && peer.chats[threadId];
          if (!chat) return fails({ _tag: 'Fail', error: { _tag: 'PeerLinkThreadReadError', reason: !peer ? 'unknown_link' : peer.up ? 'thread_not_found' : 'unreachable', message: 'It can not be read.' } });
          lines.set(message.id, { socket, chat: threadId });
          return say({ _tag: 'Chunk', requestId: message.id, values: [{ kind: 'snapshot', ...chat.talk }] });
        }
        if (message.tag === 'orchestration.subscribeShell') {
          streams.set(socket, message.id);
          say({ _tag: 'Chunk', requestId: message.id, values: [{ kind: 'snapshot', snapshot: { ...shell, threads: [...byId.values()] } }] });
          return say({ _tag: 'Chunk', requestId: message.id, values: [{ kind: 'synchronized' }] });
        }
        if (message.tag === 'subscribeServerConfig') {
          state.asked = (state.asked ?? 0) + 1;
          if (!state.config) return say({ _tag: 'Defect', defect: `Unknown request tag: ${message.tag}` });
          configs.set(socket, message.id);
          return say({ _tag: 'Chunk', requestId: message.id, values: [{ version: 1, type: 'snapshot', config: state.config }] });
        }
        commands.push({ tag: message.tag, ...message.payload });
        if (message.tag === 'server.refreshProviders') providers(state.next ?? state.config.providers);
        let result = {};
        if (state.refuse) result = { error: state.refuse };
        else if (react && message.tag === 'orchestration.dispatchCommand') result = handle(message.payload);
        else if (react && message.tag === 'orchestration.launchThread') launch(message.payload);
        say({ _tag: 'Exit', requestId: message.id, exit: result.error ? { _tag: 'Failure', cause: [{ _tag: 'Fail', error: { message: result.error } }] } : { _tag: 'Success', value: {} } });
      }, gone),
    );
  });

  const launch = (payload) => {
    const now = new Date().toISOString();
    const run = `run-${crypto.randomUUID()}`;
    const thread = {
      ...shell.threads[0], id: payload.threadId, projectId: payload.projectId, title: payload.title, createdBy: 'user', creationSource: 'web', createdAt: now, updatedAt: now, pinnedAt: null, settledOverride: null, lastVisitedAt: now,
      status: 'running', activityRunStatus: 'running', latestRunId: run, latestRunStartedAt: now, latestRunRequestedAt: now, latestRunCompletedAt: null, latestUserMessageAt: now, itemCount: 1, pendingRuntimeRequest: null, pendingBackgroundTasks: [], worktreePath: null,
      delegatedFrom: null, forkedFrom: null, lineage: { parentThreadId: null, relationshipToParent: null, rootThreadId: payload.threadId }, lastError: null, usageLimitResetAt: null, archivedAt: null, deletedAt: null,
    };
    byId.set(thread.id, thread);
    threads[thread.id] = {
      projection: {
        thread: { id: thread.id }, runs: [{ id: run, status: 'running' }], runtimeRequests: [],
        messages: [{ id: payload.initialMessage.messageId, role: 'user', text: payload.initialMessage.text, createdBy: 'user', attachments: [] }],
        visibleTurnItems: [{ item: { type: 'user_message', messageId: payload.initialMessage.messageId, runId: run, completedAt: now } }],
      },
    };
    push({ kind: 'thread.updated', location: 'active', thread });
  };

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  fs.mkdirSync(path.join(dir, 'userdata', 'attachments'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'userdata', 'server-runtime.json'), JSON.stringify({ origin }));
  const bin = path.join(dir, 't3');
  const calls = path.join(dir, 'calls.txt');
  fs.writeFileSync(calls, '');
  fs.writeFileSync(
    bin,
    `#!/bin/sh\necho "$1 $2 $3 $4" >> '${calls}'\ncase "$1" in environment) curl -s '${origin}/say/ways'; exit ;; connect) curl -s '${origin}/say/connect'; exit ;; esac\ncase "$3" in issue) echo '{"token":"test-token","sessionId":"test-session","expiresAt":"${new Date(Date.now() + 12 * 3600e3).toISOString()}"}' ;; create) echo '{"credential":"once-code"}' ;; list) echo '{"sessions":[{"sessionId":"left-behind","client":{"label":"First Brain: other machines"}},{"sessionId":"somebody-else","client":{"label":"My phone"}}]}' ;; esac\n`,
    { mode: 0o755 },
  );

  return {
    peerEvent, asked, revoked, lines,
    home: dir, bin, origin, commands, reads, state, push, update, providers, endConfig,
    thread: (id) => byId.get(id),
    signIns: () => fs.readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean),
    drop: () => sockets.forEach((s) => s.destroy()),
    close: () => {
      sockets.forEach((s) => s.destroy());
      return new Promise((resolve) => server.close(resolve));
    },
  };
}
