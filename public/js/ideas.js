// Thinking: ideas you write down, tie to chats, folders and projects, and send to all of them at once.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { COLORS, colorOf, count, Icon, short, Tile } from './bits.js';
import { attempt, changeIdea, data, dropIdea, go, ideaOf, ideaSaved, isActive, project, projects, select, set, shownProjects, toast, ui } from './data.js';
import { fit } from './notes.js';
import { Layer } from './overlays.js';

// ---- ties ----

const idOf = (link) => link.slice(link.indexOf(':') + 1);
const kindOf = (link) => link.slice(0, link.indexOf(':'));
const folderOf = (id) => data.folders.find((f) => f.id === id);
const FIND = { chat: (id) => data.chats.get(id), folder: folderOf, project };
const lives = (link) => Boolean(FIND[kindOf(link)]?.(idOf(link)));
export const linksOf = (idea) => (idea?.links ?? []).filter(lives);
export const ideasOn = (link) => data.stickies.filter((s) => s.links.includes(link));

export function tie(id, links, on) {
  const idea = ideaOf(id);
  if (!idea || !links.length) return;
  const now = linksOf(idea);
  const add = on ?? !links.every((l) => now.includes(l));
  if (add && now.length + links.length > 30) return toast('One idea can be tied to 30 things.');
  changeIdea(id, { links: add ? [...new Set([...now, ...links])] : now.filter((l) => !links.includes(l)) });
}

// Which chats an idea reaches: tied by themselves, by their folder or by their project.
export function reach(idea) {
  const links = new Set(linksOf(idea));
  return (chat) => links.has(`chat:${chat.id}`) || links.has(`folder:${chat.folder}`) || links.has(`project:${chat.project}`);
}

// Leaves the idea you were working on. One without words and ties was only a click.
export function putAway() {
  const idea = ideaOf(ui.idea);
  if (idea && !idea.text.trim() && !linksOf(idea).length) dropIdea(idea.id);
  set({ idea: null, writing: null });
}

// ---- sending one ----

const ASK = ['What do these have in common?', 'Where do they get in each other’s way?', 'What should I do first, and why?', 'What am I missing?'];

