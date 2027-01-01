// A made-up workspace with the same shape as a busy real one: five projects, forty chats, results of every kind. Nothing in it is real.
import fs from 'node:fs';
import path from 'node:path';
import { ago, thread } from '../test/sample.mjs';

const page = (title, body, css = '') => `<!doctype html><meta charset="utf-8"><title>${title}</title><style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 Inter,system-ui,sans-serif;color:#1d2521;background:#fff}h1,h2,p{margin:0}${css}</style>${body}`;
const bars = (rows, color, dark) => page('Chart', `<main><h1>${rows.title}</h1><p>${rows.sub}</p>${rows.items.map(([n, v]) => `<div class="r"><span>${n}</span><i style="width:${v * 7}px"></i><b>${v}%</b></div>`).join('')}</main>`, `body{background:${dark ? '#0d1117' : '#fff'};color:${dark ? '#e6edf3' : '#1d2521'}}main{padding:56px 72px}h1{font-size:40px;line-height:1.2}p{opacity:.65;font-size:20px;margin:8px 0 36px}.r{display:flex;align-items:center;gap:18px;height:52px;font-size:20px}.r span{width:270px;text-align:right}.r i{height:30px;background:${color};border-radius:4px}`);
const landing = (o) => page(o.title, `<nav><b>Fernway</b><span>Recipes</span><span>Shops</span><span>Prices</span><em>Start free</em></nav><header><div><h1>${o.head}</h1><p>${o.sub}</p><em>Plan my week</em></div><figure></figure></header><section>${['Monday', 'Tuesday', 'Wednesday', 'Thursday'].map((d, i) => `<div><i style="background:${o.tiles[i]}"></i><b>${d}</b><span>${['Leek tart', 'Dal and rice', 'Bean stew', 'Baked cod'][i]}, ${20 + i * 5} min</span></div>`).join('')}</section>`,
  `body{background:${o.bg};color:${o.fg}}nav{display:flex;gap:34px;align-items:center;padding:26px 64px;font-size:17px}nav b{font-size:24px;margin-right:auto}em{font-style:normal;background:${o.btn};color:${o.btnfg};padding:13px 26px;border-radius:${o.r}px;font-weight:600;display:inline-block}header{display:flex;gap:56px;padding:${o.center ? '40px 64px 34px' : '44px 64px'};align-items:center;${o.center ? 'flex-direction:column;text-align:center' : ''}}h1{font-size:${o.center ? 74 : 66}px;line-height:1.04;letter-spacing:-2px;max-width:${o.center ? 900 : 560}px;font-family:${o.serif ? 'Georgia,serif' : 'inherit'}}header p{font-size:21px;opacity:.75;margin:20px 0 28px;max-width:520px;${o.center ? 'margin-inline:auto' : ''}}figure{margin:0;flex:1;height:330px;border-radius:28px;background:${o.art};${o.center ? 'display:none' : ''}}section{display:grid;grid-template-columns:repeat(4,1fr);gap:20px;padding:10px 64px 60px}section i{display:block;height:150px;border-radius:18px;margin-bottom:12px}section b{display:block}section span{opacity:.7}`);
