// What the board itself remembers: folders, notes, ideas, choices, places and settings.
// One small file, written safely: a crash halfway leaves the old file in place.
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { TOPICS } from './lists.mjs';

const EMPTY = {
  version: 1,
  folders: [], // { id, project, name }
  filed: {}, // chat id -> folder id
  notes: [], // see addNote
  stickies: [], // your ideas: { id, text, links, at, sent }. Links are 'chat:<id>', 'folder:<id>' or 'project:<id>'
  wall: { order: [], slots: {} }, // which place each chat has in its project, see places.mjs
  picks: {}, // chat id -> { result, at, sent }
  studio: { seats: {} }, // who leads: conductor, or one of the topics in lists.mjs -> chat id
  settings: { theme: 'dark', hidden: [], order: [] },
};

export class BadRequest extends Error {}

export const SEATS = ['conductor', ...TOPICS];

const text = (value, max, what) => {
  if (typeof value !== 'string') throw new BadRequest(`${what} is missing.`);
  const clean = value.replace(/\u0000/g, '').trim();
  if (!clean) throw new BadRequest(`${what} is empty.`);
  if (clean.length > max) throw new BadRequest(`${what} is too long.`);
  return clean;
};
const id = (value, what = 'id') => {
  if (typeof value !== 'string' || !value || value.length > 300) throw new BadRequest(`${what} is missing.`);
  return value;
};
const number = (value, min, max, what) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new BadRequest(`${what} is not a number.`);
  return Math.min(max, Math.max(min, value));
};
const MAX_IDEA = 6000;
const ties = (links) => {
  if (!Array.isArray(links)) throw new BadRequest('The connections are missing.');
  return [...new Set(links.filter((l) => typeof l === 'string' && /^(chat|folder|project):./.test(l) && l.length <= 320))].slice(0, 30);
};
// Ideas from the older canvas had a place and a colour, and could lie on a project.
const asIdea = ({ id: key, text: words = '', links = [], zone, at, sent }) => ({ id: key, text: words, links: links.length || !zone ? links : [`project:${zone}`], at: at ?? new Date(0).toISOString(), ...(sent ? { sent } : {}) });
const round = (value, places = 4) => Math.round(value * 10 ** places) / 10 ** places;

export class Store extends EventEmitter {
  #file;
  #log;
  #timer = null;
  #writing = Promise.resolve();
  #dirty = false;

  constructor(dir, log) {
    super();
    this.#file = path.join(dir, 'board.json');
    this.#log = log;
    this.data = structuredClone(EMPTY);
  }

  async load() {
    for (const file of [this.#file, `${this.#file}.bak`]) {
      try {
        const saved = JSON.parse(await fs.readFile(file, 'utf8'));
        const { zones, ...rest } = saved;
        this.data = { ...structuredClone(EMPTY), ...rest, stickies: (saved.stickies ?? []).map(asIdea), settings: { ...structuredClone(EMPTY.settings), ...saved.settings } };
        // Keep the last good copy aside.
        if (file === this.#file) await fs.copyFile(file, `${file}.bak`);
        return;
      } catch (error) {
        if (error.code !== 'ENOENT') this.#log(`could not read ${path.basename(file)}: ${error.message}`);
      }
    }
  }

  #changed() {
    this.#dirty = true;
    this.emit('change');
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush(), 250);
  }