export function SendIdea() {
  const idea = ideaOf(ui.idea);
  const [text, setText] = useState(idea?.text ?? '');
  const [way, setWay] = useState(null);
  const [home, setHome] = useState(null);
  const [busy, setBusy] = useState(false);
  const box = useRef();
  useEffect(() => fit(box.current, 260), [text]);
  useEffect(() => box.current?.focus({ preventScroll: true }), []);
  if (!idea) return null;

  const to = linksOf(idea);
  const write = (words) => {
    setText(words);
    changeIdea(idea.id, { text: words });
  };
  const put = (links) => changeIdea(idea.id, { links });
  const all = shownProjects().map((p) => `project:${p.id}`);
  const everything = all.every((l) => to.includes(l));
  const homeOf = (l) => (kindOf(l) === 'project' ? idOf(l) : FIND[kindOf(l)](idOf(l)).project);
  const homes = [...new Set(to.map(homeOf))];
  const none = projects().find((p) => p.title === 'No project');
  const local = projects().filter((p) => !p.machine);
  const start = home ?? (homes.length === 1 && local.some((p) => p.id === homes[0]) ? homes[0] : (none ?? local.find((p) => p.id === homes[0]) ?? local[0])?.id);
  // A folder stands for the chats in it.
  const inside = (id) => {
    const mine = [...data.chats.values()].filter((c) => c.folder === id && c.state !== 'done');
    return mine.some(isActive) ? mine.filter(isActive) : mine;
  };
  // The chats of other machines can be looked at from here, not written to.
  const reached = new Set(to.flatMap((l) => (kindOf(l) === 'chat' ? [idOf(l)] : kindOf(l) === 'folder' ? inside(idOf(l)).map((c) => c.id) : [])).filter((id) => !data.chats.get(id)?.machine));
  const begins = to.filter((l) => kindOf(l) === 'project' && !project(idOf(l))?.machine).length;
  const only = !reached.size && !begins && to.length > 0;
  const one = only || (way ?? (reached.size + begins > 1 ? 'one' : 'each')) === 'one';
  const each = [reached.size ? count(reached.size, 'chat') : '', begins ? count(begins, 'new chat') : ''].filter(Boolean).join(' and ');

  const send = async () => {
    if (busy || !text.trim() || !to.length) return;
    setBusy(true);
    await ideaSaved(idea.id);
    const done = await attempt('idea.send', { sticky: idea.id, text, to, ...(one ? { together: start } : {}) });
    setBusy(false);
    if (!done) return;
    set({ layer: null, idea: null, writing: null });
    if (done.failed.length) toast(`Sent to ${done.sent}. Not sent to ${done.failed.map((f) => `“${short(f.title, 30)}”`).join(', ')}: ${done.failed[0].error}`, { bad: true });
    else if (one) toast('A new chat is thinking about it.', { label: 'Open', stay: 9000, action: () => (data.chats.has(done.chat) ? (ui.view === 'review' && go('studio'), select(done.chat, { tab: 'chat' })) : toast('It is just starting. Give it a moment.')) });
    else toast(done.sent > 1 ? `Sent to all ${done.sent}.` : 'Sent.');
  };
  const choice = (id, name, says) => html`<button type="button" class="choice" role="radio" aria-checked=${one === (id === 'one')} onClick=${() => setWay(id)}><b>${name}</b><span>${says}</span></button>`;
  const single = to.filter((l) => kindOf(l) !== 'project');

  return html`<${Layer} title="Send this idea"><div class="settings send">
    <div class="write big"><label class="sr" for="idea-text">The idea</label><textarea id="idea-text" ref=${box} rows="2" value=${text} placeholder="Ask or say something about all of them" onInput=${(e) => write(e.target.value)} onKeyDown=${(e) => e.key === 'Enter' && (e.metaKey || e.ctrlKey) && send()}></textarea></div>
    <div class="quick">${ASK.map((words) => html`<button type="button" key=${words} onClick=${() => { write(text.trim() ? `${text.trim()}\n${words}` : words); box.current?.focus(); }}>${words}</button>`)}</div>
    <section><h3 class="label">What it is about</h3>
      ${single.length ? html`<div class="tags">${single.map((l) => {
        const found = FIND[kindOf(l)](idOf(l));
        return html`<span class="tag" key=${l} style="--c:${COLORS[colorOf(project(found.project))]}">${kindOf(l) === 'folder' ? html`<${Icon} name="folder" size="14" />` : null}<span class="cut">${found.title ?? found.name}</span><button type="button" aria-label=${`Leave out ${found.title ?? found.name}`} onClick=${() => put(to.filter((x) => x !== l))}><${Icon} name="close" size="13" /></button></span>`;
      })}</div>` : null}
      <div class="tags">${shownProjects().map((p) => {
        const l = `project:${p.id}`;
        const on = to.includes(l);
        return html`<button type="button" class="tag whole" key=${l} aria-pressed=${on} style="--c:${COLORS[colorOf(p)]}" onClick=${() => put(on ? to.filter((x) => x !== l) : [...to, l])}><${Tile} project=${p} size="18" /><span class="cut">${p.title}</span></button>`;
      })}<button type="button" class="tag whole" aria-pressed=${everything} style="--c:#a3a8b8" onClick=${() => put(everything ? single : [...new Set([...to, ...all])])}>Everything</button></div>
    </section>
    <section role="radiogroup" aria-label="How to send it"><div class="two stretch">
      ${choice('one', 'One new chat about all of it', 'It sees where each one stands and answers for all of them together.')}
      ${choice('each', 'To each one', 'Chats get it as your message, a folder means the chats in it. A project gets a new chat.')}
    </div>
    ${one ? html`<label class="line"><span class="mu">Start it in</span><select value=${start} onChange=${(e) => setHome(e.target.value)}>${local.map((p) => html`<option key=${p.id} value=${p.id}>${p.title}</option>`)}</select></label>` : null}</section>
    <button type="button" class="btn blue wide" disabled=${busy || !text.trim() || !to.length} onClick=${send}>${busy ? 'Sending' : !to.length ? 'Pick what it is about' : one ? 'Start the chat' : `Send to ${each}`}</button>
  </div><//>`;
}
