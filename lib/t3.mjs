// The connection to T3 Code. It uses the same live channel as T3's own app:
// T3 pushes every change here, and messages you write go out as your own.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { limitsOf } from './limits.mjs';

const PROTOCOL = '2';
const TOKEN_TTL = '12h';
const RENEW_BEFORE_MS = 60 * 60e3;
const PING_MS = 20e3;
const SILENT_MS = 70e3;
const LIMITS_AGAIN_MS = 10 * 60e3;

export class T3Error extends Error {
  constructor(message, code = 'failed') {
    super(message);
    this.code = code;
  }
}

// What kind of address it is: a tunnel that ends on this machine, T3 Connect, Tailscale, the network at home, or another
// one on the web.
export function wayOf(url) {
  let host;
  try {
    host = new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase();
  } catch {
    return 'web';
  }
  if (host === 'localhost' || host === '::1' || host.startsWith('127.')) return 'tunnel';
  if (host.endsWith('.t3coderelay.com')) return 'connect';
  if (host.endsWith('.ts.net') || host.startsWith('fd7a:115c:a1e0') || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return 'tailscale';
  if (/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|f[cd]|fe80)/.test(host) || /\.(local|lan|home|home\.arpa)$/.test(host) || !/[.:]/.test(host)) return 'network';
  return 'web';
}

export class T3 extends EventEmitter {
  #cfg;
  #log;
  #ws = null;
  #token = null;
  #sessionId = null;
  #expires = 0;
  #calls = new Map();
  #nextId = 1;
  #retry = 0;
  #timer = null;
  #pinger = null;
  #lastHeard = 0;
  #stopped = false;
  #failedLogins = 0;
  #limits = { without: null, failed: 0, timer: null }; // without: the version of T3 that cannot tell

  constructor(cfg, log) {
    super();
    this.#cfg = cfg;
    this.#log = log;
    this.origin = null;
    this.environment = null;
    this.status = 'connecting';
    this.reason = '';
    this.sessionFile = path.join(cfg.data, 'session');
  }

  async start() {
    // A board that was killed could not sign out. Do it now.
    const old = await fs.readFile(this.sessionFile, 'utf8').catch(() => '');
    if (old.trim()) await this.#revoke(old.trim());
    await this.#connect();
  }

