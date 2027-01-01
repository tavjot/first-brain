// What the lists of the topic chats say, sorted for you. Nothing in here touches the page.

const SOURCES = ['decisions', 'tech', 'money', 'marketing', 'design', 'ideas']; // where two things are equally urgent
const plain = (words) => String(words ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** It waits for you: it is not finished, not put off, and what it needs begins with the owner. */
export const isYours = (item) => (item.state === 'open' || item.state === 'doing') && /^owner\b/i.test(item.needs ?? '');
export const isOpen = (item) => item.state === 'open';

// With a day first, the earliest of them on top. After those the newest.
const urgent = (a, b) => Boolean(b.by) - Boolean(a.by) || (a.by ? (a.due ?? '9999').localeCompare(b.due ?? '9999') : (b.added ?? '').localeCompare(a.added ?? ''));

/** Everything that waits for you, from all lists: { ...item, topic }. */
export const forYou = (lists) => SOURCES.flatMap((topic) => (lists?.of?.[topic]?.items ?? []).filter(isYours).map((item) => ({ ...item, topic }))).sort(urgent);
/** The lists that could not be read. */
export const lostOf = (lists) => SOURCES.filter((topic) => lists?.of?.[topic]?.lost);

/** One list in the order in which you read it. Every line of the file is in exactly one of these. */
export function parts(list) {
  const items = list?.items ?? [];
  const fits = items.filter((i) => i.what);
  const of = (test) => fits.filter(test);
  return {
    you: of(isYours).sort(urgent),
    open: of((i) => i.state === 'open' && !isYours(i)).sort(urgent),
    doing: of((i) => i.state === 'doing' && !isYours(i)),
    odd: items.filter((i) => !i.what),
    later: of((i) => i.state === 'later'),
    done: of((i) => i.state === 'done'),
  };
}

/** The project a list means: "Harbor Club" is HarborClub, and "north" is north_site as long as no other one begins like that. */
export function projectCalled(name, projects) {
  const wanted = plain(name);
  if (!wanted || wanted === 'general') return null;
  const same = projects.find((p) => plain(p.title) === wanted);
  if (same || wanted.length < 3) return same ?? null;
  const near = projects.filter((p) => plain(p.title).startsWith(wanted));
  return near.length === 1 ? near[0] : null;
}

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const isoDay = (at = new Date()) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
const spoken = (iso, now) => `${Number(iso.slice(8))} ${SHORT[Number(iso.slice(5, 7)) - 1]}${iso.slice(0, 4) === now.slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`}`;
/** When it is due, in words: { short, long, now }. "today" in a list means the day it was written there. */
export function dueOf(item, now = isoDay()) {
  if (!item.by) return null;
  if (!item.due) return { short: item.by, long: `by ${item.by}`, now: false };
  const next = isoDay(new Date(Number(now.slice(0, 4)), Number(now.slice(5, 7)) - 1, Number(now.slice(8)) + 1));
  const when = item.due === now ? 'today' : item.due === next ? 'tomorrow' : spoken(item.due, now);
  const late = item.due < now;
  const more = item.by.includes(',') ? item.by.slice(item.by.indexOf(',') + 1).trim() : '';
  const words = late ? `was due ${when}` : item.due > next ? `by ${when}` : when;
  return { short: late ? words : when, long: more && !/^\d{4}$/.test(more) ? `${words}, ${more}` : words, now: item.due <= now };
}

/**
 * A text cut into words and the chats it points to: 'words' or { chat, environment, name }. In front of a link may
 * stand the name of the chat in quotation marks, or the link may be written as [name](link).
 */
export function piecesOf(text) {
  const out = [];
  const LINK = /(?:\[([^\]]{0,300})\]\(\s*)?(?:(?:\bchat\s+)?["“]([^"”]{1,300})["”]\s*[:,(]?\s*)?t3-thread:\/\/v\d+\/([^/\s)|]+)\/([^\s)|]+)\)?/gi;
  let at = 0;
  for (const m of text.matchAll(LINK)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    const read = (x) => { try { return decodeURIComponent(x); } catch { return x; } };
    out.push({ environment: read(m[3]), chat: read(m[4].replace(/[.,;]+$/, '')), name: (m[1] || m[2] || '').trim() });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
