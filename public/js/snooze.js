// Putting a chat to sleep: the same choices as in T3, worked out here, where your own time zone is known.

const FOREVER = '9999-12-31T23:59:59.000Z';
const HOUR = 3600e3;
const time = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const apart = (d, now) => Math.round((day(d) - day(now)) / (24 * HOUR));

/** [{ name, until: ISO, when: in words }] */
export function snoozeTimes(now = new Date()) {
  const at = (days, hour) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
  const evening = at(0, 18);
  const monday = at((8 - now.getDay()) % 7 || 7, 9);
  const list = [['In 1 hour', new Date(+now + HOUR)], ['In 3 hours', new Date(+now + 3 * HOUR)]];
  if (evening - now > 0) list.push(['This evening', evening]);
  list.push(['Tomorrow', at(1, 9)]);
  if (apart(monday, now) > 1) list.push(['Next week', monday]);
  return [...list.map(([name, d]) => ({ name, until: d.toISOString(), when: apart(d, now) > 1 ? `${d.toLocaleDateString([], { weekday: 'short' })} ${time(d)}` : time(d) })), { name: 'Until I wake it', until: FOREVER, when: '' }];
}

/** "until 18:00", "until tomorrow, 9:00", "until you wake it" */
export function untilWhen(iso, now = new Date()) {
  const d = new Date(iso);
  if (!(d.getFullYear() < 9000)) return 'until you wake it';
  const days = apart(d, now);
  if (days <= 0) return `until ${time(d)}`;
  if (days === 1) return `until tomorrow, ${time(d)}`;
  return `until ${days < 7 ? d.toLocaleDateString([], { weekday: 'long' }) : d.toLocaleDateString([], { day: 'numeric', month: 'long' })}, ${time(d)}`;
}
