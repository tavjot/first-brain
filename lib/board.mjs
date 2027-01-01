// Puts it together: T3's chats, what each one made, and what the board remembers.
// Every connected page gets the same picture of it, and only what changed is sent.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { message, together } from './compose.mjs';
import { farId, joinProjects } from './machines.mjs';
import { settle } from './places.mjs';
import { mergeResults, readChat, withResultLinks } from './results.mjs';
import { BadRequest } from './store.mjs';
import { T3Error } from './t3.mjs';

const LIVE = new Set(['preparing', 'queued', 'starting', 'running', 'waiting']);
const GRACE_MS = 2500;
const DAY_MS = 24 * 3600e3;
const MAX_RESULTS = 80;
const KEEP_TEXTS = 12;
const LIMITS_PAUSE_MS = 10 * 60e3;
const BACK_PAUSE_MS = 400; // between older parts, so T3 has time for its own work
const READS = 4; // goes up when reading a chat finds something new in it, so all are read again

export class Board extends EventEmitter {
  #cfg;
  #t3;
  #store;
  #media;
  #lists;
  #machines;
  #log;
  #far = new Map(); // the chats of the other machines
  #extra = new Map(); // projects that are only there
  #projects = new Map();
  #threads = new Map();
  #helpers = new Map(); // agent that works for a chat -> that chat
  #limits = []; // how much of each plan is used
  #limitsAsked = 0;
  #index = new Map(); // chat id -> what the board read from it
  #texts = new Map(); // chat id -> messages, for the chats opened last
  #facts = new Map(); // result id -> size, pages, version
  #endedAt = new Map(); // chat id -> when it stopped working, for a short grace time
  #viewers = new Map(); // page id -> chats it is looking at
  #reading = null;
  #readTimer = null;
  #publishTimer = null;
  #wakeTimer = null;
  #saveTimer = null;
  #sent = { projects: new Map(), chats: new Map(), board: '', status: '' };
  #loaded = false;
  #sending = new Set();
  #icons = null;

