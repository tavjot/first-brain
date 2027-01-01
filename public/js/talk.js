// The chat itself: what you wrote, what the agent answered, and a box to reply.
import { html, useEffect, useLayoutEffect, useRef, useState } from '../vendor/preact-htm.js';
import { isYesNo } from './asks.js';
import { Icon, markSeen, noteOf, short, t3Link } from './bits.js';
import { attempt, data, goOn, loadTalk, move, openResult, reacted, select, set, talks, toast, ui } from './data.js';
import { ReadOnly } from './machines.js';
import { render } from './md.js';
import { fit } from './notes.js';

// Links in a chat: to its results, to other chats, or to the web.
export function followLink(event) {
  const link = event.target.closest?.('a[href]');
  if (!link) return;
  const href = link.getAttribute('href');
  const result = /^#r\/([\w-]+)$/.exec(href)?.[1];
  if (result) {
    event.preventDefault();
    const chat = [...data.chats.values()].find((c) => c.results.some((r) => r.id === result));
    if (chat) openResult(chat.id, result);
  } else if (href.startsWith('t3-thread:')) {
    event.preventDefault();
    const [machine, id] = href.split('/').slice(-2).map(decodeURIComponent);
    const found = [id, `${machine}~${id}`].find((x) => data.chats.has(x));
    if (found) select(found, { tab: 'chat' });
  } else if (href.startsWith('#')) event.preventDefault();
}

// How T3 says it: 8.3s, 19s, 4m 12s, 2h 5m.
export function lasted(ms) {
  if (ms < 9950) return `${Math.max(0.1, ms / 1000).toFixed(1)}s`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  return s < 3600 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

// What an agent writes while it works folds away above its answer.
function turns(messages) {
  const out = [];
  let steps = [];
  for (const m of messages) {
    if (m.role === 'agent' && !m.answer) {
      steps.push(m);
      continue;
    }
    if (m.role === 'agent' ? steps.length || m.took : steps.length) out.push({ id: `work-${m.id}`, steps, took: m.took });
    steps = [];
    out.push(m);
  }
  out.rest = steps;
  return out;
}

const Text = ({ text }) => html`<div class="md" dangerouslySetInnerHTML=${{ __html: render(text) }}></div>`;

function Work({ steps, took, since }) {
  const [open, setOpen] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!since) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [since]);
  const words = since ? `Working for ${lasted(Math.max(1000, Math.floor((Date.now() - Date.parse(since)) / 1000) * 1000)).replace('.0s', 's')}` : took ? `Worked for ${lasted(took)}` : 'Worked';
  const shown = open ? steps : since ? steps.slice(-1) : [];
  const folds = steps.length > (since ? 1 : 0);
  return html`<div class="work ${since ? 'live' : ''}">
    ${folds ? html`<button type="button" class="worked" aria-expanded=${open} onClick=${() => setOpen(!open)}><span>${words}</span><${Icon} name=${open ? 'down' : 'chevron'} size="14" /></button>` : html`<p class="worked"><span>${words}</span></p>`}
    ${shown.map((m) => html`<div class="step" key=${m.id}><${Text} text=${m.text} /></div>`)}
  </div>`;
}

// What came from you stands on the right, as in T3. What another chat wrote is folded to one line.
function Mine({ chat, m }) {
  const [all, setAll] = useState(false);
  const long = m.text.length > 900;
  if (m.from !== 'you') {
    const by = data.chats.get(m.by)?.title ?? (m.from === 'chat' ? 'Agent' : 'T3');
    return html`<div class="msg you other ${all ? 'open' : ''}"><button type="button" aria-expanded=${all} onClick=${() => setAll(!all)}><${Icon} name="chat" size="15" /><span class="mu cut by">${by}</span>${all ? html`<span class="grow"></span>` : html`<span class="cut grow">${m.text}</span>`}<${Icon} name=${all ? 'up' : 'down'} size="14" /></button>${all ? html`<div>${m.text}</div>` : null}</div>`;
  }
  const pictures = m.pictures?.length ? html`<div class="mine">${m.pictures.map((name, i) => html`<img src=${`/api/mine/${encodeURIComponent(chat.id)}/${encodeURIComponent(m.id)}/${i}`} alt=${name} loading="lazy" />`)}</div>` : null;
  return html`<div class="msg you">${pictures}<div class=${long && !all ? 'clamp' : ''}>${m.text}</div>${long && !all ? html`<button type="button" class="steps" onClick=${() => setAll(true)}>Show all</button>` : null}</div>`;
}

