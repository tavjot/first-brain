// Who leads in the studio. One chat is the conductor, in the middle of the map. Around it are five topics, all equal:
// each has a list, and a chat if you want one. The projects with their chats are around those.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { ago, Icon, saysOf, Status, Tile } from './bits.js';
import { attempt, chats, data, isActive, isLight, project, select, set, toast, ui } from './data.js';
import { Layer } from './overlays.js';
import { Mark, sumOf } from './topics.js';

export const SEATS = [
  { id: 'tech', name: 'Tech', care: 'Tools, links, hosting and security.' },
  { id: 'design', name: 'Design', care: 'How things look, read and feel.' },
  { id: 'money', name: 'Money', care: 'Prices, costs, bills and what is worth it.' },
  { id: 'marketing', name: 'Marketing', care: 'Posts, campaigns, ads, Google and social media.' },
  { id: 'ideas', name: 'Ideas', care: 'Ideas, open questions and new directions.' },
];
const nameOf = (seat) => (seat === 'conductor' ? 'Conductor' : SEATS.find((s) => s.id === seat)?.name);

// Whoever leads has no hue: colour belongs to the projects.
export const studioColor = () => (isLight() ? '#4b4c55' : '#dcdde2');

/** Who sits where. Until you choose a conductor, it is the chat that is called one. */
export function seated() {
  const { seats } = data.studio;
  const at = (seat) => (seats[seat] && data.chats.get(seats[seat])) || null;
  const named = () => {
    const taken = new Set(Object.values(seats));
    const list = [...data.chats.values()].filter((c) => /\b(conductor|orchestrat(or|ion))\b/i.test(c.title) && c.state !== 'done' && !c.machine && !taken.has(c.id));
    return list.sort((a, b) => (a.star === null) - (b.star === null) || (a.at < b.at ? 1 : -1))[0] ?? null;
  };
  const lead = at('conductor') ?? named();
  const rows = SEATS.map((s) => ({ ...s, chat: at(s.id)?.id === lead?.id ? null : at(s.id) }));
  return { lead, seats: rows, of: new Map([...(lead ? [[lead.id, 'conductor']] : []), ...rows.filter((s) => s.chat).map((s) => [s.chat.id, s.id])]) };
}

/** Is this chat on work that came from the conductor, straight or through the chats in between? */
export function onWorkOf(lead, chat, before = '9', seen = new Set()) {
  if (!lead || !chat || seen.has(chat.id)) return false;
  seen.add(chat.id);
  // Whoever handed it on had it before.
  return (chat.work ?? []).some(({ by, at }) => at <= before && (by === lead.id || onWorkOf(lead, data.chats.get(by), at, seen)));
}

/** The conductor in the middle. How it looks is drawn by the stage. scene: what it does right now, if it does something. */
export function Lead({ chat, scene }) {
  const crew = chat ? chats().filter((c) => c.by === chat.id && isActive(c)).length : 0;
  const asks = scene ? scene.what === 'ask' : chat?.state === 'needs';
  const does = scene && { think: 'thinking', send: `hands out ${scene.who?.length}`, back: 'gets a result', ask: 'When I need you, it looks like this.' }[scene.what];
  const line = does ?? (!chat ? 'Choose a chat' : asks ? saysOf(chat) || chat.line : chat.state === 'running' ? `working, ${ago(chat.since ?? chat.at)}` : crew ? `leads ${crew} ${crew === 1 ? 'chat' : 'chats'}` : chat.state === 'ready' ? `ready, ${ago(chat.at)}` : `quiet, ${ago(chat.at)}`);
  return html`<button type="button" class="tap" aria-label=${chat ? `Conductor: ${chat.title}` : 'Choose the conductor'} title=${chat?.title ?? ''} onClick=${() => (chat ? select(chat.id) : set({ layer: 'seat', seat: 'conductor' }))}></button>
    <div class="cast"><div class="disc"></div><div class="top" aria-hidden="true"></div><div class="who ${asks ? 'asking' : ''}"><h3><i title=${asks ? 'Needs you' : ''}></i>Conductor</h3><p>${line}</p></div></div>`;
}