  constructor({ cfg, t3, store, media, lists, machines, log }) {
    super();
    this.setMaxListeners(100);
    this.#cfg = cfg;
    this.#t3 = t3;
    this.#store = store;
    this.#media = media;
    this.#lists = lists;
    this.#machines = machines;
    this.#log = log;
    this.indexFile = path.join(cfg.data, 'index.json');

    t3.on('status', () => {
      this.publish();
      this.#readSoon();
    });
    t3.on('snapshot', (snapshot) => this.#reset(snapshot));
    t3.on('limits', (limits) => {
      this.#limits = limits;
      this.publish();
    });
    t3.on('project', (project) => {
      this.#projects.set(project.id, project);
      this.#joinUp();
      this.publish();
    });
    t3.on('project-removed', (id) => {
      this.#projects.delete(id);
      this.#joinUp();
      this.publish();
    });
    t3.on('thread', (thread) => this.#threadChanged(thread));
    t3.on('thread-removed', (id) => {
      this.#threads.delete(id);
      this.#helpers.delete(id);
      this.publish();
    });
    store.on('change', () => {
      machines.allow(store.data.settings.machines !== false);
      this.publish();
    });
    machines.on('change', () => {
      this.#joinUp();
      this.publish();
      this.#readSoon();
    });
    lists.on('change', () => this.publish());
  }

  async start() {
    try {
      const saved = JSON.parse(await fs.readFile(this.indexFile, 'utf8'));
      if (saved.version === READS) for (const [id, info] of Object.entries(saved.chats ?? {})) {
        // From before the board knew when a chat was handed something: its newest part is read once more.
        if (info.senders?.length && (info.gave === undefined || info.gives === undefined)) info.key = 'again';
        this.#index.set(id, info);
      }
      for (const [id, facts] of Object.entries(saved.facts ?? {})) {
        if (facts?.peek?.lines) continue; // from before documents were shown as real text
        this.#facts.set(id, facts);
        this.#media.remember(id, facts);
      }
    } catch {}
    this.#joinUp();
    this.#icons = JSON.parse(await fs.readFile(path.join(this.#cfg.root, 'vendor', 'lucide.json'), 'utf8').catch(() => '{}'));
  }

  // ---- what T3 says ----

  #reset(snapshot) {
    this.#projects = new Map(snapshot.projects.map((p) => [p.id, p]));
    this.#threads = new Map(snapshot.threads.filter((t) => this.#isListed(t) && !t.archivedAt && !t.deletedAt).map((t) => [t.id, t]));
    for (const id of this.#threads.keys()) this.#checkNotes(this.#threads.get(id));
    this.#helpers.clear();
    for (const t of snapshot.threads) this.#helperChanged(t);
    this.#loaded = true;
    this.#joinUp();
    // Pick an order once, newest project first, and keep it. Columns that jump around are hard to use.
    const known = new Set(this.#store.data.settings.order);
    const fresh = [...this.#projects.keys()].filter((id) => !known.has(id));
    if (fresh.length) {
      const last = (id) => Math.max(0, ...[...this.#threads.values()].filter((t) => t.projectId === id).map((t) => Date.parse(t.latestUserMessageAt ?? t.createdAt)));
      fresh.sort((a, b) => last(b) - last(a));
      this.#store.setSettings({ order: [...this.#store.data.settings.order, ...fresh] });
    }
    this.publish();
    this.#readSoon();
    // Files may have changed while the board was off.
    for (const [id, info] of this.#index) if (this.#find(id)) this.#lookAt(info.results);
  }

  // The chats of the other machines, each in its project on this board.
  #joinUp() {
    const { homes, extra } = joinProjects([...this.#projects.values()].filter((p) => !p.archivedAt), this.#machines.projects());
    const before = this.#far;
    this.#far = new Map();
    for (const t of this.#machines.threads()) {
      const project = homes.get(farId(t.far, t.projectId));
      if (!project) continue; // its project is not known yet
      this.#far.set(t.id, { ...t, projectId: project });
      const was = before.get(t.id);
      if (was && isWorking(was) && !isWorking(t)) this.#justEnded(t.id);
    }
    // A project that is only over there has a place here as long as something is open in it.
    const going = new Set([...this.#far.values()].filter((t) => t.settledOverride !== 'settled').map((t) => t.projectId));
    this.#extra = new Map([...extra].filter(([id]) => going.has(id)));
    for (const [id, t] of this.#far) if (extra.has(t.projectId) && !this.#extra.has(t.projectId)) this.#far.delete(id);
    const { order } = this.#store.data.settings;
    const fresh = this.#loaded ? [...this.#extra.keys()].filter((id) => !order.includes(id)) : [];
    if (fresh.length) this.#store.setSettings({ order: [...order, ...fresh] });
  }

  #all() {
    return [...this.#threads.values(), ...this.#far.values()];
  }

  // Work a chat here gave to a helper stays inside that chat. Work that came from another machine is a chat of its own.
  #isListed(t) {
    return isListed(t) && !(t.delegatedFrom && (t.delegatedFrom.environmentId ?? here(this.#t3)) === here(this.#t3));
  }

  #find(id) {
    return this.#threads.get(id) ?? this.#far.get(id);
  }

  #home(id) {
    return this.#projects.get(id) ?? this.#extra.get(id);
  }

  // One run often hands over to the next. Wait a moment before calling it finished.
  #justEnded(id) {
    this.#endedAt.set(id, Date.now());
    setTimeout(() => {
      this.#endedAt.delete(id);
      this.publish();
    }, GRACE_MS + 50);
  }

  // Agents that work inside a chat are not listed. The chat says how many there are right now.
  #helperChanged(t) {
    const before = this.#helpers.get(t.id);
    const { parentThreadId: parent, rootThreadId: root } = t.lineage ?? {};
    const of = isHelper(t) && isWorking(t) && !t.archivedAt && !t.deletedAt ? [parent, root].find((id) => this.#threads.has(id)) : undefined;
    if (of) this.#helpers.set(t.id, of);
    else this.#helpers.delete(t.id);
    return before !== of;
  }

  #threadChanged(thread) {
    if (this.#helperChanged(thread)) this.publish();
    if (!this.#isListed(thread) || thread.archivedAt || thread.deletedAt) {
      if (this.#threads.delete(thread.id)) this.publish();
      return;
    }
    const before = this.#threads.get(thread.id);
    this.#threads.set(thread.id, thread);
    if (before && isWorking(before) && !isWorking(thread)) this.#justEnded(thread.id);
    this.#checkNotes(thread);
    this.publish();
    this.#readSoon();
  }

  #checkNotes(thread) {
    if (thread.latestRunCompletedAt && thread.latestRunStartedAt && !isWorking(thread)) this.#store.notesAnswered(thread.id, thread.latestRunStartedAt);
  }

  // ---- reading chats, one at a time ----

  #base(thread) {
    if (thread.far) return null;
    const project = this.#projects.get(thread.projectId);
    return thread.worktreePath || project?.repositoryIdentity?.rootPath || project?.workspaceRoot || null;
  }

  // When this chat should be read next: 0 is now, Infinity is not needed.
  #dueAt(thread) {
    const info = this.#index.get(thread.id);
    const watched = this.#isWatched(thread.id);
    if (thread.away) return Infinity; // its machine sleeps
    if (thread.settledOverride === 'settled' && !watched && !info) return Infinity;
    if (info?.key === keyOf(thread)) return Infinity;
    if (info?.failedAt && Date.now() - info.failedAt < 60e3) return info.failedAt + 60e3;
    if (!info?.key || !isWorking(thread)) return 0;
    // Somebody wrote to it. The board shows that right away, also when another chat did.
    if (info.asked !== undefined && info.asked !== (thread.latestUserMessageAt ?? null)) return 0;
    if (info.rev?.startsWith('0-')) return info.readAt + 2e3; // just started, nothing in it yet
    // Working chats change all the time. Look now and then, and only while someone is watching.
    if (!this.#viewers.size) return Infinity;
    const cost = info.cost ?? 500;
    return info.readAt + (watched ? clamp(cost * 20, 4e3, 15e3) : clamp(cost * 100, 10e3, 120e3));
  }

  #isWatched(id) {
    for (const chats of this.#viewers.values()) if (chats.has(id)) return true;
    return false;
  }

  #readSoon() {
    if (this.#reading) return;
    clearTimeout(this.#readTimer);
    if (this.#t3.status !== 'online') return;
    let next = null;
    for (const thread of this.#all()) {
      const at = this.#dueAt(thread);
      if (at === Infinity) continue;
      const rank = [at > Date.now() ? 1 : 0, this.#isWatched(thread.id) ? 0 : 1, at, -Date.parse(thread.updatedAt)];
      if (!next || compare(rank, next.rank) < 0) next = { thread, at, rank };
    }
    const wait = next ? next.at - Date.now() : Infinity;
    const back = wait > 0 ? this.#nextBack() : null;
    if (wait > 0 && !back) {
      if (next) this.#readTimer = setTimeout(() => this.#readSoon(), Math.min(wait + 20, 30e3));
      return;
    }
    this.#reading = (back ? this.#readBack(back) : this.#read(next.thread))
      .catch(() => {})
      .finally(() => {
        this.#reading = null;
        setTimeout(() => this.#readSoon(), back ? BACK_PAUSE_MS : 60);
      });
  }

  // ---- older parts of long chats ----

  // T3 hands out the newest part of a long chat. When nothing else is due, the board goes back
  // through the parts it has not seen, so results from before it was started are here too.
  #nextBack() {
    let next = null;
    for (const thread of this.#threads.values()) {
      const info = this.#index.get(thread.id);
      if (!info?.gaps?.length || info.backAt > Date.now()) continue;
      const rank = [this.#isWatched(thread.id) ? 0 : 1, -Date.parse(thread.updatedAt)];
      if (!next || compare(rank, next.rank) < 0) next = { thread, rank };
    }
    return next?.thread ?? null;
  }

  async #readBack(thread) {
    const { cursor } = this.#index.get(thread.id).gaps[0];
    let page = null;
    try {
      page = await this.#t3.history(thread.id, cursor);
    } catch (error) {
      const info = this.#index.get(thread.id);
      info.backAt = Date.now() + 5 * 60e3;
      if (error.code === 'gone') info.gaps = [];
      if (error.code !== 'offline') this.#log(`could not read an older part of a chat: ${error.message}`);
      throw error;
    }
    const part = this.#understand(thread, { projection: { thread: { id: thread.id }, messages: [], visibleTurnItems: page.items } });
    // The chat may have been read again meanwhile.
    const info = this.#index.get(thread.id);
    const gap = info.gaps?.[0];
    if (gap?.cursor !== cursor) return;
    info.results = mergeResults(part.results, info.results).slice(-MAX_RESULTS);
    Object.assign(info, whoWrote(info, part));
    const further = page.hasMoreHistory && page.nextCursor && page.nextCursor !== cursor && !(gap.until && part.from <= gap.until);
    if (further) gap.cursor = page.nextCursor;
    else info.gaps.shift();
    if (part.results.length) await this.#lookAt(info.results);
    this.publish();
    this.#saveSoon();
  }

  #understand(thread, snapshot) {
    const chat = readChat(snapshot, { home: this.#cfg.home, attachments: this.#cfg.attachments, base: this.#base(thread) });
    return thread.far ? this.#abroad(thread, chat) : chat;
  }

  // What was made over there lies over there. A path in such a chat may mean another file here, so only links count.
  // Who wrote to it: a chat of that machine, or the one here it was handed over from.
  #abroad(thread, chat) {
    const { environmentId, threadId } = thread.delegatedFrom ?? {};
    const giver = environmentId && threadId ? (environmentId === here(this.#t3) ? threadId : farId(environmentId, threadId)) : null;
    const of = (id) => id && farId(thread.far, id);
    const messages = chat.messages.map(({ pictures, by, ...m }) => ({ ...m, ...(by ? { by: of(by) } : giver && m.from === 'chat' ? { by: giver } : {}) }));
    const given = messages.filter((m) => m.by === giver && m.at).at(-1);
    const gave = given && !(chat.gave?.at > given.at) ? { at: given.at, by: giver } : chat.gave && { ...chat.gave, by: of(chat.gave.by) };
    return {
      ...chat,
      messages,
      results: chat.results.filter((r) => !r.path),
      senders: [...chat.senders.map(of), ...(given ? [giver] : [])],
      opened: chat.opened && { ...chat.opened, by: of(chat.opened.by) ?? giver },
      gave,
      gives: { ...Object.fromEntries(Object.entries(chat.gives).map(([id, g]) => [of(id), g])), ...(given ? { [giver]: { at: given.at, run: given.run ?? null } } : {}) },
    };
  }

  async #read(thread) {
    const started = Date.now();
    const key = keyOf(thread);
    let snapshot;
    let chat;
    try {
      snapshot = await (thread.far ? this.#machines.thread(thread.id) : this.#t3.thread(thread.id));
      chat = this.#understand(thread, snapshot);
      if (thread.far) thread = this.#far.get(thread.id) ?? thread; // it knows more about it now
    } catch (error) {
      this.#index.set(thread.id, { results: [], ...this.#index.get(thread.id), failedAt: Date.now() });
      if (error.code !== 'offline') this.#log(`could not read a chat: ${error.message}`);
      throw error;
    }
    const old = this.#index.get(thread.id);
    const results = mergeResults(old?.results ?? [], chat.results).slice(-MAX_RESULTS);
    // What lies between this part and the last thing the board has read is still to be looked through.
    const unseen = chat.more && snapshot.historyCursor && !(old?.until && chat.from <= old.until);
    const gaps = thread.far ? [] : [...(unseen ? [{ cursor: snapshot.historyCursor, until: old?.until ?? null }] : []), ...(old?.gaps ?? [])];
    this.#index.set(thread.id, {
      key,
      readAt: Date.now(),
      cost: Date.now() - started,
      results,
      until: chat.until ?? old?.until ?? null,
      ...whoWrote(old, chat),
      asked: thread.latestUserMessageAt ?? null,
      ...(gaps.length ? { gaps, ...(old?.backAt ? { backAt: old.backAt } : {}) } : {}),
      line: chat.line,
      lineRun: chat.lineRun,
      ask: chat.ask,
      question: chat.question,
      rev: revision(chat.messages),
    });
    this.#remember(thread.id, { key, messages: chat.messages, more: chat.more });
    await this.#lookAt(results);
    this.publish();
    this.#saveSoon();
  }

  #remember(id, texts) {
    this.#texts.delete(id);
    this.#texts.set(id, texts);
    while (this.#texts.size > KEEP_TEXTS) this.#texts.delete(this.#texts.keys().next().value);
  }

  async #lookAt(results = []) {
    let changed = false;
    await Promise.all(
      results.map(async (r) => {
        const facts = await this.#media.facts(r).catch(() => null);
        if (facts?.v !== this.#facts.get(r.id)?.v || !this.#facts.has(r.id)) changed = true;
        this.#facts.set(r.id, facts);
      }),
    );
    if (changed) this.publish();
  }

  #saveSoon() {
    clearTimeout(this.#saveTimer);
    this.#saveTimer = setTimeout(() => this.save(), 2000);
  }

  async save() {
    clearTimeout(this.#saveTimer);
    const chats = Object.fromEntries([...this.#index].filter(([id, info]) => info.key && (!this.#loaded || this.#find(id))));
    const results = new Set(Object.values(chats).flatMap((info) => info.results.map((r) => r.id)));
    const facts = Object.fromEntries([...this.#facts].filter(([id, f]) => f && results.has(id)));
    const temp = `${this.indexFile}.tmp`;
    try {
      await fs.writeFile(temp, JSON.stringify({ version: READS, chats, facts }), { mode: 0o600 });
      await fs.rename(temp, this.indexFile);
    } catch (error) {
      this.#log(`could not save what the board read: ${error.message}`);
    }
  }

  // ---- what a page asks for ----

  watch(page, chats) {
    if (chats === null) this.#viewers.delete(page);
    else this.#viewers.set(page, new Set(chats));
    this.#machines.watched(this.#viewers.size > 0);
    this.#readSoon();
  }

  async chat(id) {
    const thread = this.#find(id);
    if (!thread) throw new T3Error('This chat is gone.', 'gone');
    const kept = this.#texts.get(id);
    if (thread.away) {
      if (!kept) throw new T3Error(`${this.#machines.name(thread.far)} does not answer right now. The chat opens again when it is back.`, 'away');
    } else if (!kept || (kept.key !== keyOf(thread) && !isWorking(thread))) {
      await this.#reading?.catch(() => {});
      if (this.#texts.get(id)?.key !== keyOf(thread)) await this.#read(thread);
    } else this.#lookAt(this.#index.get(id)?.results);
    const { messages, more } = this.#texts.get(id);
    const info = this.#index.get(id);
    const known = new Set(info?.results.map((r) => r.id));
    const at = { base: this.#base(thread), home: this.#cfg.home };
    return {
      id,
      rev: info?.rev,
      more,
      messages: messages.map(({ pictures, ...m }) => ({
        ...m,
        text: m.role === 'agent' ? withResultLinks(m.text, id, at, known) : m.text,
        ...(pictures?.length ? { pictures: pictures.map((p) => p.name) } : {}),
      })),
    };
  }

  // A picture you attached to one of your messages.
  picture(id, messageId, n) {
    return this.#texts.get(id)?.messages.find((m) => m.id === messageId)?.pictures?.[n]?.path ?? null;
  }

  result(resultId) {
    for (const info of this.#index.values()) {
      const found = info.results?.find((r) => r.id === resultId);
      if (found) return found;
    }
    return null;
  }

  // ---- what you do ----

  async act(input) {
    const { op } = input;
    const store = this.#store;
    // Any chat, for what the board only keeps for itself.
    const any = () => {
      const thread = this.#find(input.chat);
      if (!thread) throw new BadRequest('This chat is gone.');
      return thread;
    };
    const chat = () => {
      const thread = any();
      if (thread.far) throw new BadRequest(`This chat runs on ${this.#machines.name(thread.far)}. The board can only read it. Open it in T3 to go on.`);
      return thread;
    };
    switch (op) {
      case 'folder.add':
        return { folder: store.addFolder(input) };
      case 'folder.rename':
        return store.renameFolder(input);
      case 'folder.remove':
        return store.removeFolder(input);
      case 'chat.file':
        any();
        return store.fileChat(input);
      case 'chat.star':
        await this.#t3.pin(chat().id, Boolean(input.on));
        return;
      case 'chat.done':
        await this.#t3.settle(chat().id, Boolean(input.on));
        return;
      case 'chat.snooze': {
        const thread = chat();
        const at = input.until ? Date.parse(input.until) : null;
        if (at === null) return void (await this.#t3.snooze(thread.id, null));
        if (!(at > Date.now())) throw new BadRequest('This time is over already.');
        // T3 would take the wish and do nothing with it.
        if (thread.pendingRuntimeRequest && thread.pendingRuntimeRequest.kind !== 'user_input') throw new BadRequest('It waits for your OK, so T3 can not snooze it.');
        if (JUST.has(thread.status)) throw new BadRequest('It is just starting. Try again in a moment.');
        await this.#t3.snooze(thread.id, new Date(at).toISOString());
        return;
      }
      case 'devices.look':
        // How busy they are. Nobody waits for it, it comes as a change.
        this.#machines.measure().catch((error) => this.#log(`could not ask the machines: ${error.message}`));
        return;
      case 'limits.look':
        // Every open page may ask. T3 hears it once in ten minutes.
        if (Date.now() - this.#limitsAsked < LIMITS_PAUSE_MS) return;
        this.#limitsAsked = Date.now();
        // Nobody waits for this, and what is on the page says how old it is.
        this.#t3.lookAtLimits().catch((error) => this.#log(`could not look at the plans: ${error.message}`));
        return;
      case 'chat.seen': {
        const thread = any();
        if (!isUnseen(thread)) return;
        if (thread.far) return this.#machines.look(thread.id);
        await this.#t3.visit(thread.id, new Date().toISOString());
        return;
      }
      case 'chat.send': {
        const words = String(input.text ?? '').trim();
        if (!words) throw new BadRequest('Write something first.');
        if (words.length > 20000) throw new BadRequest('This message is too long.');
        return this.#once(chat().id, () => this.#t3.send(input.chat, words));
      }
      case 'chat.new':
        return { chat: await this.#newChat(input) };
      case 'note.add':
        chat();
        return { note: store.addNote(input) };
      case 'note.edit':
        return store.editNote(input);
      case 'note.remove':
        return store.removeNote(input);
      case 'note.fixed':
        return store.markFixed(input);
      case 'notes.send':
        return this.#once(chat().id, () => this.#sendNotes(input.chat));
      case 'pick':
        chat();
        return store.pick(input);
      case 'sticky.add':
        return { sticky: store.addSticky(input) };
      case 'sticky.set':
        return store.setSticky(input);
      case 'sticky.remove':
        return store.removeSticky(input);
      case 'idea.send':
        return this.#once(input.sticky, () => this.#sendIdea(input));
      case 'studio.seat':
        if (input.chat) chat();
        return store.seat(input);
      // A new chat that takes a seat right away. Its first message is the one you read and changed.
      case 'studio.start':
        return this.#once(`seat:${input.seat}`, async () => {
          store.checkSeat(input.seat);
          const made = await this.#newChat(input);
          store.seat({ seat: input.seat, chat: made });
          return { chat: made };
        });
      case 'settings':
        return store.setSettings(input);
      default:
        throw new BadRequest('The board does not know how to do that.');
    }
  }

  // Never sends the same thing twice because of a double click.
  async #once(key, work) {
    if (this.#sending.has(key)) throw new BadRequest('Still sending the last one.');
    this.#sending.add(key);
    try {
      return await work();
    } finally {
      this.#sending.delete(key);
    }
  }

  async #sendNotes(id) {
    const notes = this.#store.data.notes.filter((n) => n.chat === id && n.status === 'draft');
    const pick = this.#store.data.picks[id];
    const waiting = pick && !pick.sent ? pick : null;
    if (!notes.length && !waiting) throw new BadRequest('There is nothing to send.');
    const results = (this.#index.get(id)?.results ?? []).map((r) => ({ ...r, pages: this.#facts.get(r.id)?.pages }));
    const sentAt = new Date().toISOString();
    await this.#t3.send(id, message({ notes, pick: waiting, results }));
    this.#store.notesSent(notes, id, sentAt);
  }

  // One idea for several places: the same words to each of them, or one new chat that looks at all of them together.
  async #sendIdea({ sticky, text, to, together: home }) {
    const words = String(text ?? '').trim();
    if (!words) throw new BadRequest('Write the idea first.');
    if (words.length > 20000) throw new BadRequest('This idea is too long.');
    this.#store.setSticky({ sticky, text: words });
    const targets = (Array.isArray(to) ? to : []).slice(0, 30).map((link) => this.#target(String(link))).filter(Boolean);
    if (home) {
      if (!targets.length) throw new BadRequest('Pick what it should look at.');
      const seen = new Set();
      const about = targets.map((t) => ({
        project: t.project,
        folder: t.kind === 'folder' ? t.title : '',
        whole: t.kind === 'project',
        chats: t.chats
          .filter((c) => !seen.has(c.id) && seen.add(c.id))
          .map((c) => ({ ...c, results: (this.#index.get(c.id)?.results ?? []).filter((r) => r.run === this.#index.get(c.id).results.at(-1).run) })),
      }));
      const chat = await this.#newChat({ project: home, text: together({ text: words, about, environment: this.#t3.environment?.environmentId }) });
      this.#store.ideaSent(sticky, [...new Set([...targets.map((t) => t.link), `chat:${chat}`])]);
      return { chat, sent: 1, failed: [] };
    }
    if (!targets.length) throw new BadRequest('Pick who gets this idea.');
    const links = [];
    const failed = [];
    const got = new Set();
    for (const t of targets) {
      // A folder means the chats in it. A whole project gets a new chat.
      const goals = t.kind === 'project' ? [{ id: t.id, title: t.title, fresh: true }] : t.chats;
      if (t.kind === 'folder') links.push(t.link);
      for (const goal of goals) {
        if (got.has(goal.id)) continue;
        try {
          if (goal.machine) throw new BadRequest(`it runs on ${this.#machines.name(goal.machine)}, and the board can only read there`);
          if (!goal.fresh) await this.#t3.send(goal.id, words);
          links.push(`chat:${goal.fresh ? await this.#newChat({ project: goal.id, text: words }) : goal.id}`);
          got.add(goal.id);
        } catch (error) {
          failed.push({ link: goal.fresh ? t.link : `chat:${goal.id}`, title: goal.title, error: error.message });
        }
      }
    }
    if (!got.size) throw new BadRequest(failed[0]?.error ?? 'There is no chat in this folder.');
    // What did not go out stays tied and can be sent again.
    if (failed.length) this.#store.setSticky({ sticky, links: failed.map((f) => f.link) });
    else this.#store.ideaSent(sticky, links);
    return { sent: got.size, failed };
  }

  // What a tie of an idea stands for: one chat, the chats of a folder, or all that goes on in a project.
  #target(link) {
    const [, kind, id] = /^(chat|folder|project):(.+)$/s.exec(link) ?? [];
    const all = (keep) => this.#all().filter(keep).map((t) => this.#chatView(t)).filter((c) => c.state !== 'done');
    const going = (chats) => chats.filter((c) => c.state !== 'idle');
    if (kind === 'chat' && this.#find(id)) {
      const thread = this.#find(id);
      return { link, kind, id, title: thread.title, project: this.#home(thread.projectId)?.title ?? '', chats: [this.#chatView(thread)] };
    }
    if (kind === 'folder') {
      const folder = this.#store.data.folders.find((f) => f.id === id);
      const chats = all((t) => this.#store.data.filed[t.id] === id);
      return folder && { link, kind, id, title: folder.name, project: this.#home(folder.project)?.title ?? '', chats: going(chats).length ? going(chats) : chats };
    }
    const project = kind === 'project' && this.#home(id);
    return project ? { link, kind, id, title: project.title, project: project.title, chats: going(all((t) => t.projectId === id)) } : null;
  }

  async #newChat({ project, text }) {
    const words = String(text ?? '').trim();
    if (!words) throw new BadRequest('Write what it should do.');
    if (words.length > 20000) throw new BadRequest('This message is too long.');
    if (this.#extra.has(project)) throw new BadRequest(`This project is only on ${this.#machines.name(this.#extra.get(project).far)}. Start the chat there.`);
    if (!this.#projects.has(project)) throw new BadRequest('This project is gone.');
    const like = this.#lastUsed(project);
    if (!like) throw new BadRequest('Start the first chat in T3, so the board knows which model you use.');
    return this.#t3.launch({ projectId: project, text: words, like });
  }

  // A new chat uses the same model and mode as the last one you started in this project.
  #lastUsed(project) {
    const mine = [...this.#threads.values()].filter((t) => t.createdBy === 'user').sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return mine.find((t) => t.projectId === project) ?? mine[0] ?? null;
  }

  // ---- what the pages see ----

  publish() {
    if (this.#publishTimer) return;
    this.#publishTimer = setTimeout(() => {
      this.#publishTimer = null;
      const change = this.#difference();
      if (change) this.emit('change', change);
    }, 80);
  }

  state() {
    // Asking for everything must not swallow a change the other pages still have to hear about.
    const change = this.#difference();
    if (change) this.emit('change', change);
    return {
      projects: [...this.#sent.projects.values()].map((p) => JSON.parse(p)),
      chats: [...this.#sent.chats.values()].map((c) => JSON.parse(c)),
      ...JSON.parse(this.#sent.board),
      limits: JSON.parse(this.#sent.limits),
      lists: JSON.parse(this.#sent.lists),
      machines: JSON.parse(this.#sent.machines),
      status: JSON.parse(this.#sent.status),
    };
  }

  #difference() {
    const change = {};
    const compareList = (name, items) => {
      const now = new Map(items.map((item) => [item.id, JSON.stringify(item)]));
      const before = this.#sent[name];
      const set = [...now].filter(([id, json]) => before.get(id) !== json).map(([id]) => items.find((item) => item.id === id));
      const gone = [...before.keys()].filter((id) => !now.has(id));
      if (set.length) change[name] = set;
      if (gone.length) change[`${name}Gone`] = gone;
      this.#sent[name] = now;
    };
    const compareOne = (name, value) => {
      const json = JSON.stringify(value);
      if (json !== this.#sent[name]) change[name] = value;
      this.#sent[name] = json;
    };
    compareList('projects', this.#open().map((p) => this.#projectView(p)));
    const chats = this.#all().map((t) => this.#chatView(t));
    compareList('chats', chats);
    this.#wakeUp();
    // Before T3 has answered there are no chats, and nobody should lose their place because of that.
    if (this.#loaded) this.#store.setWall(settle(this.#store.data.wall, this.#standing(chats)));
    const { folders, notes, stickies, wall, picks, studio, settings } = this.#store.data;
    compareOne('board', { folders, notes, stickies, wall, picks, studio, settings });
    compareOne('limits', this.#limits);
    compareOne('lists', this.#lists.view());
    compareOne('machines', this.#machines.view());
    compareOne('status', { state: this.#t3.status, reason: this.#t3.reason, loaded: this.#loaded, version: this.#t3.environment?.serverVersion ?? '', environment: this.#t3.environment?.environmentId ?? '' });
    if (change.board) {
      Object.assign(change, change.board);
      delete change.board;
    }
    return Object.keys(change).length ? change : null;
  }

  // T3 says nothing when the time of a snoozed chat is over, so the board looks at the clock itself.
  #wakeUp() {
    clearTimeout(this.#wakeTimer);
    const next = Math.min(...this.#all().filter(isSnoozed).map((t) => Date.parse(t.snoozedUntil)));
    if (next < Infinity) this.#wakeTimer = setTimeout(() => this.publish(), clamp(next - Date.now() + 50, 50, 6 * 3600e3));
  }

  #open() {
    return [...[...this.#projects.values()].filter((p) => !p.archivedAt), ...this.#extra.values()];
  }

  #standing(chats) {
    const order = this.#store.data.settings.order;
    return {
      projects: this.#open().map((p) => p.id).sort((a, b) => order.indexOf(a) - order.indexOf(b)),
      chats: chats.map((c) => ({ id: c.id, project: c.project, state: c.state, folder: c.folder, at: c.at, made: c.made })),
      folders: this.#store.data.folders,
    };
  }

  #projectView(project) {
    const icon = project.projectIcon;
    const like = this.#lastUsed(project.id);
    let shown = null;
    if (icon?.kind === 'emoji') shown = { emoji: icon.emoji };
    else if (icon?.kind === 'monogram') shown = { mono: icon.text, color: icon.color };
    else if (icon?.kind === 'lucide' && this.#icons?.[icon.name]) shown = { svg: this.#icons[icon.name], color: icon.color };
    return { id: project.id, title: project.title, icon: shown, model: like?.modelSelection?.model ?? '', ...(project.far ? { machine: project.far } : {}) };
  }

  #chatView(thread) {
    const info = this.#index.get(thread.id);
    // A file that is gone has null facts and is not shown.
    const results = (info?.results ?? []).filter((r) => this.#facts.get(r.id) !== null).map((r) => this.#resultView(r));
    const { state, note, resetAt } = describe(thread, info, this.#endedAt.has(thread.id));
    const helpers = [...this.#helpers.values()].filter((id) => id === thread.id).length;
    return {
      id: thread.id,
      project: thread.projectId,
      title: thread.title,
      ...(thread.far ? { machine: thread.far } : {}),
      ...(thread.away ? { away: thread.away } : {}),
      state,
      note,
      line: info?.line ?? '',
      ask: isWorking(thread) ? '' : (info?.ask ?? ''),
      waits: Boolean(thread.pendingRuntimeRequest),
      failed: thread.status === 'failed',
      ...(resetAt ? { resetAt } : {}),
      unseen: isUnseen(thread),
      ...(isSnoozed(thread) ? { snoozed: thread.snoozedUntil } : {}),
      at: thread.latestRunCompletedAt ?? thread.latestUserMessageAt ?? thread.createdAt,
      made: thread.createdAt,
      ...(isWorking(thread) ? { since: thread.activityRunStartedAt ?? thread.latestRunStartedAt ?? thread.latestRunRequestedAt } : {}),
      model: modelOf(thread.modelSelection),
      ...(helpers ? { helpers } : {}),
      star: thread.pinnedAt ? (thread.pinOrderKey ?? 'z') : null,
      folder: this.#store.data.filed[thread.id] ?? null,
      ...this.#company(thread, info),
      rev: info?.rev ?? '',
      read: Boolean(info?.key),
      results,
    };
  }

  // The chats this one hears from, the one that started it, and who wrote to it last.
  #company(thread, info) {
    const from = (info?.senders ?? []).filter((id) => id !== thread.id && this.#find(id));
    // The first message counts too. In chats read by an older version it may be the only one with a time.
    const gave = info?.gave ?? (info?.opened?.by ? { at: info.opened.at, by: info.opened.by } : null);
    const last = gave && this.#find(gave.by) ? { gave } : {};
    // Whose work it is on right now: the chats that wrote to it after you did, or in the same go. The map follows that
    // back to the conductor. After a day it is no longer about that.
    const { gives = {}, own = null } = info ?? {};
    const work = Object.entries(gives).filter(([id, g]) => id !== thread.id && this.#find(id) && Date.now() - Date.parse(g.at) < DAY_MS && !(own && own.at >= g.at && own.run !== g.run)).map(([id, g]) => ({ by: id, at: g.at }));
    if (work.length) last.work = work;
    if (thread.createdBy !== 'agent') return from.length ? { from, ...last } : {};
    // Until the chat has been read back to its beginning, its first message is not known.
    const by = info?.gaps?.some((gap) => !gap.until) ? null : info?.opened?.by;
    return { ...(from.length ? { from } : {}), ...last, agent: true, ...(by && this.#find(by) ? { by } : {}) };
  }

  #resultView(r) {
    const { v, ...facts } = this.#facts.get(r.id) ?? {};
    return {
      id: r.id,
      kind: r.kind,
      title: r.title,
      ...(r.path ? { name: path.basename(r.source ?? r.path), src: this.#cfg.sign(r.id) } : { url: r.url }),
      ...(r.shown ? { shown: true } : {}),
      ...(r.about?.length ? { about: r.about } : {}),
      at: r.at,
      run: r.run,
      ...(v ? { v } : {}),
      ...facts,
    };
  }
}

// Adds up who wrote to a chat over several readings. The oldest message says who started it.
const whoWrote = (known, part) => ({
  senders: [...new Set([...(known?.senders ?? []), ...part.senders])],
  opened: !part.opened || (known?.opened && known.opened.at < part.opened.at) ? known?.opened ?? null : part.opened,
  gave: !part.gave || (known?.gave && known.gave.at > part.gave.at) ? known?.gave ?? null : part.gave,
  gives: Object.fromEntries(Object.entries({ ...known?.gives, ...part.gives }).map(([id, g]) => [id, known?.gives?.[id]?.at > g.at ? known.gives[id] : g])),
  own: !part.own || (known?.own && known.own.at > part.own.at) ? known?.own ?? null : part.own,
});

// The model as T3 names it, and how hard it thinks.
const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);
export function modelOf(selection) {
  if (!selection?.model) return null;
  const claude = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{6,})?(?:\[.*\])?$/.exec(selection.model);
  const name = claude ? `${capital(claude[1])} ${claude[2]}${claude[3] ? `.${claude[3]}` : ''}` : selection.model.split('-').map((word) => (word === 'gpt' ? 'GPT' : capital(word))).join(' ').replace(/^GPT /, 'GPT-');
  const effort = (selection.options ?? []).find((o) => /effort/i.test(o.id))?.value;
  return { name, ...(typeof effort === 'string' ? { effort: { xhigh: 'Extra high' }[effort] ?? capital(effort) } : {}) };
}

const compare = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Helper agents, side chats and workflow steps live inside their parent chat, as in T3's own list.
const isHelper = (t) => t.lineage?.relationshipToParent === 'subagent';
const isListed = (t) => !isHelper(t) && !t.lineage?.sideChat && !t.lineage?.workflowStep;

const here = (t3) => t3.environment?.environmentId;

const isWorking = (t) => LIVE.has(t.status) || t.activityRunStatus != null || (t.pendingBackgroundTasks?.length ?? 0) > 0;

// A snoozed chat that is back wants to be looked at again, also when you had read it before.
const isBack = (t) => Boolean(t.snoozedUntil && Date.parse(t.snoozedUntil) <= Date.now() && (!t.lastVisitedAt || Date.parse(t.lastVisitedAt) < Date.parse(t.snoozedUntil)));
const isUnseen = (t) => Boolean(t.latestRunCompletedAt && (!t.lastVisitedAt || t.lastVisitedAt < t.latestRunCompletedAt)) || isBack(t);

// The same rule as in T3: what needs you now, or went wrong after you put it to sleep, does not sleep on.
const JUST = new Set(['preparing', 'queued', 'starting']);
const later = (at, than) => !than || !at || Date.parse(at) > Date.parse(than);
const wakes = (t) => {
  const request = t.pendingRuntimeRequest;
  if (request && (request.kind !== 'user_input' || later(request.createdAt, t.snoozedAt))) return true;
  return Boolean(t.pendingSubagentRequest) || t.pendingGuestMessageCount > 0 || (t.status === 'failed' && later(t.latestRunCompletedAt, t.snoozedAt));
};
const isSnoozed = (t) => Boolean(t.snoozedUntil && Date.parse(t.snoozedUntil) > Date.now()) && !wakes(t);

const keyOf = (t) => t.key ?? [t.latestRunId, t.status, t.activityRunStatus ?? '', t.itemCount, t.latestUserMessageAt, t.pendingRuntimeRequest?.id ?? ''].join('|');

const revision = (messages) => `${messages.length}-${messages.at(-1)?.id ?? ''}-${messages.at(-1)?.text.length ?? 0}-${messages.at(-1)?.answer ? 1 : 0}`;

const sentence = (text, max = 160) => {
  const first = String(text ?? '').replace(/\s+/g, ' ').trim().match(/^.*?[.!?](?=\s|$)/)?.[0] ?? String(text ?? '').trim();
  return first.length > max ? `${first.slice(0, max - 1).trimEnd()}…` : first;
};

// One word and one line that say where a chat stands.
function describe(t, info, justEnded) {
  if (t.settledOverride === 'settled') return { state: 'done', note: '' };
  if (isSnoozed(t)) return { state: 'idle', note: 'Snoozed.' };
  // Nobody knows whether it still works. What waited for you still does.
  if (t.away && isWorking(t) && !t.pendingRuntimeRequest) return { state: 'idle', note: 'It was working when its machine was last seen.' };
  const request = t.pendingRuntimeRequest;
  if (request) {
    const asks = /input|question|secret|link/.test(request.kind ?? '');
    return { state: 'needs', note: info?.question || (asks ? 'It has a question for you.' : 'It wants your OK to go on.') };
  }
  if (t.pendingGuestMessageCount > 0) return { state: 'needs', note: 'A message from a guest is waiting.' };
  if (isWorking(t) || justEnded) {
    if (t.blockedOnThreadWait) return { state: 'running', note: 'Waiting for another chat.' };
    // A second message can wait while the first one is still being worked on.
    const waits = (status) => status === 'queued' || status === 'preparing';
    if (waits(t.status) && (t.activityRunStatus == null || waits(t.activityRunStatus))) return { state: 'running', note: 'About to start.' };
    const background = !LIVE.has(t.status) && t.activityRunStatus == null;
    const latest = info?.lineRun === t.latestRunId ? info.line : '';
    return { state: 'running', note: latest || (background ? 'in the background' : '') };
  }
  const unseen = isUnseen(t);
  if (t.interactionMode === 'plan' && t.hasActionableProposedPlan) return { state: 'needs', note: 'A plan is ready for you.' };
  if (t.status === 'failed') {
    const limit = t.lastErrorClass === 'usage_limit';
    const note = limit ? 'It stopped at the usage limit.' : `It stopped: ${sentence(t.lastError) || 'something went wrong.'}`;
    return { state: unseen ? 'needs' : 'idle', note, resetAt: limit ? t.usageLimitResetAt : null };
  }
  if (t.status === 'interrupted' && !t.latestRunStopRequested && unseen) return { state: 'needs', note: 'It was cut off before it finished.' };
  if (!unseen) return { state: 'idle', note: '' };
  if (info?.ask) return { state: 'needs', note: info.ask };
  return { state: 'ready', note: info?.line ?? '' };
}