const paper = (title, sub, paras, mark) => page(title, `<main><small>${sub}</small><h1>${title}</h1>${paras.map((t, i) => (Array.isArray(t) ? `<table>${t.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>` : `<p class="${mark?.includes(i) ? 'm' : ''}">${t}</p>`)).join('')}</main>`, `body{background:#e9e7e1}main{width:820px;margin:44px auto;background:#fff;padding:72px 84px;min-height:1100px;box-shadow:0 4px 30px #0002}small{color:#7a7f78;letter-spacing:.4px}h1{font-size:40px;line-height:1.15;margin:10px 0 28px;font-family:Georgia,serif}p{margin:0 0 18px;font-size:18px}.m{background:#fff3b8}table{width:100%;border-collapse:collapse;margin:8px 0 26px;font-size:17px}td{border-bottom:1px solid #ddd;padding:11px 6px}tr:first-child{font-weight:700}`);
const dash = page('Kitchen dashboard', `<aside><b>Fernway</b>${['Today', 'Week', 'Shops', 'Stock', 'Family', 'Playbooks'].map((x, i) => `<span class="${i ? '' : 'on'}">${x}</span>`).join('')}</aside><main><h1>Good morning</h1><div class="k">${[['Meals planned', '5 of 7'], ['Still to buy', '12 items'], ['Spent this week', '€64'], ['Food saved', '1.8 kg']].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div><div class="g"><div class="c"><b>Spending by week</b><div class="b">${[44, 60, 52, 80, 66, 58, 90, 64].map((h) => `<i style="height:${h * 2}px"></i>`).join('')}</div></div><div class="c"><b>Next up</b>${['Leek tart', 'Dal and rice', 'Bean stew', 'Baked cod', 'Pizza night'].map((x) => `<p>${x}</p>`).join('')}</div></div></main>`, `body{display:flex;min-height:800px;background:#f4f6f3}aside{width:210px;background:#17352a;color:#cfe3d8;padding:30px 22px;display:flex;flex-direction:column;gap:8px}aside b{font-size:22px;color:#fff;margin-bottom:22px}aside span{padding:10px 14px;border-radius:9px}aside .on{background:#2c5a47;color:#fff}main{flex:1;padding:34px 40px}h1{font-size:34px;margin-bottom:22px}.k{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}.k div,.c{background:#fff;border-radius:14px;padding:20px 22px}.k span{color:#66756d}.k b{display:block;font-size:30px;margin-top:4px}.g{display:grid;grid-template-columns:2fr 1fr;gap:16px;margin-top:16px}.b{display:flex;align-items:flex-end;gap:16px;height:250px;margin-top:20px}.b i{flex:1;background:#4fae83;border-radius:7px 7px 0 0}.c p{padding:15px 0;border-bottom:1px solid #edf0ec}`);
const phone = (title, bg, card, fg, items) => page(title, `<div class="f"><h1>${title}</h1>${items.map(([a, b]) => `<div class="i"><i></i><div><b>${a}</b><span>${b}</span></div></div>`).join('')}<em>Scan another</em></div>`, `body{background:${bg};display:grid;place-items:center;min-height:800px}.f{width:360px;height:730px;border-radius:44px;background:${card};color:${fg};padding:52px 26px;box-shadow:0 20px 60px #0004;position:relative}h1{font-size:30px;margin-bottom:22px}.i{display:flex;gap:14px;align-items:center;padding:13px 0;border-bottom:1px solid #8883}.i i{width:52px;height:52px;border-radius:14px;background:#e8a23d}.i:nth-child(odd) i{background:#4fae83}.i span{display:block;opacity:.6;font-size:14px}em{position:absolute;left:26px;right:26px;bottom:30px;text-align:center;font-style:normal;background:#2f7d5b;color:#fff;border-radius:16px;padding:16px;font-weight:600}`);
const board = (n) => page(`Board sketch ${n}`, `<main>${[[3, '#22423a'], [2, '#43303c'], [4, '#2b2f45']].map(([k, c], i) => `<section style="background:${c}"><b>${['Fernway', 'Harbor', 'Tern'][i]}</b>${Array.from({ length: k + (n % 2) }, (_, j) => `<div style="height:${n === 2 ? 110 : 60 + ((j * 37 + n * 23) % 70)}px"></div>`).join('')}</section>`).join('')}</main>`, `body{background:#0b0b0c;color:#fff}main{display:flex;gap:22px;padding:36px;${n === 3 ? 'flex-direction:column' : ''}}section{flex:1;border-radius:26px;padding:24px;min-height:${n === 3 ? 200 : 700}px;${n === 3 ? 'display:flex;gap:16px' : ''}}section b{font-size:26px;display:block;margin-bottom:16px;width:150px}section div{background:#ffffff1f;border-radius:14px;margin-bottom:14px;flex:1}`);

const files = {
  'energy-report.md': '# Energy report, 12 to 24 December\n\nThe server used 38 kWh in two weeks. Two thirds of that is the backup job, which runs at the most expensive hour.\n\n| Job | Share | Runs at |\n| --- | --- | --- |\n| Backups | 66% | 18:00 |\n| Photo index | 21% | all day |\n| Everything else | 13% | |\n\n## What I would change\n\n1. Move the backups to 02:00.\n2. Index photos once a day.\n',
  'landing-calm.html': landing({ title: 'Fernway: calm', head: 'Dinner, decided.', sub: 'Five meals, one shopping list, and nothing left over on Sunday.', bg: '#f6f4ec', fg: '#17352a', btn: '#17352a', btnfg: '#fff', r: 999, serif: true, art: 'linear-gradient(140deg,#b9d3b0,#f0c987)', tiles: ['#c8dcc0', '#f1d3a0', '#dba58a', '#b9cdd8'] }),
  'landing-bold.html': landing({ title: 'Fernway: bold', head: 'Stop asking what is for dinner', sub: 'Fernway plans the week, fills the list and knows what is in your fridge.', bg: '#ffd84a', fg: '#1a1a1a', btn: '#1a1a1a', btnfg: '#ffd84a', r: 10, center: true, art: '#1a1a1a', tiles: ['#ff7a59', '#1f8a70', '#fff', '#5b5bd6'] }),
  'partner-list.csv': 'shop,city,answer\nGreen Basket,Lisbon,yes\nMarket Hall 9,Porto,waiting\nOat & Co,Braga,yes\nCorner Farm,Faro,no\n',
  'newsletter-1.md': '# Newsletter 1: The week without a list\n\nHello,\n\nMost of us decide what to eat at six in the evening, hungry. That is the worst moment to decide anything.\n\nFernway asks you once, on Sunday, and then leaves you alone.\n\n**Try it for one week.** If you still open the fridge and stare, tell us.\n',
  'newsletter-2.md': '# Newsletter 2: What the test kitchen threw away\n\nNothing, it turned out. Here is how.\n',
  'pilot-offer.html': paper('A six-week pilot with Green Basket', 'Offer, version 3', ['We would like to run Fernway in two of your shops for six weeks, starting on 18 January.', 'Your customers scan a shelf code and get a dinner for four that uses what is on offer that day.', [['What', 'Who', 'When'], ['Shelf codes', 'Fernway', '11 January'], ['Staff briefing', 'Together', '15 January'], ['Start', 'Green Basket', '18 January']], 'The pilot costs nothing. After six weeks we look at the numbers together and decide.', 'If fewer than 200 people use it, we stop and send you what we learned.'], [3]),
  'pilot-numbers.html': bars({ title: 'What shoppers did in the test week', sub: 'Share of 412 people who scanned a code', items: [['Opened a recipe', 88], ['Saved it', 61], ['Bought everything', 47], ['Came back', 33], ['Told a friend', 12]] }, '#2f7d5b'),
  'pilot-shelf.html': page('Shelf card', '<main><b>Tonight</b><h1>Leek tart</h1><p>4 people, 25 minutes, €7.80</p><i></i><small>Scan to get the list</small></main>', 'body{background:#17352a;display:grid;place-items:center;min-height:800px}main{background:#f6f4ec;width:640px;border-radius:30px;padding:54px;text-align:center}b{color:#2f7d5b;font-size:24px}h1{font:700 86px/1.1 Georgia,serif;margin:8px 0}p{font-size:24px}i{display:block;width:210px;height:210px;margin:34px auto 16px;background:repeating-conic-gradient(#17352a 0 25%,#fff 0 50%) 0 0/42px 42px;border:10px solid #17352a}small{font-size:18px}'),
  'pilot-letter.md': '# Letter to the shops\n\nDear Ines,\n\nThank you for the tour on Tuesday. As promised, here is the pilot on one page.\n',
  'strategy.md': '# Strategy, 24 December\n\n**One sentence:** Fernway sells calm, not recipes.\n\n- Families who cook four nights or more\n- One price, €6 a month, no tiers\n- Shops pay nothing until the pilot has numbers\n\nOpen: do we name the price before the pilot or after it?\n',
  'price-test.csv': 'price,people,kept\n4,120,71%\n6,118,68%\n9,121,41%\n',
  'risks.md': '# Risks\n\n1. Shops change prices every day.\n2. Allergies: one mistake is one too many.\n',
  'first-run.md': '# First run, step by step\n\nThe new cook answers three questions and sees a week. It takes 50 seconds.\n\n1. Who eats with you?\n2. What do you never eat?\n3. Which evenings do you cook?\n',
  'answer-key.csv': 'recipe,minutes,allergens,checked\nLeek tart,25,"milk, wheat",yes\nDal and rice,30,none,yes\nBean stew,35,celery,no\nBaked cod,20,fish,yes\nPizza night,40,"milk, wheat",no\n',
  'build-plan.md': '# Build plan: scanner and tools\n\nThe scanner reads a shelf code in 0.4 s on an old phone. The rest of the plan is about what happens after the beep.\n\n## This week\n\n- Offline list\n- Three languages\n',
  'features.md': '# Features, sorted by how often people asked\n\n| Feature | Asked by | Build |\n| --- | --- | --- |\n| Swap a meal | 41 | 1 day |\n| Leftovers | 28 | 3 days |\n| Two kitchens | 9 | later |\n',
  'calendar-note.md': '# Calendar sync, build note\n\nMeals show up as events at 18:30 and move when you move them.\n',
  'dashboard.html': dash,
  'report-week.html': paper('Week 51 in one page', 'Weekly report', ['People planned 1,204 dinners, 9% more than the week before.', [['Number', 'Week 50', 'Week 51'], ['Dinners planned', '1,104', '1,204'], ['Lists finished', '71%', '76%'], ['New cooks', '88', '131']], 'The new first run brought most of the new cooks. Only 6 of 131 stopped halfway.'], [2]),
  'report-map.html': page('Where cooks live', `<main><h1>Where new cooks live</h1><div>${Array.from({ length: 34 }, (_, i) => `<i style="left:${(i * 137) % 88 + 4}%;top:${(i * 71) % 78 + 8}%;width:${14 + (i * 29) % 60}px;height:${14 + (i * 29) % 60}px"></i>`).join('')}</div></main>`, 'body{background:#eaf1ee}main{padding:44px 56px}h1{font-size:38px;margin-bottom:18px}div{position:relative;height:600px;border-radius:24px;background:#d3e2db}i{position:absolute;border-radius:50%;background:#2f7d5b99;border:2px solid #17352a}'),
  'report-notes.md': '# Notes for the report\n',
  'tool-times.html': bars({ title: 'Which tools save the most time', sub: 'Share of 1,900 calls that got the answer in one step', items: [['Shelf lookup', 92], ['Allergen check', 81], ['Price history', 64], ['Unit converter', 58], ['Leftover finder', 37], ['Shop hours', 22]] }, '#4c8dff', true),
  'tool-table.csv': 'tool,calls,one step\nShelf lookup,611,92%\nAllergen check,402,81%\n',
  'scan-dark.html': phone('Just scanned', '#101814', '#17241d', '#e9f3ed', [['Leeks, 500 g', 'for Monday'], ['Red lentils', 'for Tuesday'], ['Cod fillet', 'for Thursday'], ['Oat milk', 'always']]),
  'scan-light.html': phone('Just scanned', '#dfe9e3', '#ffffff', '#17352a', [['Leeks, 500 g', 'for Monday'], ['Red lentils', 'for Tuesday'], ['Cod fillet', 'for Thursday'], ['Oat milk', 'always']]),
  'scan-tests.csv': 'phone,seconds\nPixel 4,0.4\niPhone 8,0.5\n',
  'test-runs.md': '# Test runs\n\n14 of 16 shops pass. Porto and Faro change their codes on Mondays.\n',
  'slow-pages.md': '# Slow pages: Harbor Club\n\nFour pages take longer than 3 seconds. All four load every photo at full size.\n\n| Page | Now | After |\n| --- | --- | --- |\n| Boats | 6.1 s | 1.2 s |\n| Regatta | 4.8 s | 0.9 s |\n',
  'slow-before.html': bars({ title: 'Seconds until you can click', sub: 'Harbor Club, before', items: [['Boats', 61], ['Regatta', 48], ['Members', 37], ['Tides', 31]] }, '#e0637c'),
  'slow-list.csv': 'page,seconds\nBoats,6.1\n',
  'rules-found.md': '# Old rules, the list\n\n11 rules point at files that are gone. 4 say the opposite of each other.\n',
  'photos.md': '# Where the photos are\n\n41,200 photos in three places, 9,800 of them twice.\n',
  'board-1.html': board(1), 'board-2.html': board(2), 'board-3.html': board(3), 'board-4.html': board(4), 'board-5.html': board(5),
};

const PROJECTS = [
  { id: 'loose', title: 'No project', projectIcon: { kind: 'lucide', name: 'message-square-dashed', color: 'zinc' } },
  { id: 'fern', title: 'fernway', projectIcon: { kind: 'lucide', name: 'sprout', color: 'cyan' } },
  { id: 'harbor', title: 'HarborClub', projectIcon: { kind: 'lucide', name: 'sailboat', color: 'pink' } },
  { id: 'tern', title: 'Tern OS', projectIcon: { kind: 'monogram', text: 'TO', color: 'lime' } },
  { id: 'north', title: 'northlight', projectIcon: { kind: 'monogram', text: 'NL', color: 'violet' } },
];
const FOLDERS = [['fern', 'Launch'], ['fern', 'Plan'], ['fern', 'App'], ['loose', 'Design'], ['north', 'Setup'], ['north', 'Drawings']];

const L = (name, title) => `[${title}](out/${name})`;
// id, project, folder, title, state, minutes, star, what you asked first, the last answer
const CHATS = [
  ['energy', 'loose', null, 'Energy use: server check', 'needs', 14, 0, 'Why is the power bill so high?', `The backups are the reason. They run at 18:00, the most expensive hour, and use two thirds of the power. Everything is in the ${L('energy-report.md', 'Energy report 2026-12-24')}.\n\nYour call: shall I move the backups to 02:00 and index the photos once a day? Nothing else changes, and tonight's backup still runs.`],
  ['reading', 'loose', null, 'Reading list for January', 'needs', 180, 0, 'Make me a reading list for January', 'I sorted the 40 saved articles into six short lists. Two of them are only about hiring.\n\nDo you want the hiring lists in January, or shall I keep them for spring when you start looking?'],
  ['photos', 'loose', null, 'Keep photos in one place', 'ready', 45, 0, 'Find out where all my photos are', `All 41,200 photos now have one home, and the 9,800 doubles are only marked, not deleted. The list is in ${L('photos.md', 'Where the photos are')}.`],
  ['planner', 'loose', null, 'Planner: all projects', 'ready', 26, 'a', 'Keep an eye on all projects and tell me what matters', 'Three things moved today: the Fernway pilot has an offer, the Harbor pages are measured, and the old rules are listed. The offer is the one that should not wait, because the shops close on Thursday.'],
  ['board', 'loose', null, 'Visual board for everything', 'running', 6, 'b', 'I want to see everything I work on in one place', `I am drawing five boards next to each other so you can compare them. ${L('board-1.html', 'Columns')} ${L('board-2.html', 'Grid')} ${L('board-3.html', 'Rows')} ${L('board-4.html', 'Cards')} ${L('board-5.html', 'Mixed')}`],
  ['logo', 'loose', 'Design', 'Logo for the workshop', 'idle', 2600, 0, 'Draw a logo', 'Here are the two that are left. Which of the two feels more like the workshop?'],
  ['router', 'loose', null, 'New router settings', 'idle', 3100, 0, 'Set up the router', 'It is ready to go. Shall I restart it tonight?'],
  ['tax', 'loose', null, 'Receipts for the tax year', 'idle', 4000, 0, 'Sort the receipts', 'Two receipts have no date. Do you remember when you bought the desk?'],

  ['press', 'fern', 'Launch', 'fern_press list & partners', 'needs', 33, 0, 'Who should hear about Fernway first?', `I found 34 shops and 12 writers, and four shops have already answered. The full list: ${L('partner-list.csv', 'Partner list 2026-12-24')}.\n\nLisbon and Porto were due yesterday: do we start with Lisbon, where two shops said yes, or wait until Porto answers too?`],
  ['website', 'fern', 'Launch', 'fern_website & launch', 'ready', 52, 0, 'Make two landing pages I can compare', `Both pages are ready to compare. ${L('landing-calm.html', 'Calm: Dinner, decided')} sells the quiet evening. ${L('landing-bold.html', 'Bold: Stop asking')} is louder and shorter. Calm loads in 0.6 s, Bold in 0.4 s. I would test Calm first, because it says what Fernway is in two words.`],
  ['outreach', 'fern', 'Launch', 'fern_newsletter & outreach', 'ready', 95, 0, 'Write the first newsletters', `The first two newsletters are written: ${L('newsletter-1.md', 'Newsletter 1: The week without a list')} and ${L('newsletter-2.md', 'Newsletter 2')}. The first one asks for a single thing, to try one week. Nothing has been sent.`],
  ['pilot', 'fern', 'Plan', 'fern_pilot kit & proposal', 'ready', 21, 0, 'Prepare everything for the pilot with Green Basket', `The pilot kit is complete. The ${L('pilot-offer.html', 'Offer to Green Basket')} fits on one page, ${L('pilot-numbers.html', 'Test week numbers')} backs it up, the ${L('pilot-shelf.html', 'Shelf card')} is ready to print, and the ${L('pilot-letter.md', 'Letter')} goes with it. The date changed to 18 January everywhere.`],
  ['strategy', 'fern', 'Plan', 'fern_strategy & pricing', 'ready', 130, 0, 'What do we charge?', `I updated the ${L('strategy.md', 'Strategy 2026-12-24')} with the price test. At €6 a month 68% stay, at €9 only 41%. See the ${L('price-test.csv', 'Price test')} and the ${L('risks.md', 'Risks')}. The plan now says one price and no tiers.`],
  ['install', 'fern', 'App', 'fern_install & first run', 'needs', 40, 0, 'Make the first run shorter', `The first run now takes 50 seconds and three questions, down from four minutes. It is written down in ${L('first-run.md', 'First run')}.\n\nDoes "evenings you cook" work for everybody? I read it to two people and one of them eats her main meal at noon. I would say "meals you cook" instead.`],
  ['recipes', 'fern', 'App', 'fern_sample recipes & answer key', 'needs', 75, 0, 'Collect sample recipes with the right answers', `48 of 60 recipes are checked against the ${L('answer-key.csv', 'Answer key')}. The other 12 have an allergen that two sources disagree on.\n\nOne question, not urgent: may testers see all 60 recipes now, with the 12 marked, or only the 48 that are safe?`],
  ['features', 'fern', 'App', 'fern_features & tools review', 'ready', 61, 0, 'Sort the feature wishes', `Swapping a meal is the clear winner: 41 people asked for it and it takes a day. The whole list is in ${L('features.md', 'Features')}.`],
  ['calendar', 'fern', 'App', 'fern_calendar & sync', 'ready', 88, 0, 'Put meals into the calendar', `Meals now show up in the calendar and move when you move them. How it works is in the ${L('calendar-note.md', 'Build note')}.`],
  ['dashboard', 'fern', 'App', 'fern_dashboard & playbooks', 'ready', 17, 0, 'Build the kitchen dashboard', `The ${L('dashboard.html', 'Kitchen dashboard')} is live on the test site. Saving a playbook no longer reloads the page.`],
  ['report', 'fern', 'App', 'fern_weekly report', 'ready', 30, 0, 'One page about the week, every week', `${L('report-week.html', 'Week 51 in one page')} is done, with a map of ${L('report-map.html', 'where new cooks live')} and my ${L('report-notes.md', 'notes')}. New cooks went from 88 to 131. Ten of your eleven remarks are in, the last one needs a number I do not have.`],
  ['tests', 'fern', 'App', 'fern_test runs & shop codes', 'running', 9, 0, 'Run the shop tests every night', `The new shop codes are in, 14 of 16 shops pass so far. Log: ${L('test-runs.md', 'Test runs')}`],
  ['search', 'fern', 'App', 'fern_search & engine', 'running', 2, 0, 'Make search find "that thing with leeks"', 'Reading how people type when they do not know the name of a dish.'],
  ['wins', 'fern', null, 'Tool call wins: fernway', 'needs', 12, 0, 'Which tools are worth keeping?', `I timed six tools over 1,900 calls, see ${L('tool-times.html', 'Tool times')} and the ${L('tool-table.csv', 'table')}. Shelf lookup and the allergen check answer almost everything in one step. Shop hours hardly ever does.\n\nWhich of the six do you want to keep? If you only pick two, take 1 and 2, because the others can be asked through them.`],
  ['scanner', 'fern', null, 'fern_scanner & useful tools', 'needs', 28, 0, 'Build the shelf scanner', `The scanner reads a shelf code in 0.4 seconds on an old phone. Two looks are ready, ${L('scan-dark.html', 'Scanner, dark')} and ${L('scan-light.html', 'Scanner, light')}, plus the ${L('build-plan.md', 'Build plan')} and the ${L('scan-tests.csv', 'Phone tests')}.\n\nMay the scanner start in dark? It is easier to read in a shop at night, but it does not match the rest of the app.`],
  ['setup', 'fern', null, 'Instant setup', 'running', 19, 0, 'Can a shop set itself up?', 'Checking who owns the short address and how old it is.'],
  ['kitchen', 'fern', 'App', 'fern_two kitchens', 'idle', 5200, 0, 'Support two kitchens', 'It works for two. Should a third kitchen cost extra?'],

  ['slow', 'harbor', null, 'Slow pages: Harbor Club', 'needs', 57, 0, 'Why does the club site feel slow?', `Four pages take longer than three seconds, because they load every photo at full size. Details in ${L('slow-pages.md', 'Slow pages 2026-12-24')}, ${L('slow-before.html', 'Seconds until you can click')} and the ${L('slow-list.csv', 'list')}.\n\nMay I make the photos smaller on the server? Groups 1 and 3 need your yes, because the originals would move to the archive.`],
  ['rules', 'harbor', null, 'Review old project rules', 'ready', 150, 0, 'Which rules are out of date?', `Yes, the sweep you asked for is done. 11 rules point at files that are gone and 4 contradict each other. ${L('rules-found.md', 'The list')} shows each one with my suggestion.`],
  ['coaches', 'harbor', null, 'Let coaches edit rowers', 'idle', 2900, 'c', 'Coaches should be able to edit their rowers', 'Coaches can now edit names and boats of their own rowers.'],
  ['qr', 'harbor', null, 'Speed up the payment code', 'idle', 3000, 'd', 'The payment code takes too long', 'It is down to one second. Do you want it on the poster as well?'],
  ['tides', 'harbor', null, 'Tide table on the home page', 'idle', 6000, 0, 'Show the tides', 'The tide table is on the home page.'],

  ['backup', 'tern', null, 'First backup of Tern', 'idle', 4300, 0, 'Back it up', 'The first backup is done. Where should the second copy live?'],

  ['tools', 'north', 'Setup', 'Connect the drawing tools', 'idle', 2500, 0, 'Connect the drawing tools', 'Both tools are connected. Which one should open by default?'],
  ['access', 'north', 'Setup', 'Access for the team', 'idle', 2700, 0, 'Give the team access', 'Everybody has access.'],
  ['sheets', 'north', 'Drawings', 'Check the sheet numbers', 'idle', 2400, 0, 'Check the sheet numbers', 'Two sheets share the number A-102. Which one keeps it?'],
  ['doors', 'north', 'Drawings', 'Door list from the plans', 'idle', 2800, 0, 'Make a door list', 'The door list has 64 doors.'],
  ['light', 'north', 'Drawings', 'Daylight in the north rooms', 'idle', 3300, 0, 'How much light do the north rooms get?', 'The north rooms get enough light from March to October.'],
];
// Who wrote to whom.
const WROTE = {
  energy: 'planner', planner: 'strategy slow wins report', press: 'strategy pilot outreach', website: 'strategy outreach pilot install', outreach: 'strategy website press', pilot: 'strategy website press report',
  strategy: 'press website outreach pilot install recipes features calendar dashboard report tests planner', install: 'strategy website tests features', recipes: 'strategy tests search scanner features calendar',
  features: 'strategy install search', calendar: 'strategy dashboard features', dashboard: 'strategy calendar report', report: 'strategy dashboard', tests: 'strategy recipes install scanner dashboard', search: 'recipes',
  wins: 'planner scanner', scanner: 'tests recipes wins setup', setup: 'scanner', slow: 'planner', rules: 'planner', sheets: 'tools',
};
for (const k of Object.keys(WROTE)) WROTE[k] = WROTE[k].split(' ');
// Which chat started which.
const STARTED = { energy: 'planner', wins: 'planner', slow: 'planner', rules: 'planner', setup: 'scanner' };
for (const k of ['press', 'website', 'outreach', 'pilot', 'install', 'recipes', 'features', 'calendar', 'dashboard', 'report', 'tests']) STARTED[k] = 'strategy';
if (process.env.TREE === 'deep') Object.assign(STARTED, { strategy: 'planner', report: 'dashboard', tests: 'recipes', website: 'press', qr: 'slow', kitchen: 'tests' });
if (process.env.TREE === 'none') for (const k of Object.keys(STARTED)) delete STARTED[k];
for (const [k, v] of Object.entries(STARTED)) { STARTED[k + '2'] = v + '2'; }
for (const k of Object.keys(STARTED).concat(Object.keys(WROTE))) if (!k.endsWith('2') && WROTE[k]) WROTE[k + '2'] = WROTE[k].map((x) => x + '2');

// Other shapes of the same world: few active chats, sixty of them, or very long questions.
const LONG = {
  press: 'Lisbon and Porto were due yesterday, and only Lisbon has answered so far. Two shops there said yes, one wants to see the pilot first, and one has not opened the letter. Do we start with Lisbon alone this week, or do we wait until Porto has answered too, which moves the start to the second week of January and the shelf cards with it?',
  scanner: 'May the scanner start in dark? It is easier to read in a shop at night, and in the test eleven of fourteen people kept it that way, but it does not match the rest of the app, which is light everywhere. A third way is to follow the phone, and then nobody has to choose, but the shelf photos look washed out on a white ground. Which of the three do you want: dark for everybody, light like the rest, or whatever the phone uses?',
  reading: 'Do you want the hiring lists in January, or shall I keep them for spring when you start looking? If you keep them for spring, I would move the two lists about writing up, and split the long one about running a small shop into a part for the holidays and a part for later. Both together are nine hours of reading instead of fourteen.',
  slow: 'May I make the photos smaller on the server? Groups 1 and 3 need your yes, because the originals would move to the archive, and the members who print posters from them would have to ask for the large ones.',
  install: 'Does it work?',
};
function shaped(shape) {
  // For the film: one question in each of four projects, and something to see in every project from the start.
  if (shape === 'film') { const to = { press: 'needs', energy: 'needs', slow: 'needs', sheets: 'needs', reading: 'ready', install: 'ready', recipes: 'ready', wins: 'ready', scanner: 'ready', light: 'ready', backup: 'ready', qr: 'ready' }; const min = { light: 48, sheets: 22, backup: 64, qr: 38 }; const last = { reading: 'I sorted the 40 saved articles into six short lists. The two about hiring wait for spring.', install: `The first run now takes 50 seconds and three questions, down from four minutes. It is written down in ${L('first-run.md', 'First run')}.`, recipes: `All 60 recipes are checked against the ${L('answer-key.csv', 'Answer key')}. Twelve carry a mark for an allergen that two sources disagree on.`, wins: `I timed six tools over 1,900 calls, see ${L('tool-times.html', 'Tool times')} and the ${L('tool-table.csv', 'table')}. Shelf lookup and the allergen check answer almost everything in one step.`, scanner: `The scanner reads a shelf code in 0.4 seconds on an old phone. Two looks are ready, ${L('scan-dark.html', 'Scanner, dark')} and ${L('scan-light.html', 'Scanner, light')}, plus the ${L('build-plan.md', 'Build plan')}.`, qr: 'It is down to one second, on every phone we tried.', backup: 'The first backup is done, and a second copy lives in another place.', sheets: 'Two sheets share the number A-102, the floor plan and the roof. Both are drawn and dated the same day.\n\nMay the floor plan keep A-102, and the roof become A-103?' }; return CHATS.map((c) => (to[c[0]] ? [c[0], c[1], c[2], c[3], to[c[0]], min[c[0]] ?? c[5], c[6], c[7], last[c[0]] ?? c[8]] : c)); }
  if (shape === 'few') return CHATS.filter((c) => !['ready', 'running', 'needs'].includes(c[4]) || ['press', 'website', 'pilot', 'scanner', 'slow', 'search', 'photos'].includes(c[0]));
  if (shape === 'long') return CHATS.map((c) => (LONG[c[0]] ? [...c.slice(0, 8), c[8].replace(/\n\n[^\n]*$/, '') + '\n\n' + LONG[c[0]]] : c));
  if (shape === 'many') {
    const busy = CHATS.filter((c) => ['ready', 'running', 'needs'].includes(c[4]));
    return [...CHATS, ...busy.map((c, i) => [`${c[0]}2`, c[1], c[2], `${c[3]} 2`, c[4], c[5] + 7, 0, c[7], c[8]]), ...busy.slice(0, 14).map((c, i) => [`${c[0]}3`, ['harbor', 'tern', 'north'][i % 3], null, `Another: ${c[3].replace('fern_', '')}`, c[4], c[5] + 11, 0, c[7], c[8].replace(/\[([^\]]+)\]\(out[^)]*\)/g, '$1')])];
  }
  return CHATS;
}
export function world(dir) {
  const CHATS = shaped(process.env.SHAPE);
  const root = (p) => path.join(dir, p);
  for (const p of PROJECTS) fs.mkdirSync(path.join(root(p.id), 'out'), { recursive: true });
  const used = new Map();
  for (const c of CHATS) for (const m of c[8].matchAll(/\(out\/([^)]+)\)/g)) used.set(m[1], c[1]);
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(root(used.get(name) ?? 'loose'), 'out', name), body);
  const threads = [];
  const here = new Set(CHATS.map((c) => c[0]));
  const talks = {};
  for (const [id, project, , title, state, min, star, first, last] of CHATS) {
    const busy = state === 'running';
    const lead = here.has(STARTED[id]) ? STARTED[id] : null;
    const run = `${id}-run`;
    threads.push(thread(id, project, title, {
      status: busy ? 'running' : 'completed', activityRunStatus: busy ? 'running' : null, latestRunId: run, createdAt: ago(min + 4000), updatedAt: ago(min), latestUserMessageAt: ago(min + 20), latestRunRequestedAt: ago(busy ? min : min + 20), latestRunStartedAt: ago(busy ? min : min + 20),
      latestRunCompletedAt: busy ? null : ago(min), lastVisitedAt: state === 'idle' ? ago(min - 5) : ago(min + 25), pinnedAt: star ? ago(900) : null, pinOrderKey: star || null, createdBy: lead ? 'agent' : 'user',
    }));
    const wrote = (WROTE[id] ?? []).filter((w) => here.has(w)).map((from, i) => ({ id: `${id}-w${i}`, role: 'user', text: 'Please use this in your part.', createdBy: 'agent', senderThreadId: from, attachments: [] }));
    const messages = [{ id: `${id}-1`, role: 'user', text: first, createdBy: lead ? 'agent' : 'user', ...(lead ? { senderThreadId: lead } : {}), attachments: [] }, ...wrote, { id: `${id}-2`, role: 'assistant', text: last, createdBy: 'agent', attachments: [] }];
    talks[id] = { projection: { thread: { id }, runs: [{ id: run, status: busy ? 'running' : 'completed' }], runtimeRequests: [], messages, visibleTurnItems: messages.map((m, i) => ({ item: { type: m.role === 'user' ? 'user_message' : 'assistant_message', messageId: m.id, runId: run, completedAt: ago(min + (messages.length - i - 1)) } })) } };
  }
  return { shell: { projects: PROJECTS.map((p) => ({ ...p, workspaceRoot: root(p.id), archivedAt: null })), threads }, threads: talks };
}
export const folders = FOLDERS;
export const filed = CHATS.filter((c) => c[2]).map((c) => [c[0], c[1], c[2]]);
export const raw = { PROJECTS, FOLDERS, CHATS, WROTE, STARTED, files };