/** A topic without a chat: its list opens with a click, and "+" gives it a chat. */
export const EmptySeat = ({ seat }) => html`<button type="button" class="tap" aria-label=${`${seat.name}: ${sumOf(seat.id)}`} title=${seat.care} onClick=${() => set({ sheet: { topic: seat.id } })}></button><span>${seat.name}</span><${Mark} topic=${seat.id} /><button type="button" class="plus" aria-label=${`Start a chat for ${seat.name}`} title="Start a chat" onClick=${() => set({ layer: 'seat', seat: seat.id })}><${Icon} name="plus" size="13" /></button>`;

// ---- giving somebody a seat ----

// The first message of a topic chat is a file on the server: see topicText. The conductor works by the same rules.
const conductorText = () => `You are the Conductor of all my projects. I drop work and thoughts of any kind here, and you sort them.

${data.lists?.none ? '' : `First read ${data.lists?.folder ?? '~/conductor'}/RULES.md and follow it. If it names another chat as the Conductor, tell me, so that we change it there.

`}- You are the only one that starts work in projects. The topic chats think with me${data.lists?.none ? '' : ' and keep their lists'}.
- Work for a project goes to a chat in that project. Use one that fits, or start one there.
- Tell every chat exactly what a good result looks like, and check what comes back before you report to me.
- You do not build things yourself. Keep your answers short.
- Ask me before anything that costs money, is public, or cannot be undone.

Do not start anything yet. Answer in two sentences how you will work, then wait for me.`;

// Without that folder there are no rules to read, only what the topic is about.
const plainText = (seat) => { const { name, care } = SEATS.find((s) => s.id === seat); return `You are the ${name} chat. ${care} Think with me about that in all my projects.\n\nOnly the Conductor starts work in projects. If something is ready to be built, say so.\n\nAnswer in two sentences how you will work, then wait for me.`; };
const LOST = { missing: 'is missing', empty: 'is empty', closed: 'can not be read' };
/** The text as it is right now: { text } or { problem }. There is no older one that could take its place. */
async function topicText(seat) {
  try {
    const response = await fetch(`/api/prompt/${seat}`, { cache: 'no-store' });
    const found = await response.json();
    if (!response.ok) throw new Error();
    if (found.lost === 'none') return { text: plainText(seat) };
    return found.text ? { text: found.text } : { problem: `The first message ${LOST[found.lost]}: ${found.file}`, text: '' };
  } catch {
    return { problem: 'The first message could not be read. Close this and try again.', text: '' };
  }
}

const close = () => set({ layer: null, seat: null });

export function takeSeat(seat, chat) {
  const before = data.studio.seats[seat] ?? null;
  attempt('studio.seat', { seat, chat }).then((done) => {
    if (!done) return;
    if (chat) return welcome(seat);
    toast(`${nameOf(seat)} has no chat now. The chat itself stays as it is, and so does the list.`, { label: 'Undo', action: () => attempt('studio.seat', { seat, chat: before }) });
  });
}
const welcome = (seat) => toast(seat === 'conductor' ? 'This chat is the conductor now.' : `${nameOf(seat)} has its chat.`);

