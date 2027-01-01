// The other machines T3 Code on this server is linked to, such as your laptop. The list of them comes from T3 each time,
// so a machine you link later is here by itself, and nobody has to switch it on. The board only reads there. What it saw last it keeps, so the chats of
// a machine that sleeps stay on the board.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';

const LOOK_MS = 15e3; // while somebody looks at the board
const REST_MS = 3 * 60e3; // while nobody does
const AGAIN_MS = 4e3; // after an answer did not come
const WAYS_MS = 10 * 60e3; // how they are connected
const MEASURE_MS = 4e3; // how busy they are, and only while somebody looks at that
const SLOW_MS = 5 * 60e3; // projects and finished chats change seldom
const DONE_MS = 3 * 24 * 3600e3; // finished chats older than this are left out
const PIN_MS = 7 * 24 * 3600e3; // pins on chats where nothing happened for longer do not count here: you could not take them off from here
const MOST = 500; // chats of one machine
const LINES = 12; // chats the board listens to at once, so it hears when you read them over there
const LIVE = new Set(['preparing', 'queued', 'starting', 'running', 'waiting']);

export const farId = (machine, id) => `${machine}~${id}`;

// "Anna's MacBook Air" is a MacBook Air. The whole name only when two of them would be called the same.
export function shortNames(machines) {
  const short = (label) => String(label ?? '').replace(/^.{1,40}?['’]s?\s+(?=\S)/, '').replace(/\.(local|lan|home)$/i, '').trim() || 'Other machine';
  const names = machines.map((m) => short(m.label));
  return Object.fromEntries(machines.map((m, i) => {
    if (names.filter((n) => n === names[i]).length < 2) return [m.id, names[i]];
    const same = machines.filter((o) => o.label === m.label);
    return [m.id, same.length < 2 ? m.label : `${names[i]} ${same.indexOf(m) + 1}`];
  }));
}

// What kind of machine it is. T3 says so, older ones only tell the system, and of one that never answered there is a name.
const KINDS = new Set(['laptop', 'desktop', 'mac-mini', 'mac-studio', 'server', 'cloud', 'linux']);
export function kindOf({ machine, os } = {}, label = '') {
  if (KINDS.has(machine)) return machine;
  const named = [[/macbook|laptop|notebook|thinkpad/i, 'laptop'], [/mac ?mini/i, 'mac-mini'], [/mac ?studio/i, 'mac-studio'], [/\b(vps|server|cloud)/i, 'server'], [/imac|desktop|\bpc\b|tower/i, 'desktop']].find(([words]) => words.test(label));
  return named?.[1] ?? { linux: 'server', darwin: 'laptop' }[os] ?? 'desktop';
}

// How busy it is, in whole numbers. tight: what it runs short of.
export function loadOf(m) {
  if (!m) return null;
  const whole = (n) => (Number.isFinite(n) ? Math.round(n) : null);
  return {
    cpu: whole(m.cpuUsedPercent),
    memory: m.memoryTotalGb > 0 ? whole(100 * (1 - m.memoryAvailableGb / m.memoryTotalGb)) : null,
    disk: whole(m.diskFreeGb),
    tight: ['cpu', 'memory', 'disk'].filter((name) => (m.pressure?.[name] ?? 'none') !== 'none'),
  };
}

// Where the projects of the other machines belong. The same repository is the same project, then the same title. Two
// projects that might be different stay two.
const titled = (p) => String(p.title ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
function repository(p) {
  const { canonicalKey: key, rootPath: root } = p.repositoryIdentity ?? {};
  if (!key) return null;
  const inside = root && p.workspaceRoot?.startsWith(`${root}/`) ? p.workspaceRoot.slice(root.length) : '';
  return `${key}${inside}`.toLowerCase();
}
export function joinProjects(here, there) {
  const all = here.map((p) => ({ id: p.id, title: titled(p), repos: new Set([repository(p)].filter(Boolean)) }));
  const homes = new Map(); // project of another machine -> project on the board
  const extra = new Map(); // projects that are on no other machine
  const only = (list) => (list.length === 1 ? list[0] : null);
  for (const p of there) {
    const id = farId(p.machine, p.id);
    const title = titled(p);
    const repo = repository(p);
    const same = repo ? all.filter((o) => o.repos.has(repo)) : [];
    const named = all.filter((o) => o.title === title && !(repo && o.repos.size && !o.repos.has(repo)));
    const home = only(same) ?? only(same.filter((o) => o.title === title)) ?? (same.length ? null : only(named));
    if (home) {
      if (repo) home.repos.add(repo);
      homes.set(id, home.id);
    } else {
      all.push({ id, title, repos: new Set([repo].filter(Boolean)) });
      homes.set(id, id);
      extra.set(id, { ...p, id, far: p.machine });
    }
  }
  return { homes, extra };
}

// What T3 knows about a chat beyond the line in its list, worked out the way T3 does it for its own.
const last = (list, at) => list.reduce((a, b) => (!a || String(at(b) ?? '') >= String(at(a) ?? '') ? b : a), null);
export function detailOf({ thread, runs = [], messages = [], runtimeRequests = [], plans = [], turnItems, visibleTurnItems = [] }, runId) {
  const items = turnItems ?? visibleTurnItems.map((v) => v.item);
  const run = runs.find((r) => r.id === runId) ?? last(runs, (r) => String(r.ordinal).padStart(9, '0'));
  const live = new Set(runs.filter((r) => LIVE.has(r.status)).map((r) => r.id));
  const asked = last(messages.filter((m) => m.role === 'user'), (m) => m.createdAt);
  const request = last(runtimeRequests.filter((r) => r.status === 'pending'), (r) => r.createdAt);
  const secret = items.find((i) => i.type === 'secret_request' && live.has(i.runId) && !['completed', 'cancelled', 'failed'].includes(i.status));
  const failure = run?.status === 'failed' ? last(items.filter((i) => i.type === 'error' && i.runId === run.id && i.failure), (i) => i.updatedAt)?.failure : null;
  return {
    visited: thread.lastVisitedAt ?? null,
    requested: run?.requestedAt ?? null,
    started: run?.startedAt ?? null,
    completed: run?.completedAt ?? null,
    stopped: Boolean(run && items.some((i) => i.type === 'run_interrupt_request' && i.runId === run.id && i.status !== 'cancelled')),
    asked: asked?.createdAt ?? null,
    request: request ? { id: request.id, kind: request.kind, createdAt: request.createdAt } : secret ? { id: secret.id, kind: 'user_input', createdAt: secret.startedAt ?? secret.updatedAt } : null,
    plan: plans.some((p) => p.kind === 'proposed_plan' && p.status === 'active'),
    error: failure ? { text: failure.message ?? '', class: failure.class ?? null, resetAt: failure.resetAt ?? null } : null,
    model: thread.modelSelection ?? null,
    order: thread.pinOrderKey ?? null,
    snoozedAt: thread.snoozedAt ?? null,
    aside: Boolean(thread.lineage?.sideChat || thread.lineage?.workflowStep),
  };
}

export class Machines extends EventEmitter {
  #t3;
  #reader;
  #log;
  #file;
  #pace;
  #allowed = false;
  #watched = false;
  #machines = new Map(); // id -> { id, label, state, seen, ends, misses, projects, items, slowAt, kind, os, via, load }
  #here = { kind: null, os: null, connect: null, load: null }; // this machine
  #ways = { at: 0, key: '', busy: false };
  #measured = 0;
  #details = new Map(); // chat -> what reading it told
  #touched = new Map(); // chat -> how often something happened in it since
  #looked = {}; // chat -> when you read it on the board. The machine itself is not told.
  #lines = new Map(); // chat -> how to stop listening to it
  #trouble = '';
  #timer = null;
  #busy = false;
  #again = false;
  #saveTimer = null;
  #saved = { what: '', at: 0 };
  #stopped = false;

  constructor({ t3, reader, file, log, pace = {} }) {
    super();
    this.#t3 = t3;
    this.#reader = reader;
    this.#file = file;
    this.#log = log;
    this.#pace = { look: LOOK_MS, rest: REST_MS, again: AGAIN_MS, slow: SLOW_MS, ways: WAYS_MS, measure: MEASURE_MS, ...pace };
    t3.on('status', (status) => {
      if (status === 'online') this.#soon(0);
      else this.#hangUp();
    });
  }

  async start(allowed) {
    try {
      const saved = JSON.parse(await fs.readFile(this.#file, 'utf8'));
      // A machine is taken to be away until it answers.
      if (allowed) for (const m of saved.machines ?? []) this.#machines.set(m.id, { ...m, state: 'away', misses: 9, slowAt: 0, projects: new Map(m.projects.map((p) => [p.id, p])), items: new Map(m.items.map((i) => [i.threadId, i])) });
      if (allowed) for (const [id, detail] of Object.entries(saved.details ?? {})) this.#details.set(id, detail);
      this.#looked = saved.looked ?? {};
    } catch {}
    this.#allowed = allowed;
  }

  async stop() {
    this.#stopped = true;
    clearTimeout(this.#timer);
    this.#hangUp();
    await this.save(true);
    if (this.#reader.used) await this.#reader.leave();
  }

  // They are here unless you switched them off. Then the board forgets what it read over there, and its sign-in is taken back.
  async allow(yes) {
    if (yes === this.#allowed) return;
    this.#allowed = yes;
    this.#trouble = '';
    if (!yes) {
      this.#hangUp();
      for (const m of this.#machines.values()) Object.assign(m, { state: 'named', items: new Map(), projects: new Map(), slowAt: 0 });
      this.#details.clear();
      this.#touched.clear();
      this.#looked = {};
      this.#changed();
      await this.save(true);
      await this.#reader.leave();
    }
    this.#soon(0);
  }

  // Somebody has the board open, or the last one left.
  watched(yes) {
    if (yes === this.#watched) return;
    this.#watched = yes;
    if (!yes) return this.#hangUp();
    // You may have read some of them over there meanwhile.
    for (const t of this.threads()) if (this.#wantsLine(t)) this.#touch(t.id);
    this.#soon(0);
  }

  // ---- asking ----

  #soon(ms) {
    if (this.#stopped) return;
    if (this.#busy) {
      this.#again ||= ms < 1000;
      return;
    }
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#round(), ms);
    this.#timer.unref?.();
  }

  async #round() {
    if (this.#t3.status !== 'online') return; // it says so when it is back
    this.#busy = true;
    this.#again = false;
    let wait = this.#watched ? this.#pace.look : this.#pace.rest;
    try {
      if (!this.#allowed) await this.#names();
      else if (await this.#visit()) wait = Math.min(wait, this.#pace.again);
    } catch (error) {
      this.#log(`could not look at the other machines: ${error.message}`);
    }
    this.#busy = false;
    this.#soon(this.#again ? 0 : wait);
  }

  // When you switched them off the board knows their names and nothing else.
  async #names() {
    const links = await this.#t3.peerNames().catch(() => null); // an older T3 does not know the question
    if (!links || this.#allowed) return;
    this.#keepOnly(links);
    for (const { environmentId: id, label } of links) this.#machine(id, label);
    this.#changed();
  }

  #machine(id, label) {
    const m = this.#machines.get(id) ?? { id, state: 'named', seen: null, ends: null, misses: 0, slowAt: 0, projects: new Map(), items: new Map() };
    m.label = label || m.label || '';
    this.#machines.set(id, m);
    return m;
  }

  // A machine that is no longer linked takes its chats with it.
  #keepOnly(links) {
    const known = new Set(links.map((l) => l.environmentId));
    for (const id of this.#machines.keys()) if (!known.has(id)) this.#machines.delete(id);
  }

  async #visit() {
    // Without another machine there is no need for a second sign-in. An older T3 does not know the question.
    const names = await this.#t3.peerNames().catch(() => null);
    if (!names || !this.#allowed) return false;
    if (!names.length) {
      this.#keepOnly(names);
      this.#changed();
      return false;
    }
    let links;
    try {
      ({ links } = await this.#reader.ask('t3_environment_links'));
      this.#trouble = '';
    } catch (error) {
      if (error.code === 'refused' || error.code === 'again') this.#trouble = 'T3 Code does not let the board see the chats of other machines right now.';
      this.#log(`could not ask for the linked machines: ${error.message}`);
      this.#changed();
      return false;
    }
    if (!this.#allowed) return false;
    this.#keepOnly(links);
    if (!links.length) this.#changed(); // the last one was unlinked, nobody else will say so
    const missed = await Promise.all(links.map(async (link) => {
      const m = this.#machine(link.environmentId, link.label);
      m.ends = link.expiresAt ?? null;
      try {
        if (link.status !== 'reachable') throw new Error(link.lastError || 'It does not answer.');
        await this.#list(m);
        Object.assign(m, { state: 'here', seen: new Date().toISOString(), misses: 0 });
        if (!m.kind) await this.#ask(m.id).catch(() => (m.kind = kindOf({}, m.label)));
        return false;
      } catch (error) {
        // One answer that does not come may be a hiccup. Two are not.
        m.misses++;
        if (m.misses === 2) this.#log(`a linked machine does not answer: ${error.message}`);
        if (m.misses > 1 || m.state === 'named') m.state = 'away';
        return m.misses < 2;
      } finally {
        if (this.#allowed) this.#changed(); // the others do not wait for a machine that is slow
      }
    }));
    this.#askWays([...this.#machines.values()].map((m) => `${m.id} ${m.state}`).join()).catch(() => {});
    return missed.includes(true);
  }

  // How each of them is connected. Asked when one came, went or was linked, and now and then. Nobody waits for it.
  async #askWays(key) {
    const ways = this.#ways;
    if (ways.busy || (key === ways.key && (!this.#watched || Date.now() - ways.at < this.#pace.ways))) return;
    ways.busy = true;
    try {
      const [known, connect] = await Promise.all([this.#t3.peerWays(), this.#t3.connected().catch(() => null)]);
      this.#here.connect = connect;
      for (const [id, { via, reached }] of known) {
        const m = this.#machines.get(id);
        if (m) Object.assign(m, { via, reached });
      }
      if (this.#allowed) this.#changed();
    } catch (error) {
      this.#log(`could not ask how the machines are connected: ${error.message}`);
    }
    Object.assign(ways, { at: Date.now(), key, busy: false });
  }

  // What kind of machine it is and how busy. Without an id: this one.
  async #ask(id) {
    const { platform, label, machine } = await this.#reader.ask('t3_environment_read', id ? { environmentId: id } : {});
    const m = id ? this.#machines.get(id) : this.#here;
    if (m) Object.assign(m, { kind: kindOf(platform, label), os: platform?.os ?? null, load: loadOf(machine) });
  }

  // Somebody has the list of devices open and wants to know how they are.
  async measure() {
    if (!this.#allowed || this.#t3.status !== 'online' || Date.now() - this.#measured < this.#pace.measure) return;
    this.#measured = Date.now();
    const awake = [...this.#machines.values()].filter((m) => m.state === 'here').map((m) => m.id);
    await Promise.all([null, ...awake].map((id) => this.#ask(id).then(() => this.#changed(), () => {})));
  }

  async #pages(m, tool, name, args = {}, most = MOST) {
    const list = [];
    for (let cursor = null; ; ) {
      const page = await this.#reader.ask(tool, { environmentId: m.id, limit: Math.min(100, most), ...args, ...(cursor === null ? {} : { cursor }) });
      list.push(...(page[name] ?? []));
      cursor = page.nextCursor ?? null;
      if (cursor === null || list.length >= most) return list;
    }
  }

  async #list(m) {
    const open = await this.#pages(m, 't3_thread_list', 'threads', { allProjects: true, settled: false });
    const items = new Map(open.filter((t) => isFarListed(t, m.id)).map((t) => [t.threadId, t]));
    const gone = [...m.items.values()].some((t) => !t.settled && !items.has(t.threadId));
    const late = Date.now() - m.slowAt > this.#pace.slow;
    if (gone || late) {
      const done = await this.#pages(m, 't3_thread_list', 'threads', { allProjects: true, settled: true }, 50);
      for (const t of done) if (isFarListed(t, m.id) && Date.now() - Date.parse(t.settledAt ?? t.updatedAt) < DONE_MS) items.set(t.threadId, t);
    } else for (const t of m.items.values()) if (t.settled && !items.has(t.threadId)) items.set(t.threadId, t);
    if (late || [...items.values()].some((t) => !m.projects.has(t.projectId))) {
      const projects = await this.#pages(m, 't3_project_list', 'projects');
      m.projects = new Map(projects.filter((p) => !p.archivedAt).map(({ id, title, workspaceRoot, repositoryIdentity: r, projectIcon }) => [id, { id, title, workspaceRoot, projectIcon, repositoryIdentity: r ? { canonicalKey: r.canonicalKey, rootPath: r.rootPath } : null }]));
      m.slowAt = Date.now();
    }
    m.items = items;
  }

  // ---- one chat ----

  // Reads one chat. While it waits for you to look at it, the board keeps listening, so it hears when you do.
  async thread(id) {
    const [machine, chat] = this.#split(id);
    this.#lines.get(id)?.();
    this.#lines.delete(id);
    const { snapshot, stop } = await this.#t3.peerThread(machine.id, chat, {
      event: () => this.#touch(id, machine),
      end: () => this.#lines.delete(id),
    });
    const item = machine.items.get(chat);
    this.#details.set(id, detailOf(snapshot.projection, item?.latestRunId));
    const thread = item && this.#shell(machine, item);
    if (thread && this.#watched && this.#wantsLine(thread) && this.#lines.size < LINES) this.#lines.set(id, stop);
    else stop();
    this.#changed();
    return snapshot;
  }

  #split(id) {
    const at = id.indexOf('~');
    return [this.#machines.get(id.slice(0, at)), id.slice(at + 1)];
  }

  #wantsLine(t) {
    return !t.away && !LIVE.has(t.status) && t.latestRunCompletedAt && !(t.lastVisitedAt >= t.latestRunCompletedAt) && t.settledOverride !== 'settled';
  }

  #touch(id, machine) {
    this.#touched.set(id, (this.#touched.get(id) ?? 0) + 1);
    if (!machine) return;
    this.#changed();
    this.#soon(500);
  }

  #hangUp() {
    for (const stop of this.#lines.values()) stop();
    this.#lines.clear();
  }

  // You read it on the board.
  look(id) {
    this.#looked[id] = new Date().toISOString();
    this.#changed();
  }

  // ---- what the board gets ----

  #changed() {
    const chats = new Set(this.threads().map((t) => t.id));
    for (const id of this.#details.keys()) if (!chats.has(id)) this.#details.delete(id);
    if (chats.size) for (const id of Object.keys(this.#looked)) if (!chats.has(id)) delete this.#looked[id];
    this.emit('change');
    if (!this.#saveTimer && !this.#stopped) {
      this.#saveTimer = setTimeout(() => this.save(), 5000);
      this.#saveTimer.unref?.();
    }
  }

  #shell(m, item) {
    const id = farId(m.id, item.threadId);
    const d = this.#details.get(id);
    const looked = this.#looked[id] ?? null;
    const running = LIVE.has(item.status);
    const snoozed = item.snoozedUntil && (d || Date.parse(item.snoozedUntil) > Date.now()) ? item.snoozedUntil : null;
    return {
      id,
      far: m.id,
      ...(m.state === 'here' ? {} : { away: m.seen ?? item.updatedAt }),
      // Whatever changes one of these makes the chat worth reading again.
      key: [item.latestRunId, item.status, item.itemCount, item.blockedOnThreadWait ? 1 : 0, this.#touched.get(id) ?? 0].join('|'),
      projectId: item.projectId,
      title: item.title,
      createdBy: item.createdBy,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      status: item.status,
      itemCount: item.itemCount,
      interactionMode: item.interactionMode,
      blockedOnThreadWait: item.blockedOnThreadWait,
      pendingBackgroundTasks: running ? [] : (item.pendingBackgroundTasks ?? []),
      settledOverride: item.settled ? 'settled' : null,
      settledAt: item.settledAt ?? null,
      snoozedUntil: snoozed,
      snoozedAt: d?.snoozedAt ?? null,
      pinnedAt: item.pinned && Date.now() - Date.parse(item.updatedAt) < PIN_MS ? item.createdAt : null,
      pinOrderKey: d?.order ?? null,
      delegatedFrom: item.delegatedFrom ?? null,
      modelSelection: d?.model ?? (typeof item.model === 'string' ? { model: item.model } : (item.model ?? null)),
      latestRunId: item.latestRunId,
      latestRunRequestedAt: d?.requested ?? null,
      latestRunStartedAt: d?.started ?? null,
      latestRunCompletedAt: running ? null : (d?.completed ?? null),
      latestRunStopRequested: d?.stopped ?? false,
      latestUserMessageAt: d?.asked ?? item.updatedAt,
      // Until it was read once the board does not know whether you saw it, and does not claim you did not.
      lastVisitedAt: [d?.visited, looked].filter(Boolean).sort().at(-1) ?? null,
      pendingRuntimeRequest: d?.request ?? null,
      hasActionableProposedPlan: d?.plan ?? false,
      lastError: d?.error?.text ?? null,
      lastErrorClass: d?.error?.class ?? null,
      usageLimitResetAt: d?.error?.resetAt ?? null,
      lineage: null,
    };
  }

  threads() {
    return [...this.#machines.values()].flatMap((m) => [...m.items.values()].map((item) => this.#shell(m, item))).filter((t) => !this.#details.get(t.id)?.aside);
  }

  projects() {
    return [...this.#machines.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).flatMap((m) => [...m.projects.values()].map((p) => ({ ...p, machine: m.id })));
  }

  name(id) {
    return shortNames([...this.#machines.values()])[id] ?? 'another machine';
  }

  view() {
    const list = [...this.#machines.values()];
    const names = shortNames(list);
    const { label = '', platform } = this.#t3.environment ?? {};
    const known = (m, kind, os) => ({ kind: m.kind ?? kind, os: m.os ?? os ?? null, ...(m.load ? { load: m.load } : {}) });
    return {
      trouble: this.#trouble,
      here: { name: label, ...known(this.#here, kindOf(platform, label), platform?.os), connect: this.#here.connect },
      list: list.map((m) => ({
        id: m.id,
        name: names[m.id],
        state: m.state,
        ...known(m.state === 'here' ? m : { ...m, load: null }, kindOf({}, m.label)),
        via: m.via ?? [],
        // T3 may have reached it when the board did not look.
        ...(m.state === 'away' ? { seen: [m.seen, m.reached].filter(Boolean).sort().at(-1) ?? null, read: Boolean(m.seen) } : {}),
        ...(m.ends ? { ends: m.ends } : {}),
      })),
    };
  }

  // They answer every few seconds and mostly say the same. That is written down only now and then, for the time of it.
  async save(always = false) {
    clearTimeout(this.#saveTimer);
    this.#saveTimer = null;
    const list = this.#allowed ? [...this.#machines.values()] : [];
    const machines = list.map(({ id, label, seen, ends, kind, os, via, projects, items }) => ({ id, label, seen, ends, kind, os, via, projects: [...projects.values()], items: [...items.values()] }));
    const rest = { details: this.#allowed ? Object.fromEntries(this.#details) : {}, looked: this.#looked };
    const what = JSON.stringify([machines.map((m) => ({ ...m, seen: null })), rest]);
    if (!always && what === this.#saved.what && Date.now() - this.#saved.at < SLOW_MS) return;
    this.#saved = { what, at: Date.now() };
    const temp = `${this.#file}.tmp`;
    try {
      await fs.writeFile(temp, JSON.stringify({ machines, ...rest }), { mode: 0o600 });
      await fs.rename(temp, this.#file);
    } catch (error) {
      this.#log(`could not save the other machines: ${error.message}`);
    }
  }
}

// Helpers stay inside the chat they work for. Work that came from another machine is a chat of its own.
const isFarListed = (t, machine) => t.relationshipToParent !== 'subagent' && !(t.delegatedFrom && (t.delegatedFrom.environmentId ?? machine) === machine);
