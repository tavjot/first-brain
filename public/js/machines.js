// The chats of the other machines T3 is linked to, such as your laptop. They are on the board like all others, with a
// small mark that says where they run. The board can read them. Going on with one happens in T3.
import { html } from '../vendor/preact-htm.js';
import { Icon } from './bits.js';
import { data } from './data.js';

/** The machine a chat is on and its name there. A chat of this server has no machine. */
export function farOf(id) {
  const at = id.indexOf('~');
  return at > 0 ? [id.slice(0, at), id.slice(at + 1)] : [null, id];
}
export const machineName = (id) => data.machines.list.find((m) => m.id === id)?.name ?? 'another machine';

const ICONS = { laptop: 'laptop', 'mac-mini': 'box', 'mac-studio': 'box', server: 'rack', cloud: 'rack' };
const machineIcon = (id) => ICONS[data.machines.list.find((m) => m.id === id)?.kind] ?? 'screen';

/** Opens a chat in the T3 app on the computer or phone you are at. */
export const appLink = (id) => {
  const [machine, chat] = farOf(id);
  return `t3code://threads/${encodeURIComponent(machine ?? data.status.environment)}/${encodeURIComponent(chat)}`;
};

// 14:20, yesterday 14:20, 30 Dec 14:20
export function clockOf(iso) {
  const at = new Date(iso);
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
  return days < 1 ? time : days < 2 ? `yesterday ${time}` : `${at.toLocaleDateString([], { day: 'numeric', month: 'short' })} ${time}`;
}

/** The small mark. Chats of this server have none, so it only shows where it says something. */
export const Where = ({ chat }) => (chat.machine ? html`<small class="where-of" title=${chat.away ? `${machineName(chat.machine)} does not answer. This is how the chat was ${clockOf(chat.away)}.` : `This chat runs on ${machineName(chat.machine)}`}><${Icon} name=${machineIcon(chat.machine)} size="12" /><span class="cut">${machineName(chat.machine)}</span>${chat.away ? html`<span class="seen">last seen ${clockOf(chat.away)}</span>` : null}</small>` : null);

/** In the place of the box to write in. skip: in the list of waiting questions. */
export function ReadOnly({ chat, skip, seen }) {
  const name = machineName(chat.machine);
  return html`<div class="composer waits far"><div><b>${chat.away ? `${name} does not answer right now` : `This chat runs on ${name}`}</b><span class="mu">${chat.away ? `It was last seen ${clockOf(chat.away)}. You see the chat as it was then.` : 'Read it here, answer it in the T3 app.'}</span></div><span class="grow"></span>${seen}${skip}${chat.away ? null : html`<a class="btn white" href=${appLink(chat.id)}>Open in the T3 app</a>`}</div>`;
}

/** Files an agent makes over there stay over there. */
export const staysThere = (chat) => `Files it makes stay on ${machineName(chat.machine)}. Links show up here.`;
