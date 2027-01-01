// The lists the topic chats and the conductor keep: one small text file for each topic, one line for each item.
// The board only reads them. What it cannot make sense of it hands on as it is, so that nothing is ever hidden.
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';

export const TOPICS = ['ideas', 'money', 'design', 'tech', 'marketing'];
const NAMES = [...TOPICS, 'decisions']; // decisions: what belongs to no topic
const LOOK_MS = 2000;
const FRESH_MS = 300; // a file that changed a moment ago may still be half written
const MAX_BYTES = 256e3;
const MAX_LINES = 600;

// ---- days ----

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTH = `(${MONTHS.map((m) => (m.length > 3 ? `${m.slice(0, 3)}(?:${m[0] === 's' ? 't|' : ''}${m.slice(3)})?` : m)).join('|')})\\.?`;
const day = (y, m, d) => {
  const at = new Date(Date.UTC(y, m, d));
  return at.getUTCMonth() === m && at.getUTCDate() === d ? at.toISOString().slice(0, 10) : null;
};
const plus = (iso, days) => new Date(Date.parse(`${iso}T00:00Z`) + days * 864e5).toISOString().slice(0, 10);

/** The first day a text names, as 2027-01-31. from: when it was written, for "today", "Friday" and days without a year. */
export function dayIn(text, from = null) {
  const words = text.toLowerCase();
  const iso = /\b(\d{4})-(\d\d)-(\d\d)\b/.exec(words);
  if (iso) return day(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const a = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+${MONTH}(?:,?\\s+(\\d{4}))?\\b`).exec(words);
  const b = new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`).exec(words);
  if (a || b) {
    const [d, month, year] = a ? [a[1], a[2], a[3]] : [b[2], b[1], b[3]];
    const on = (y) => day(Number(y), MONTHS.findIndex((m) => m.startsWith(month.slice(0, 3))), Number(d));
    if (year) return on(year);
    if (!from) return null;
    const near = on(from.slice(0, 4));
    // In December, "27 Jan" is the one that comes.
    return near && near < plus(from, -31) ? on(Number(from.slice(0, 4)) + 1) : near;
  }
  if (!from) return null;
  if (/\b(today|tonight)\b/.test(words)) return from;
  if (/\btomorrow\b/.test(words)) return plus(from, 1);
  const week = /\b(sun|mon|tues|wednes|thurs|fri|satur)day\b/.exec(words);
  if (!week) return null;
  return plus(from, (DAYS.indexOf(week[1].slice(0, 3)) - new Date(`${from}T00:00Z`).getUTCDay() + 7) % 7);
}

/** The day something was written down. Without a year it is the last one of that name, because nobody writes in the future. */
function dayOf(text, today) {
  const sure = dayIn(text);
  const near = sure ? null : new RegExp(`\\b${MONTH}\\b`).test(text.toLowerCase()) ? dayIn(text, today) : null;
  return sure ?? (near && near > plus(today, 1) ? dayIn(text, `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`) : near);
}

// ---- lines ----

const ITEM = /^\s*[-*]\s*\[\s*(open|doing|later|done)\b\s*([^\]]*)\]\s*(\(t3-thread:[^)\s]*\))?\s*(.*)$/i;
const NOTHING = /^(-|–|—|none|nothing)?$/i;

/**
 * One line of a list: `- [open] project | what | needs: who | by: when | date, where from`.
 * A line that is not like that comes back as { text }, and with its state if at least that can be read.
 */
export function readLine(line, today = new Date().toISOString().slice(0, 10)) {
  const found = ITEM.exec(line);
  const state = found?.[1].toLowerCase();
  const plain = { text: line.trim(), ...(state ? { state } : {}) };
  if (!found) return plain;
  const parts = found[4].split('|').map((p) => p.trim());
  if (parts.length < 5) return plain;
  const [needs, by, last] = parts.slice(-3);
  const who = /^needs\s*:\s*(.*)$/i.exec(needs)?.[1];
  const when = /^by\s*:\s*(.*)$/i.exec(by)?.[1];
  const [project, what] = [parts[0], parts.slice(1, -3).join(' | ')];
  if (who === undefined || when === undefined || !project || !what) return plain;
  const added = dayOf(last, today);
  const extra = `${found[2].trim()} ${found[3] ?? ''}`.trim(); // the day it was done, or the chat that does it
  const due = NOTHING.test(when) ? null : dayIn(when, added);
  return { state, project, what, ...(extra ? { extra } : {}), needs: who, ...(NOTHING.test(when) ? {} : { by: when }), ...(due ? { due } : {}), ...(added ? { added } : {}), from: last };
}

