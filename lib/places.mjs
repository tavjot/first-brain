// Which place each chat has in its project. A chat keeps its place while everything about it changes,
// so your eyes find it again. The places are kept here, so every screen shows the same.

const ACTIVE = new Set(['needs', 'ready', 'running']);
const isActive = (chat) => ACTIVE.has(chat.state);

// A fresh order for one project: folder by folder, then as they were created. Quiet chats go to its list.
function packed(chats, folders) {
  const rank = (chat) => {
    const at = folders.findIndex((f) => f.id === chat.folder);
    return at < 0 ? folders.length : at;
  };
  return chats.filter(isActive).sort((a, b) => rank(a) - rank(b) || (a.made < b.made ? -1 : a.made > b.made ? 1 : 0)).map((c) => c.id);
}

function placed(before, chats, folders) {
  if (!before) return packed(chats, folders);
  const byId = new Map(chats.map((c) => [c.id, c]));
  // A done chat leaves its place empty.
  const slots = before.map((id) => (byId.has(id) ? id : null));
  const fresh = chats.filter((c) => isActive(c) && !slots.includes(c.id)).sort((a, b) => (a.made < b.made ? -1 : 1));
  for (const chat of fresh) {
    let at = slots.indexOf(null);
    if (at < 0) {
      // No free place: the chat that has been quiet the longest moves to the list.
      const quiet = slots.map((id, i) => ({ i, chat: byId.get(id) })).filter((s) => !isActive(s.chat)).sort((a, b) => (a.chat.at < b.chat.at ? -1 : 1));
      at = quiet[0]?.i ?? slots.length;
    }
    slots[at] = chat.id;
  }
  return slots.some(Boolean) ? slots : [];
}

// wall: { order: [project id], slots: { project id: [chat id or null] } }
// chats: { id, project, state, folder, made, at }, projects: their ids in your order.
export function settle(wall, { projects, chats, folders }) {
  const live = chats.filter((c) => c.state !== 'done');
  const of = new Map(projects.map((id) => [id, live.filter((c) => c.project === id)]));
  const busy = (id) => of.get(id).filter(isActive).length;
  const known = wall.order.filter((id) => of.has(id));
  const order = known.length ? [...known, ...projects.filter((id) => !known.includes(id))] : [...projects].sort((a, b) => busy(b) - busy(a));
  const slots = Object.fromEntries(order.map((id) => [id, placed(wall.slots[id], of.get(id), folders)]));
  return { order, slots };
}