export function SeatDialog() {
  const { seat } = ui;
  const { lead, of, seats } = seated();
  const now = seat === 'conductor' ? lead : seats.find((s) => s.id === seat)?.chat;
  const [way, setWay] = useState(seat === 'conductor' ? 'have' : 'new');
  const [text, setText] = useState(seat === 'conductor' ? conductorText : null); // null: it is being read
  const [problem, setProblem] = useState('');
  const [find, setFind] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef();
  useEffect(() => {
    let on = true;
    if (text === null) topicText(seat).then((found) => {
      if (!on) return;
      setText(found.text);
      setProblem(found.problem ?? '');
    });
    return () => (on = false);
  }, []);
  // The text is there to be read, so it starts at its beginning.
  useEffect(() => {
    box.current?.focus();
    box.current?.setSelectionRange(0, 0);
    if (box.current) box.current.scrollTop = 0;
  }, [way, text === null]);
  if (!nameOf(seat)) return null;
  const home = project(lead?.project) ?? data.projects[0];
  const start = async () => {
    if (busy || !text?.trim()) return;
    setBusy(true);
    const made = await attempt('studio.start', { seat, project: home.id, text });
    setBusy(false);
    if (!made) return;
    close();
    welcome(seat);
  };
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const list = chats().filter((c) => c.state !== 'done' && !c.machine && of.get(c.id) !== seat && words.every((w) => `${c.title} ${project(c.project)?.title}`.toLowerCase().includes(w))).sort((a, b) => (a.star === null) - (b.star === null) || (a.at < b.at ? 1 : -1));
  return html`<${Layer} title=${seat === 'conductor' ? 'Who conducts?' : `A chat for ${nameOf(seat)}`}><div class="settings seat-of">
    <p class="mu">${seat === 'conductor' ? 'The one chat you can talk to about everything. It sorts, and it is the only one that starts work in projects.' : `${SEATS.find((s) => s.id === seat).care} It thinks with you${data.lists?.none ? '' : ' and keeps its list'}.`}${now ? ` Now it is “${now.title}”.` : ''}</p>
    <div class="seg" role="group" aria-label="How">${[['new', 'Start a new chat'], ['have', 'Use a chat you have']].map(([id, name]) => html`<button type="button" key=${id} aria-pressed=${way === id} onClick=${() => setWay(id)}>${name}</button>`)}</div>
    ${way === 'new'
      ? html`${problem ? html`<p class="problem" role="alert">${problem}</p>` : null}<label class="label" for="brief">${problem ? 'Nothing was filled in. You can write it yourself.' : 'Its first message. Change what you like.'}</label>
        <textarea id="brief" ref=${box} value=${text ?? ''} disabled=${text === null} placeholder=${text === null ? 'Reading it' : ''} onInput=${(e) => setText(e.target.value)}></textarea>
        <footer><span class="mu grow">Starts one real chat in ${home?.title}, with ${home?.model || 'the model you used last'}.</span><button type="button" class="btn white" disabled=${busy || !text?.trim()} onClick=${start}>${busy ? 'Starting' : 'Start it'}</button></footer>`
      : html`<label class="sr" for="seat-find">Find a chat</label><input id="seat-find" class="find" ref=${box} value=${find} placeholder="Find a chat" autocomplete="off" spellcheck="false" onInput=${(e) => setFind(e.target.value)} />
        <div class="list">${list.slice(0, 40).map((c) => html`<button type="button" class="hit" key=${c.id} onClick=${() => { close(); takeSeat(seat, c.id); }}><${Tile} project=${project(c.project)} /><span class="grow"><span class="cut" style="display:block;font-weight:500">${c.title}</span><span class="cut fa" style="display:block;font-size:12px">${project(c.project)?.title}${of.has(c.id) ? `, now ${nameOf(of.get(c.id))}` : ''}</span></span><${Status} chat=${c} note=${false} /></button>`)}${list.length ? null : html`<p class="more">Nothing found.</p>`}</div>`}
  </div><//>`;
}

/** What the menu of a chat says about its seat. */
export function seatItems(chat, item) {
  const { of } = seated();
  const seat = of.get(chat.id);
  if (seat && seat !== 'conductor') return item('undo', `No longer ${nameOf(seat)}`, () => takeSeat(seat, null));
  if (seat) return item('both', 'Let another chat conduct', () => set({ layer: 'seat', seat: 'conductor' }));
  return html`${item('baton', 'Make it the conductor', () => takeSeat('conductor', chat.id))}`;
}