  async stop() {
    this.#stopped = true;
    clearTimeout(this.#timer);
    clearInterval(this.#pinger);
    clearTimeout(this.#limits.timer);
    this.#ws?.close();
    if (this.#sessionId) await this.#revoke(this.#sessionId);
  }

  #setStatus(status, reason = '') {
    if (this.status === status && this.reason === reason) return;
    this.status = status;
    this.reason = reason;
    this.emit('status', status, reason);
  }

  // ---- signing in ----

  // Runs the t3 command. Used to sign in and out, and to ask how the machines are connected.
  #run(args, timeout = 30e3) {
    return new Promise((resolve, reject) => {
      const child = spawn(this.#cfg.t3Bin, [...args, '--base-dir', this.#cfg.t3Home], {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout,
        env: { ...process.env, T3CODE_HOME: this.#cfg.t3Home },
      });
      let out = '';
      let err = '';
      child.stdout.on('data', (d) => (out += d));
      child.stderr.on('data', (d) => (err += d));
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0 ? resolve(out) : reject(new T3Error(err.trim().split('\n').pop() || `t3 stopped with code ${code}`)),
      );
    });
  }

  async #signIn(force = false) {
    if (!force && this.#token && Date.now() < this.#expires - RENEW_BEFORE_MS) return;
    const old = this.#sessionId;
    const out = await this.#run([
      'auth', 'session', 'issue',
      '--scope', 'orchestration:read',
      '--scope', 'orchestration:operate',
      '--ttl', TOKEN_TTL,
      '--label', 'First Brain',
      '--json',
    ]);
    const issued = JSON.parse(out.slice(out.indexOf('{')));
    this.#token = issued.token;
    this.#sessionId = issued.sessionId;
    this.#expires = Date.parse(issued.expiresAt);
    await fs.writeFile(this.sessionFile, issued.sessionId, { mode: 0o600 });
    if (old) this.#revoke(old, false);
  }

  async #revoke(id, clear = true) {
    try {
      await this.#run(['auth', 'session', 'revoke', id], 10e3);
    } catch (error) {
      this.#log(`could not sign out an old session: ${error.message}`);
    }
    if (clear) await fs.rm(this.sessionFile, { force: true });
  }

  // Lets one browser into T3's own screen, as "Pair a device" in T3 does. Good for one use within five minutes.
  async invite() {
    const out = await this.#run(['auth', 'pairing', 'create', '--ttl', '5m', '--label', 'First Brain in a browser', '--json']);
    return JSON.parse(out.slice(out.indexOf('{'))).credential;
  }

  // For the second sign-in of the board, which only reads: see reader.mjs. Good once, for two minutes.
  async readCode(label) {
    const out = await this.#run(['auth', 'pairing', 'create', '--scope', 'orchestration:read', '--ttl', '2m', '--label', label, '--json']);
    return JSON.parse(out.slice(out.indexOf('{'))).credential;
  }

  async signOutOf(label) {
    const out = await this.#run(['auth', 'session', 'list', '--json']);
    const at = out.search(/[[{]/);
    if (at < 0) return;
    const list = JSON.parse(out.slice(at));
    for (const s of Array.isArray(list) ? list : (list.sessions ?? [])) if (s.client?.label === label) await this.#run(['auth', 'session', 'revoke', s.sessionId], 10e3);
  }

  // ---- the live channel ----

  async #connect() {
    if (this.#stopped) return;
    try {
      const runtime = JSON.parse(await fs.readFile(path.join(this.#cfg.t3Home, 'userdata', 'server-runtime.json'), 'utf8'));
      this.origin = runtime.origin;
      const env = await fetch(`${this.origin}/.well-known/t3/environment`, { signal: AbortSignal.timeout(10e3) });
      this.environment = await env.json();
      if (this.environment.orchestrationProtocolVersion !== undefined && String(this.environment.orchestrationProtocolVersion) !== PROTOCOL) {
        throw new T3Error(`T3 Code ${this.environment.serverVersion} speaks a newer version than this board. The board needs an update.`, 'incompatible');
      }
      await this.#signIn(this.#failedLogins > 0);
    } catch (error) {
      const incompatible = error.code === 'incompatible';
      return this.#retryLater(incompatible ? 'incompatible' : 'offline', incompatible ? error.message : 'T3 Code is not answering.');
    }

    const url = new URL('/ws', this.origin.replace(/^http/, 'ws'));
    url.searchParams.set('orchestrationProtocol', PROTOCOL);
    const ws = new WebSocket(url, { headers: { authorization: `Bearer ${this.#token}` } });
    this.#ws = ws;
    let opened = false;
    ws.onopen = () => {
      opened = true;
      this.#lastHeard = Date.now();
      this.#subscribe();
    };
    ws.onmessage = (event) => {
      this.#lastHeard = Date.now();
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      for (const message of Array.isArray(data) ? data : [data]) this.#receive(message);
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.#ws !== ws) return;
      this.#ws = null;
      clearInterval(this.#pinger);
      clearTimeout(this.#limits.timer);
      // Hung up on right after asking for the limits, twice: then this T3 does not know the question.
      if ([...this.#calls.values()].some((call) => call.side && !call.heard) && ++this.#limits.failed > 1) this.#limits.without = this.environment?.serverVersion ?? '';
      for (const call of this.#calls.values()) call.reject?.(new T3Error('T3 Code disconnected.', 'offline'));
      this.#calls.clear();
      // Closing before it opened usually means the sign-in was refused, so get a new one.
      this.#failedLogins = opened ? 0 : this.#failedLogins + 1;
      this.#retryLater('offline', 'T3 Code is not answering.');
    };
    clearInterval(this.#pinger);
    this.#pinger = setInterval(() => {
      if (Date.now() - this.#lastHeard > SILENT_MS) return ws.close();
      if (Date.now() > this.#expires - RENEW_BEFORE_MS) return ws.close();
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ _tag: 'Ping' }));
    }, PING_MS);
  }

  #retryLater(status, reason) {
    if (this.#stopped) return;
    this.#setStatus(status, reason);
    const wait = Math.min(30e3, 1000 * 2 ** Math.min(this.#retry++, 5));
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#connect(), wait);
  }

  #subscribe() {
    const id = String(this.#nextId++);
    this.#calls.set(id, { stream: true });
    this.#ws.send(
      JSON.stringify({
        _tag: 'Request',
        id,
        tag: 'orchestration.subscribeShell',
        payload: { omitIdleSubagents: true, omitOlderSettled: true, requestCompletionMarker: true },
        headers: [],
      }),
    );
  }

  // How much of each plan is used. The board does not depend on it: a T3 that cannot tell is asked once and then left alone.
  #askLimits() {
    if (this.#limits.without === (this.environment?.serverVersion ?? '') || [...this.#calls.values()].some((call) => call.side)) return;
    if (this.#ws?.readyState !== WebSocket.OPEN) return;
    const id = String(this.#nextId++);
    this.#calls.set(id, { side: true, heard: false });
    this.#ws.send(JSON.stringify({ _tag: 'Request', id, tag: 'subscribeServerConfig', payload: { omitKeybindings: true, workspaceSnapshotsOnDemand: true, providerCatalogsOnDemand: true, usageLimitSources: true }, headers: [] }));
  }

  #configItem(item) {
    const providers = item?.type === 'snapshot' ? item.config?.providers : item?.type === 'providerStatuses' ? item.payload?.providers : null;
    if (providers) this.emit('limits', limitsOf(providers));
  }

  #receive(message) {
    if (message._tag === 'Chunk') {
      this.#ws?.send(JSON.stringify({ _tag: 'Ack', requestId: message.requestId }));
      const call = this.#calls.get(message.requestId);
      if (call?.side) {
        call.heard = true;
        this.#limits.failed = 0;
        for (const value of message.values) this.#configItem(value);
      } else if (call?.item) for (const value of message.values) call.item(value);
      else if (call?.stream) for (const value of message.values) this.#shellItem(value);
    } else if (message._tag === 'Exit') {
      const call = this.#calls.get(message.requestId);
      this.#calls.delete(message.requestId);
      if (!call) return;
      if (call.side) {
        clearTimeout(this.#limits.timer);
        this.#limits.timer = setTimeout(() => this.#askLimits(), LIMITS_AGAIN_MS);
        return;
      }
      if (call.stream) return this.#ws?.close(); // The live updates ended. Start over.
      if (message.exit._tag === 'Success') call.resolve(message.exit.value);
      else call.reject(new T3Error(readCause(message.exit.cause), reasonOf(message.exit.cause)));
    } else if (message._tag === 'Defect') {
      this.#log(`T3 reported: ${JSON.stringify(message.defect).slice(0, 300)}`);
      if ([...this.#calls.values()].some((call) => call.side && !call.heard)) this.#limits.without = this.environment?.serverVersion ?? '';
      this.#ws?.close();
    }
  }

  #shellItem(item) {
    if (item.kind === 'snapshot') {
      // A second snapshot only completes the projects' details and lists no chats.
      if (item.resolvedRepositoryIdentityRoots !== undefined) {
        for (const project of item.snapshot.projects) this.emit('project', project);
        return;
      }
      this.#retry = 0;
      this.emit('snapshot', item.snapshot);
    } else if (item.kind === 'synchronized') {
      this.#setStatus('online');
      this.#askLimits();
    }
    else if (item.kind === 'thread.updated') {
      if (item.location === 'archive') this.emit('thread-removed', item.thread.id);
      else this.emit('thread', item.thread);
    } else if (item.kind === 'thread.removed') {
      if (item.location !== 'archive') this.emit('thread-removed', item.threadId);
    }
    else if (item.kind === 'project.updated') this.emit('project', item.project);
    else if (item.kind === 'project.removed') this.emit('project-removed', item.projectId);
  }

  call(tag, payload, timeout = 30e3) {
    const ws = this.#ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.reject(new T3Error('T3 Code is not connected right now.', 'offline'));
    const id = String(this.#nextId++);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#calls.delete(id);
        reject(new T3Error('T3 Code did not answer in time.', 'timeout'));
      }, timeout);
      const done = (fn) => (value) => {
        clearTimeout(timer);
        fn(value);
      };
      this.#calls.set(id, { resolve: done(resolve), reject: done(reject) });
      ws.send(JSON.stringify({ _tag: 'Request', id, tag, payload, headers: [] }));
    });
  }

  // T3 only looks at the plans when somebody wants to know. The answer comes through the stream above.
  async lookAtLimits() {
    if ([...this.#calls.values()].some((call) => call.side && call.heard)) await this.call('server.refreshProviders', { limitsOnly: true }, 60e3);
  }

  // ---- reading one chat ----

  // The newest part of a chat.
  thread(id) {
    return this.#read(id, 'bounded?deferWork=1&deferTurns=1&compactTurnItems=1&dedupeBodies=1');
  }

  // One older part. T3's own app asks for the same when you scroll up.
  history(id, cursor) {
    return this.#read(id, `history?deferWork=1&cursor=${encodeURIComponent(cursor)}`);
  }

  async #read(id, what) {
    if (!this.origin || !this.#token) throw new T3Error('T3 Code is not connected right now.', 'offline');
    const response = await fetch(`${this.origin}/api/orchestration/threads/${encodeURIComponent(id)}/${what}`, {
      headers: { authorization: `Bearer ${this.#token}`, 'x-t3-orchestration-protocol': PROTOCOL },
      signal: AbortSignal.timeout(30e3),
    });
    if (!response.ok) throw new T3Error(`T3 Code answered ${response.status} for this chat.`, response.status === 404 || response.status === 400 ? 'gone' : 'failed');
    return response.json();
  }

  // ---- the other machines T3 is linked to ----

  // Their names. What is on them only the reader may ask for.
  async peerNames() {
    return (await this.call('peerLinks.names', {})).links ?? [];
  }

  // How T3 reaches each of them, and when it last did. The addresses stay here, only what kind they are goes on.
  async peerWays() {
    const out = await this.#run(['environment', 'list', '--json']);
    const list = JSON.parse(out.slice(out.search(/[[{]/)));
    return new Map(list.map((l) => [l.environmentId, { via: [...new Set((l.urls ?? []).map(wayOf))], reached: l.lastReachedAt ?? null }]));
  }

  // Whether this machine can be reached through T3 Connect.
  async connected() {
    const out = await this.#run(['connect', 'status', '--json']);
    const { desired, linked, revoked } = JSON.parse(out.slice(out.indexOf('{')));
    return Boolean(desired && linked && !revoked);
  }

  // A chat on another machine. T3 sends it whole and then all that happens in it, until stop() is called.
  peerThread(environmentId, threadId, { event = () => {}, end = () => {} } = {}, timeout = 45e3) {
    const ws = this.#ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return Promise.reject(new T3Error('T3 Code is not connected right now.', 'offline'));
    const id = String(this.#nextId++);
    const stop = () => {
      if (this.#calls.delete(id) && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ _tag: 'Interrupt', requestId: id }));
    };
    return new Promise((resolve, reject) => {
      let open = false;
      const timer = setTimeout(() => {
        stop();
        reject(new T3Error('The other machine did not answer in time.', 'timeout'));
      }, timeout);
      const over = (error) => {
        clearTimeout(timer);
        if (open) end();
        else reject(error);
      };
      this.#calls.set(id, {
        item: (value) => {
          if (value.kind !== 'snapshot') return open && event(value);
          if (open) return event(value);
          open = true;
          clearTimeout(timer);
          resolve({ snapshot: value, stop });
        },
        resolve: () => over(new T3Error('This chat is gone.', 'gone')),
        reject: over,
      });
      ws.send(JSON.stringify({ _tag: 'Request', id, tag: 'peerLinks.subscribeThread', payload: { environmentId, threadId }, headers: [] }));
    });
  }

  // ---- what you can do ----

  #command(type, threadId, extra = {}) {
    return this.call('orchestration.dispatchCommand', { type, commandId: `board-${randomUUID()}`, threadId, ...extra });
  }

  // A busy chat gets the message as its next turn. Nothing is interrupted.
  async send(threadId, text) {
    const messageId = randomUUID();
    await this.#command('message.dispatch', threadId, {
      createdBy: 'user',
      creationSource: 'web',
      messageId,
      text,
      attachments: [],
      dispatchMode: { type: 'queue_after_active' },
    });
    return messageId;
  }

  async launch({ projectId, text, like }) {
    const threadId = randomUUID();
    const messageId = randomUUID();
    await this.call(
      'orchestration.launchThread',
      {
        commandId: `board-${randomUUID()}`,
        creationSource: 'web',
        threadId,
        projectId,
        title: firstLine(text),
        generateTitle: true,
        modelSelection: like.modelSelection,
        runtimeMode: like.runtimeMode,
        interactionMode: like.interactionMode,
        workspaceStrategy: { type: 'root' },
        initialMessage: { messageId, text, attachments: [] },
      },
      60e3,
    );
    return threadId;
  }

  pin(threadId, on) {
    return this.#command(on ? 'thread.pin' : 'thread.unpin', threadId);
  }

  settle(threadId, on) {
    return on ? this.#command('thread.settle', threadId) : this.#command('thread.unsettle', threadId, { reason: 'user' });
  }

  // until: when it comes back, or null to have it back now.
  snooze(threadId, until) {
    return until ? this.#command('thread.snooze', threadId, { snoozedUntil: until }) : this.#command('thread.unsnooze', threadId, { reason: 'user' });
  }

  visit(threadId, at) {
    return this.#command('thread.visit', threadId, { visitedAt: at });
  }
}

const firstLine = (text) => {
  const line = text.trim().split('\n')[0].trim();
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}…` : line || 'New chat';
};

// Why a chat of another machine did not come.
function reasonOf(cause) {
  const reason = (Array.isArray(cause) ? cause : [cause]).map((part) => part?.error?.reason).find(Boolean);
  return { thread_not_found: 'gone', unknown_link: 'gone', unreachable: 'away' }[reason] ?? 'failed';
}

// Finds the sentence meant for people in an error answer.
export function readCause(cause) {
  const list = Array.isArray(cause) ? cause : [cause];
  for (const part of list) {
    const error = part?.error ?? part?.defect ?? part;
    if (typeof error === 'string') return error;
    if (error?.detail) return String(error.detail);
    if (error?.message) return String(error.message);
  }
  return 'T3 Code refused this.';
}
