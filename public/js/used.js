// Reading the limits of a plan.

const over = (w) => Boolean(w.resetAt && Date.parse(w.resetAt) <= Date.now());
/** What is used of it now. A limit that has started again is empty, also when T3 has not looked since. */
export const usedOf = (w) => (over(w) ? 0 : w.used);
export const full = (used) => used >= 90;
/** The limit of a plan you will run into first. */
export const tightest = (plan) => plan.windows.reduce((a, b) => (usedOf(b) > usedOf(a) ? b : a));

/** "17:30", "Wed 3:00", "4 Jan" */
export function resetWords(iso, now = new Date()) {
  const d = new Date(iso ?? NaN);
  if (!(d > now)) return '';
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return time;
  return d - now < 6.5 * 24 * 3600e3 ? `${d.toLocaleDateString([], { weekday: 'short' })} ${time}` : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}
