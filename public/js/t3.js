// T3 itself, exactly as it is, inside the board. It comes through the board's own address (lib/door.mjs).
// Once open it stays loaded behind the other views, so coming back takes no time. T3 marks a chat as seen
// only while its own screen has the focus, so it does nothing there on its own.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { Icon } from './bits.js';
import { data, ui } from './data.js';
import { appLink, farOf } from './machines.js';

const START = '/?t3';
// A chat of another machine has a page of its own in T3. It can be read there, not answered.
const pathOf = (id) => {
  if (!id) return null;
  const [machine, chat] = farOf(id);
  return `/${[...(machine ? ['linked', data.status.environment, machine] : [data.status.environment]), chat].map(encodeURIComponent).join('/')}`;
};
const isIn = () => fetch('/api/auth/session').then((r) => (r.ok ? r.json() : { off: true })).then((s) => (s.off ? 'off' : s.authenticated ? 'in' : 'out'), () => 'off');

let screen = null; // the frame, while there is one
/** The chat that is open in T3. */
export const chatInT3 = () => {
  const [, environment, chat, machine, far] = (screen?.contentWindow.location.pathname ?? '').split('/').map(decodeURIComponent);
  if (environment === 'linked' && far) return `${machine}~${far}`;
  return chat && environment === data.status.environment ? chat : null;
};

export function T3Screen() {
  const on = ui.view === 't3';
  const [state, setState] = useState(''); // off, out, letting, in
  const [src, setSrc] = useState(null);
  const frame = useRef();
  useEffect(() => {
    if (!on || state === 'in' || state === 'letting') return;
    let stop = false;
    const look = async () => {
      const now = await isIn();
      if (stop) return;
      if (now === 'in') setSrc(pathOf(ui.t3At?.chat) ?? START);
      setState(now);
      if (now === 'off') setTimeout(() => stop || look(), 3000);
    };
    look();
    return () => (stop = true);
  }, [on, state]);
  // T3 follows its address. Changing it from here is the same as a click on that chat in T3.
  useEffect(() => {
    const path = pathOf(ui.t3At?.chat);
    if (state !== 'in' || !path) return;
    const timer = setInterval(() => {
      const w = frame.current?.contentWindow;
      const at = w?.location.pathname;
      if (!at || at === 'blank' || at === '/pair' || w.document.getElementById('boot-shell')) return;
      clearInterval(timer);
      if (decodeURIComponent(at) !== decodeURIComponent(path)) w.history.pushState(null, '', path);
    }, 80);
    return () => clearInterval(timer);
  }, [state, ui.t3At]);
  // The board's own address says which chat is open, so a reload brings it back.
  useEffect(() => {
    if (!on || state !== 'in') return;
    frame.current?.contentWindow.focus();
    const timer = setInterval(() => {
      const chat = chatInT3();
      const hash = chat ? `#/t3/${encodeURIComponent(chat)}` : '#/t3';
      if (location.hash.startsWith('#/t3') && location.hash !== hash && frame.current.contentWindow.location.pathname !== '/pair') history.replaceState(null, '', hash);
    }, 700);
    return () => {
      clearInterval(timer);
      window.focus();
    };
  }, [on, state]);
  const enter = async () => {
    setState('letting');
    const { token } = await fetch('/api/invite', { method: 'POST', headers: { 'content-type': 'application/json', 'x-board': '1' }, body: '{}' }).then((r) => r.json()).catch(() => ({}));
    if (!token) return setState('off');
    setSrc(`/pair#token=${token}`);
    setState('in');
  };
  return html`<section class="t3-screen ${on ? '' : 'away'}" aria-label="T3" aria-hidden=${!on} inert=${!on}>
    ${state === 'in' ? html`<iframe ref=${(el) => (frame.current = screen = el)} src=${src} title="T3 Code"></iframe>`
      : state === 'out' || state === 'letting' ? html`<div class="empty"><b>T3 asks every new browser to sign in once</b><span>After that this browser can do everything here that your T3 app can: chats, files, terminals and settings. You can take it back in T3 under Settings, Connections.</span><button type="button" class="btn white big" disabled=${state === 'letting'} onClick=${enter}>${state === 'letting' ? 'Signing in' : 'Sign in on this browser'}</button></div>`
      : state === 'off' ? html`<div class="empty"><b>T3 is not answering</b><span>Trying again.</span></div>` : null}
  </section>`;
}

/** The same chat in the T3 app on your computer. */
export const AppLink = () => html`<button type="button" class="ghost text" title="Open this chat in the T3 app on your computer" onClick=${() => {
  const chat = chatInT3();
  location.href = chat ? appLink(chat) : 't3code://';
}}><span>Open in the T3 app</span><${Icon} name="out" size="13" /></button>`;
