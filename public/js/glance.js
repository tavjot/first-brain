// What you want to know without looking for it: how many chats wait, are ready and work, and how much of your plans is used.
import { html, useEffect } from '../vendor/preact-htm.js';
import { ago, Icon } from './bits.js';
import { act, chats, data, onDevice, set, ui } from './data.js';
import { full, resetWords, tightest, usedOf } from './used.js';

/** The header folds away on the map, and this stands in its place. */
export const canRest = matchMedia('(hover: hover) and (min-width: 701px)');

// ---- how many chats ----

const COUNTS = [['needs', 'waiting', 'wait for you'], ['ready', 'ready', 'are ready and not seen yet'], ['running', 'working', 'are working']];

/** Always there on the map. A click shows only those, another click shows everybody again. */
export function Glance() {
  const all = chats().filter(onDevice);
  return html`<div class="glance" role="group" aria-label="How many chats, and which to show">${COUNTS.map(([id, word, long]) => {
    const n = all.filter((c) => c.state === id).length;
    const on = ui.filter === id;
    return n || on ? html`<button type="button" key=${id} class=${id} aria-pressed=${on} title=${on ? 'Show all again' : `${n} ${long}. Click to see only those.`} onClick=${() => set({ filter: on ? 'all' : id })}>${id === 'ready' ? html`<${Icon} name="tick" size="13" />` : html`<i class="sg ${id}"></i>`}<b>${n}</b><span>${word}</span></button>` : null;
  })}</div>`;
}

// ---- how much of your plans ----

const Bar = ({ used }) => html`<i class="used ${full(used) ? 'full' : ''}"><i style=${{ width: `${Math.max(used, used ? 4 : 0)}%` }}></i></i>`;
const sorted = () => [...data.limits].sort((a, b) => usedOf(tightest(b)) - usedOf(tightest(a)));

// T3 looks at the plans again when somebody wants to know. That is when this page is in front of you.
const OLD_MS = 10 * 60e3;
function look() {
  if (!document.hidden && data.link === 'on' && data.limits.some((p) => !(Date.now() - Date.parse(p.at) < OLD_MS))) act('limits.look').catch(() => {});
}
function useFresh() {
  const some = data.limits.length > 0;
  useEffect(() => {
    if (!some) return;
    look();
    const timer = setInterval(look, 60e3);
    document.addEventListener('visibilitychange', look);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [some]);
}

export function PlanList() {
  const plans = sorted();
  const oldest = plans.map((p) => p.at).filter(Boolean).sort()[0];
  const when = oldest && ago(oldest);
  return html`<div class="plan-list">
    ${plans.map((p) => html`<section key=${p.id}><h4>${p.name}</h4>${p.windows.map((w) => { const used = usedOf(w); const back = resetWords(w.resetAt); return html`<p key=${w.name}><span>${w.name}</span><${Bar} used=${used} /><b>${used}%</b><small>${back ? `resets ${back}` : ''}</small></p>`; })}</section>`)}
    <footer>Used so far${when ? `, as T3 saw it ${when === 'now' ? 'just now' : `${when} ago`}` : ''}.</footer>
  </div>`;
}

/** One quiet line for each plan. All its limits come up when you point at it. */
export function Plans({ flat }) {
  useFresh();
  if (!data.limits.length) return null;
  const words = sorted().slice(0, 3).map((p) => ({ p, used: usedOf(tightest(p)) }));
  return html`<div class="plans ${flat ? 'flat' : ''}">
    <button type="button" aria-label=${`Used of your plans: ${words.map(({ p, used }) => `${p.name} ${used}%`).join(', ')}`}>${words.map(({ p, used }) => html`<span key=${p.id} class=${full(used) ? 'full' : ''}><em>${p.name}</em><${Bar} used=${used} /><b>${used}%</b></span>`)}</button>
    <div class="plans-open"><${PlanList} /></div>
  </div>`;
}