// The place in the answer where it asks you, so you find it without reading everything.
function pointOut(list, chat) {
  list.querySelectorAll('.asked').forEach((e) => e.classList.remove('asked'));
  if (chat.state !== 'needs') return;
  const flat = (text) => text.replace(/[\s“”"'`*_]+/g, '').toLowerCase();
  const wanted = flat(noteOf(chat)).replace(/…$/, '').slice(0, 60);
  const answer = [...list.querySelectorAll('.msg.answer')].at(-1);
  if (wanted.length < 8 || !answer) return;
  [...answer.querySelectorAll('p, li, h1, h2, h3, h4, blockquote')].findLast((e) => flat(e.textContent).includes(wanted))?.classList.add('asked');
}

/** The whole conversation. It opens at its end and stays there while the chat goes on, unless you scroll up. */
export function Talk({ chat }) {
  const talk = talks.get(chat.id);
  const list = useRef();
  const end = useRef(true);
  useEffect(() => {
    loadTalk(chat.id);
  });
  const messages = talk?.messages;
  const said = (ui.said?.[chat.id] ?? []).filter((s) => !messages?.some((m) => m.role === 'user' && m.text.trim() === s.text.trim() && m.at >= s.at.slice(0, 16)));
  const ready = Boolean(messages);
  useLayoutEffect(() => {
    const box = list.current?.closest('.scroll');
    if (!box || !ready) return;
    const down = () => end.current && (box.scrollTop = box.scrollHeight);
    end.current = true;
    down();
    const moved = () => (end.current = box.scrollHeight - box.scrollTop - box.clientHeight < 60);
    const watcher = new ResizeObserver(down);
    watcher.observe(box);
    watcher.observe(list.current);
    box.addEventListener('scroll', moved, { passive: true });
    return () => {
      watcher.disconnect();
      box.removeEventListener('scroll', moved);
    };
  }, [chat.id, ready]);
  // What you send brings you back to the end.
  useLayoutEffect(() => {
    const box = said.length && list.current?.closest('.scroll');
    if (box) box.scrollTop = box.scrollHeight;
  }, [said.length]);
  useLayoutEffect(() => {
    if (ready) pointOut(list.current, chat);
  }, [ready, talk?.rev, chat.state, chat.note]);
  if (!messages) {
    // The question is known before the chat has been read.
    const says = chat.state === 'needs' ? noteOf(chat) : chat.ask || chat.line;
    return html`<div class="talk">${says && (!talk?.error || chat.away) ? html`<div class="msg answer"><div class="md"><p>${says}</p></div></div>` : html`<p class="mu">${talk?.error ?? 'Reading the chat'}</p>`}</div>`;
  }
  const all = turns(messages);
  const live = chat.state === 'running';
  return html`<div class="talk" ref=${list} onClick=${followLink}>
    ${talk.error ? html`<p class="mu">${talk.error}</p>` : null}
    ${talk.more ? html`<p class="hint">Older messages are in <a href=${t3Link(chat)}>T3</a>.</p>` : null}
    ${!messages.length && !said.length ? html`<p class="mu">No messages yet.</p>` : null}
    ${all.map((m) => (m.steps ? html`<${Work} key=${m.id} steps=${m.steps} took=${m.took} />` : m.role === 'user' ? html`<${Mine} key=${m.id} chat=${chat} m=${m} />` : html`<div class="msg answer" key=${m.id}><${Text} text=${m.text} /></div>`))}
    ${live || all.rest.length ? html`<${Work} key="live" steps=${all.rest} since=${live ? (chat.since ?? messages.at(-1)?.at) : null} />` : null}
    ${said.map((s) => html`<div class="msg you" key=${s.at}>${s.text}</div>`)}
  </div>`;
}

const saying = (chat, text) => {
  const line = { text, at: new Date().toISOString() };
  ui.said = { ...ui.said, [chat]: [...(ui.said?.[chat] ?? []), line] };
  return () => (ui.said = { ...ui.said, [chat]: ui.said[chat].filter((s) => s !== line) });
};

// A quick answer waits a moment before it goes out, so a wrong click can be taken back.
const HOLD_MS = 5000;
const held = new Map();
function answerWith(chat, words) {
  const forget = saying(chat.id, words);
  const release = async () => {
    held.delete(chat.id);
    clearTimeout(timer);
    if (await attempt('chat.send', { chat: chat.id, text: words })) return;
    // It did not arrive: the words go back into the box, and the question is open again.
    forget();
    if (ui.round) delete ui.round.did[chat.id];
    set({ drafts: { ...ui.drafts, [`reply/${chat.id}`]: words } });
  };
  const timer = setTimeout(release, HOLD_MS);
  held.set(chat.id, release);
  const undo = () => {
    if (!held.delete(chat.id)) return toast('It is already sent.');
    clearTimeout(timer);
    forget();
    if (ui.round) delete ui.round.did[chat.id];
    select(chat.id);
  };
  reacted(chat.id);
  toast(`“${words}” to ${short(chat.title, 30)}`, { label: 'Undo', action: undo, stay: HOLD_MS - 200 });
}
window.addEventListener('pagehide', () => [...held.values()].forEach((release) => release()));

const YES = ['Yes, go ahead', 'Yes, go ahead.'];
const NO = ['No, leave it', 'No, leave it.'];
const DECIDE = ['You decide', 'You decide, then go on.'];
const GO_ON = ['Go on', 'Go on, please.'];

// What fits as a quick answer. The words themselves are never made up from the question.
function answersTo(chat) {
  if (!chat.note.includes('?')) return chat.failed ? [GO_ON] : [YES, NO, DECIDE];
  return isYesNo(chat.note) ? [YES, NO, DECIDE] : [DECIDE];
}
export function Quick({ chat }) {
  if (chat.state !== 'needs' || chat.waits || chat.machine || held.has(chat.id) || ui.drafts[`reply/${chat.id}`]?.trim()) return null;
  return html`<div class="quick">${answersTo(chat).map(([name, words]) => html`<button type="button" key=${words} title="Sends this answer. You can undo it for a few seconds." onClick=${() => answerWith(chat, words)}>${name}</button>`)}</div>`;
}

// The box to write in, as in T3: always at the bottom. In the list of waiting questions, sending takes you on
// and an empty Enter skips.
export function Reply({ chat, next = '' }) {
  const key = `reply/${chat.id}`;
  const text = ui.drafts[key] ?? '';
  const busy = useRef(false);
  const box = useRef();
  useEffect(() => fit(box.current), [text, chat.id]);
  useEffect(() => {
    if (ui.focusReply !== chat.id) return;
    ui.focusReply = null;
    box.current?.focus({ preventScroll: true });
  });
  const write = (words) => {
    ui.drafts = { ...ui.drafts, [key]: words };
    set({});
  };
  const send = async () => {
    const words = (ui.drafts[key] ?? '').trim();
    if (!words || busy.current) return;
    busy.current = true;
    const sent = await attempt('chat.send', { chat: chat.id, text: words });
    busy.current = false;
    if (!sent) return;
    saying(chat.id, words);
    write('');
    reacted(chat.id);
  };
  const skip = next ? html`<button type="button" class="small" title="Enter in the empty box does the same" onClick=${() => goOn('skipped')}>Skip</button>` : null;
  if (chat.machine) return html`<${ReadOnly} chat=${chat} skip=${skip} seen=${chat.unseen && !chat.waits && chat.state !== 'running' ? html`<button type="button" class="small" onClick=${() => markSeen(chat)}>Mark as seen</button>` : null} />`;
  if (chat.waits) return html`<div class="composer waits"><div><b>It waits for your answer</b><span class="mu">This kind of question is answered in T3.</span></div><span class="grow"></span>${skip}<a class="btn white" href=${t3Link(chat)}>Answer in T3</a></div>`;
  return html`<div class="composer" onClick=${(e) => e.target.closest('button, a, textarea') || box.current.focus()}>
    <label class="sr" for="reply-box">Reply to this chat</label>
    <textarea id="reply-box" ref=${box} rows="1" value=${text} placeholder=${chat.state === 'needs' ? 'Write your answer' : chat.state === 'running' ? 'Write its next message' : 'Ask for anything'} onInput=${(e) => write(e.target.value)} onKeyDown=${(e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        if (next && !text.trim()) goOn('skipped');
        else send();
      }
      if (next && !text && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        move(e.key === 'ArrowDown' ? 1 : -1);
      }
    }}></textarea>
    <div class="under">
      ${chat.state === 'needs' ? html`<button type="button" class="small" onClick=${() => markSeen(chat)}>Mark as seen</button>` : null}${skip}
      <span class="grow"></span>
      ${chat.model ? html`<a class="model" href=${t3Link(chat)} title="Change the model in T3"><span>${chat.model.name}</span>${chat.model.effort ? ` ${chat.model.effort}` : ''}</a>` : null}
      <button type="button" class="sendit" aria-label=${next || 'Send'} title=${next || 'Send (Enter)'} disabled=${!text.trim()} onClick=${send}><${Icon} name="send" size="17" /></button>
    </div>
  </div>`;
}