  flush() {
    clearTimeout(this.#timer);
    if (!this.#dirty) return this.#writing;
    this.#dirty = false;
    const body = JSON.stringify(this.data, null, 1);
    this.#writing = this.#writing.then(async () => {
      const temp = `${this.#file}.tmp`;
      try {
        await fs.writeFile(temp, body, { mode: 0o600 });
        await fs.rename(temp, this.#file);
      } catch (error) {
        this.#dirty = true;
        this.#log(`could not save the board: ${error.message}`);
        clearTimeout(this.#timer);
        this.#timer = setTimeout(() => this.flush(), 15e3);
        this.#timer.unref();
      }
    });
    return this.#writing;
  }

  // ---- folders ----

  addFolder({ project, name }) {
    const clean = text(name, 60, 'The folder name');
    id(project, 'The project');
    const same = this.data.folders.find((f) => f.project === project && f.name.toLowerCase() === clean.toLowerCase());
    if (same) return same.id;
    const folder = { id: randomUUID(), project, name: clean };
    this.data.folders.push(folder);
    this.#changed();
    return folder.id;
  }

  renameFolder({ folder, name }) {
    this.#find('folders', folder, 'folder').name = text(name, 60, 'The folder name');
    this.#changed();
  }

  // Chats in it are not touched. They move back to the open list.
  removeFolder({ folder }) {
    this.#remove('folders', folder, 'folder');
    for (const [chat, f] of Object.entries(this.data.filed)) if (f === folder) delete this.data.filed[chat];
    this.#changed();
  }

  fileChat({ chat, folder }) {
    id(chat, 'The chat');
    if (folder) this.data.filed[chat] = this.#find('folders', folder, 'folder').id;
    else delete this.data.filed[chat];
    this.#changed();
  }

  // ---- notes ----

  addNote(input) {
    const chat = id(input.chat, 'The chat');
    const mine = this.data.notes.filter((n) => n.chat === chat);
    const note = {
      id: randomUUID(),
      n: Math.max(0, ...mine.map((n) => n.n)) + 1,
      chat,
      text: text(input.text, 4000, 'The note'),
      status: 'draft',
      at: new Date().toISOString(),
    };
    if (input.result) {
      note.result = id(input.result, 'The result');
      if (typeof input.x === 'number' && typeof input.y === 'number') {
        note.x = round(number(input.x, 0, 1, 'x'));
        note.y = round(number(input.y, 0, 1, 'y'));
        // The size of what was clicked, so the pin also lands right on smaller pictures of it.
        if (Array.isArray(input.of)) note.of = [0, 1].map((i) => Math.round(number(input.of[i], 1, 1e6, 'size')));
      }
      if (input.page !== undefined) note.page = Math.round(number(input.page, 1, 1e5, 'page'));
      if (input.line !== undefined) note.line = Math.round(number(input.line, 1, 1e7, 'line'));
      if (input.seconds !== undefined) note.seconds = round(number(input.seconds, 0, 1e6, 'time'), 1);
      if (typeof input.cell === 'string' && input.cell) note.cell = input.cell.slice(0, 120);
      if (typeof input.quote === 'string' && input.quote.trim()) note.quote = input.quote.replace(/\s+/g, ' ').trim().slice(0, 300);
    }
    this.data.notes.push(note);
    this.#changed();
    return note.id;
  }

  editNote({ note, text: words }) {
    const found = this.#find('notes', note, 'note');
    if (found.status !== 'draft') throw new BadRequest('This note was sent already. Add a new one instead.');
    found.text = text(words, 4000, 'The note');
    this.#changed();
  }

  removeNote({ note }) {
    this.#remove('notes', note, 'note');
    this.#changed();
  }

  markFixed({ note, on }) {
    const found = this.#find('notes', note, 'note');
    if (on) {
      found.was = found.status === 'fixed' ? found.was : found.status;
      found.status = 'fixed';
    } else if (found.status === 'fixed') {
      found.status = found.was ?? 'draft';
      delete found.was;
    }
    this.#changed();
  }

  notesSent(notes, chat, sentAt) {
    for (const n of notes) {
      n.status = 'sent';
      n.sentAt = sentAt;
    }
    if (this.data.picks[chat]) this.data.picks[chat].sent = sentAt;
    this.#changed();
  }

  // The chat finished a run that started after these notes went out.
  notesAnswered(chat, startedAt) {
    const mine = this.data.notes.filter((n) => n.chat === chat && n.status === 'sent' && n.sentAt < startedAt);
    if (!mine.length) return;
    for (const n of mine) n.status = 'answered';
    this.#changed();
  }

  // ---- choosing a result ----

  pick({ chat, result }) {
    id(chat, 'The chat');
    if (result) this.data.picks[chat] = { result: id(result, 'The result'), at: new Date().toISOString() };
    else delete this.data.picks[chat];
    this.#changed();
  }

  // ---- ideas ----

  // The page may name the idea itself, so you can go on typing before it is saved.
  addSticky({ sticky: wanted, text: words = '', links = [] }) {
    const free = typeof wanted === 'string' && /^[\w-]{8,64}$/.test(wanted) && !this.data.stickies.some((s) => s.id === wanted);
    const sticky = { id: free ? wanted : randomUUID(), text: String(words).slice(0, MAX_IDEA), links: ties(links), at: new Date().toISOString() };
    this.data.stickies.push(sticky);
    this.#changed();
    return sticky.id;
  }

  setSticky({ sticky, text: words, links }) {
    const found = this.#find('stickies', sticky, 'idea');
    if (words !== undefined) {
      const next = String(words).slice(0, MAX_IDEA);
      if (next.trim() !== found.text.trim()) delete found.sent; // other words are a new idea
      found.text = next;
    }
    if (links !== undefined) {
      const next = ties(links);
      if (next.some((link) => !found.links.includes(link))) delete found.sent; // someone new should hear it
      found.links = next;
    }
    this.#changed();
  }

  ideaSent(sticky, links) {
    const found = this.data.stickies.find((s) => s.id === sticky);
    if (!found) return; // thrown away while it was being sent
    found.links = ties(links);
    found.sent = new Date().toISOString();
    this.#changed();
  }

  removeSticky({ sticky }) {
    this.#remove('stickies', sticky, 'idea');
    this.#changed();
  }

  // ---- places ----

  setWall(wall) {
    if (JSON.stringify(wall) === JSON.stringify(this.data.wall)) return;
    this.data.wall = wall;
    this.#changed();
  }

  // ---- the studio: who leads ----

  checkSeat(seat) {
    if (!SEATS.includes(seat)) throw new BadRequest('There is no such seat.');
  }

  // One chat has one seat. Without a chat the seat is empty again.
  seat({ seat, chat }) {
    this.checkSeat(seat);
    const seats = Object.fromEntries(Object.entries(this.data.studio.seats).filter(([name, who]) => name !== seat && who !== chat));
    if (chat) seats[seat] = id(chat, 'The chat');
    this.data.studio = { seats };
    this.#changed();
  }

  // ---- settings ----

  setSettings({ theme, hidden, order, color, machines }) {
    const list = (value) => value.filter((v) => typeof v === 'string').slice(0, 300);
    if (['dark', 'light', 'auto'].includes(theme)) this.data.settings.theme = theme;
    if (Array.isArray(hidden)) this.data.settings.hidden = list(hidden);
    if (Array.isArray(order)) this.data.settings.order = list(order);
    // Whether the chats of the other machines T3 is linked to are here too. They are, until you say no.
    if (typeof machines === 'boolean') this.data.settings.machines = machines;
    // Your own colour for one project. Without a name it goes back to the one it had.
    if (color && typeof color === 'object') {
      const colors = { ...this.data.settings.colors };
      if (typeof color.name === 'string' && /^[a-z]{1,20}$/.test(color.name)) colors[id(color.project, 'The project')] = color.name;
      else delete colors[id(color.project, 'The project')];
      this.data.settings.colors = colors;
    }
    this.#changed();
  }

  #find(list, wanted, what) {
    const found = this.data[list].find((item) => item.id === wanted);
    if (!found) throw new BadRequest(`This ${what} is gone.`);
    return found;
  }

  #remove(list, wanted, what) {
    this.#find(list, wanted, what);
    this.data[list] = this.data[list].filter((item) => item.id !== wanted);
  }
}