/** A whole file. about: what stands behind its name in the first line. more: lines that are not shown. */
export function readList(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const title = /^#\s+\S/.test(lines[0] ?? '') ? lines.shift() : '';
  const about = /^#\s+[^(]*\((.+)\)\s*$/.exec(title)?.[1] ?? (/^#\s+\S+\s+(\S.*)$/.exec(title)?.[1] || '');
  return { ...(about ? { about } : {}), items: lines.slice(0, MAX_LINES).map((line) => readLine(line)), ...(lines.length > MAX_LINES ? { more: lines.length - MAX_LINES } : {}) };
}

// ---- the folder ----

export class Lists extends EventEmitter {
  #dir;
  #log;
  #known = new Map(); // name -> { sign, list }
  #timer = null;
  #busy = false;

  constructor(dir, log) {
    super();
    this.#dir = dir;
    this.#log = log;
  }

  async start() {
    await this.look(true);
    this.#next(LOOK_MS);
  }

  stop() {
    clearTimeout(this.#timer);
    this.#timer = null;
  }

  #next(ms) {
    clearTimeout(this.#timer);
    this.#timer = setTimeout(async () => {
      const soon = await this.look();
      if (this.#timer) this.#next(soon ? FRESH_MS : LOOK_MS);
    }, ms);
    this.#timer.unref();
  }

  /** Reads what has changed. Says whether a file is just being written, so that it should look again in a moment. */
  async look(now = false) {
    if (this.#busy) return false;
    this.#busy = true;
    let [changed, soon] = [false, false];
    for (const name of NAMES) {
      const known = this.#known.get(name);
      let next;
      try {
        const file = path.join(this.#dir, 'lists', `${name}.md`);
        const stat = await fs.stat(file);
        const sign = `${stat.ino} ${stat.mtimeMs} ${stat.size}`;
        if (known?.sign === sign) continue;
        if (!now && Math.abs(Date.now() - stat.mtimeMs) < FRESH_MS) {
          soon = true;
          continue;
        }
        next = { sign, list: stat.size > MAX_BYTES ? { lost: 'large' } : readList(await fs.readFile(file, 'utf8')) };
      } catch (error) {
        const lost = error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 'missing' : 'closed';
        next = { sign: lost, list: { lost } };
        if (known?.sign === lost) continue;
        if (lost === 'closed') this.#log(`could not read the list ${name}: ${error.message}`);
      }
      this.#known.set(name, next);
      changed = true;
    }
    this.#busy = false;
    if (changed) this.emit('change');
    return soon;
  }

  // Nobody has made that folder. That is no fault, the board works without it.
  get #none() {
    return this.#known.size > 0 && [...this.#known.values()].every(({ list }) => list.lost === 'missing');
  }

  /** What the page gets. */
  view() {
    return { folder: this.#dir, ...(this.#none ? { none: true } : {}), of: this.#none ? {} : Object.fromEntries([...this.#known].map(([name, { list }]) => [name, list])) };
  }

  /** The first message of a topic chat, read when somebody asks for it. Never an older text in its place. */
  async prompt(topic) {
    if (!TOPICS.includes(topic)) return null;
    const file = path.join(this.#dir, 'prompts', `${topic}.md`);
    try {
      const text = (await fs.readFile(file, 'utf8')).replace(/^﻿/, '').trim();
      return text ? { file, text } : { file, lost: 'empty' };
    } catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') return { file, lost: 'closed' };
      return { file, lost: this.#none ? 'none' : 'missing' };
    }
  }
}
