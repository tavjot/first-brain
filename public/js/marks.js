// What stands on and around the chats of the map: what you can do with one while you rest on it, and the ones you pinned.
import { html } from '../vendor/preact-htm.js';
import { COLORS, colorOf, Icon, markDone, markSeen, modelWords, openMenu, pin, skinOf, snooze } from './bits.js';
import { project, select, ui } from './data.js';
import { appLink } from './machines.js';

/** Seen, Pin, Snooze and Settle, as in T3, right at the chat. k: how large the map is shown, off: to stay in the window. */
export function Actions({ chat, k, below, off }) {
  const on = chat.star !== null;
  const busy = chat.state === 'running' ? 'It is still working' : chat.waits ? 'It waits for your answer first' : '';
  const does = (icon, name, act, more = {}) => html`<button type="button" ...${more} onClick=${act}><${Icon} name=${icon} size="15" fill=${icon === 'pushpin' && on} /><span>${name}</span></button>`;
  return html`<div class="acts-on ${below ? 'below' : ''}" role="group" aria-label=${`Actions for ${chat.title}`} style=${{ scale: String(1 / k), translate: `calc(-50% + ${(off / k).toFixed(1)}px) 0` }}>
    ${chat.model ? html`<small title="To change the model, open the chat in T3">${modelWords(chat)}</small><i></i>` : null}
    ${chat.unseen && chat.state !== 'running' && !chat.waits ? does('check', 'Seen', () => markSeen(chat), { title: 'Mark as seen' }) : null}
    ${chat.machine ? (chat.away ? null : html`<a href=${appLink(chat.id)}><${Icon} name="laptop" size="15" /><span>Open in the T3 app</span></a>`) : html`${does('pushpin', on ? 'Unpin' : 'Pin', () => pin(chat))}
    ${chat.snoozed ? does('clock', 'Wake', () => snooze(chat, null)) : does('clock', 'Snooze', (e) => openMenu(e, 'snooze', chat.id), { 'aria-expanded': ui.menu?.kind === 'snooze' })}
    ${does('tick', 'Settle', () => markDone(chat), { disabled: Boolean(busy), title: busy || null })}`}
    <i></i><button type="button" class="more-acts" aria-label="More" title="More" onClick=${(e) => openMenu(e, 'chat', chat.id)}><${Icon} name="more" size="16" /></button>
  </div>`;
}

/** The chats you pinned, always in reach, however the map is moved. In the same order as in T3. */
export function Shelf({ list, title }) {
  return html`<nav class="shelf" aria-label="Pinned chats"><div>${list.map((c) => {
    const p = project(c.project);
    return html`<button type="button" class="shelved ${c.state} ${skinOf(p)} ${c.away ? 'away' : ''}" key=${c.id} style=${{ '--c': COLORS[colorOf(p)] }} title=${`${c.title}, ${p?.title}`} onClick=${() => select(c.id)} onContextMenu=${(e) => openMenu(e, 'chat', c.id)}>${c.state === 'needs' ? html`<i class="sg needs"></i>` : c.state === 'running' ? html`<i class="sg running spin"></i>` : html`<${Icon} name="pushpin" size="13" fill=${true} />`}<span class="cut">${title(c)}</span></button>`;
  })}</div></nav>`;
}
