# First Brain: the guide

Every project, chat and result of T3 Code in one picture, with one chat in the middle that leads the others. You see who works, who is done and who waits for you, and answer right there.

Four views, switched at the top:

- **Studio**: everything at once. The chat that leads stands in the middle, your projects flow away from it to both sides, and colour runs to whoever works. Whatever you click blows up in its place.
- **Columns**: active chats, pinned chats, folders and the rest, per project.
- **Review**: one chat's results side by side or one at a time. Click a spot, write a note, choose one, send it all as one message.
- **T3**: T3 Code itself, exactly as it always looks, in the same window. The first time you click "Sign in on this browser" once. "Open in T3" on any chat opens it here.

It opens in the view you used last. It is not part of T3 Code and changes nothing in it. It reads T3's live channel, like T3's own app does. If its own line to the server dies, for example because the computer slept, it says so and connects again by itself.

## A chat

A chat looks like it does in T3, everywhere on the board: your messages on the right, answers across the full width, "Worked for 19s" to unfold the steps, and the box to write at the bottom. A small orange dot stands at the question that waits for you. Messages from other chats are folded into one line with the name of the chat that sent them. Next to the conversation is what the chat made, your notes and who it works with. In a narrow window you switch between the two. To change the model, attach a file or stop a chat, click the name of the model: that opens the chat in T3.

## The studio

Every project is a small tree that flows away from the middle: its name, its folders, its chats. Whatever you click blows up in its own place, and the others move aside for it: a chat with its question, its results and the box to answer, a single result with your notes, a project or a folder with everybody in it. Esc or a click on the empty ground makes it a bubble again, and everybody goes back.

**Answer.** "Answer 8 questions" (or A) goes through the chats that ask you something, one after the other: the question, the results, the chat and the box in one place. Sending goes on by itself, an empty Enter skips. "Yes, go ahead", "No, leave it" and "You decide" wait 5 seconds before they go out, so you can take them back.

**Think.** Press N, or click an empty place twice, and write. While an idea is selected, a click on a chat, a folder or a project name ties it to the idea. "Send" starts one new chat that knows about everything tied, or sends the idea to each chat. Until then nobody but you sees it.

The buttons fold away here. Move to the small sign at the top left, or to the top or left edge, for the views, notes, search and settings. The bar at the bottom and the "…" of an open chat unfold when you point at them. With a finger everything stays visible.

Drag a bubble to move it, with everything that hangs on it; the others give way. It stays there until "Tidy" puts everything back. Drag the empty map to move around, use the wheel to go up and down, Ctrl or Cmd with the wheel to zoom. With a finger, hold a bubble for a moment to pick it up. Resting on a chat lights up the chats it works with, and when the pointer stands still its model and its actions come up: Seen (for a chat you have not read yet), Pin, Snooze, Settle and a menu with the rest. They do the same as in T3. A snoozed chat leaves the map and comes back when its time is over, or when it needs you before that.

Pull at the edge or the corner of a chat to make it larger or smaller. A larger one shows more of its words and its results, two or three next to each other. Two clicks on the corner bring the normal size back. What is blown up can be pulled in the same way, and the next one opens in that size. Sizes stay in this browser.

At the top left the map always says how many chats wait for you, are ready and are working. A click on one shows only those, another click shows everybody again. "3 helpers" behind the name of a chat means that three agents work for it right now.

At the bottom right is how much of your plans is used: one line for each plan, with the limit you will run into first. Point at it for all limits and when they start again. From 90% on it turns orange. The Columns show the same in their header, Settings shows it on every screen. The numbers come from T3. While the board is in front of you, it asks T3 to look again every ten minutes.

Pinned chats always stay on the map. Their left edge has the full colour of the project, and a row at the top right keeps them in reach however the map is moved.

Colour means two things there and nothing else: its hue is the project, and orange waits for you. Your own ideas have no colour, only an outline. Full, moving colour means that somebody works: it runs from the name of the project through the tubes to that chat.

Everything is as large as the window allows. Chats you have read stay as small bubbles for a day after something last happened in them, whether you read them here or in T3. After that they count as quiet; click the name of the project to see them. Settle takes a chat off the map right away. A project without active chats is only its name. Colours are changed in Settings, by clicking a project's icon.

**Who leads.** One chat is the conductor and always stands in the middle, as the only circle. Until you choose one, it is the chat with "Orchestrator" or "Conductor" in its title; "Make it the conductor" in the menu of any chat changes that. Around it are five topics, all equal: Tech, Design, Money, Marketing and Ideas. The projects with their chats stand left and right of them. Whoever leads has no hue, because colour belongs to the projects.

When a chat hands work to another one, a line of light runs through the tubes to the chat that gets it and closes around it once. If the conductor hands it over or gets a result back, the figure in the middle does it. For as long as somebody is on work that came from the conductor, straight or through another chat, the colour and a thin line of sand keep running from the middle through the project to that chat. Work you gave out yourself begins at the project. Nothing moves without a real message, and in a window you were not looking at it waits until you are back (up to 10 minutes), just as it does while you have a chat open. With "reduce motion" switched on in your system only the closing line is left.

**Sand.** The conductor is fine sand on a sounding plate. Every thought is a tone, and every tone draws a new figure. Work leaves it as a stream of sand, a result comes back in the colour of its project, and when it needs you all of it lies in one orange circle. After a minute without work it stands still until you move the mouse or something happens.

**Naughty mode**, the switch at the bottom left, turns the sand into a cartoon P. Diddy: a white suit in dark mode, a black one in light mode. It is a joke, drawn from plain shapes, and has nothing to do with the real person. Above the switch you choose the music, and he dances to it while lights in the colours of your projects flash on the beat: a beat the board makes itself, a song from your device, or whatever plays around you, such as your phone on the table ("Listen"). A small line then says whether the microphone hears anything and when he has the beat, which takes about five seconds. The song stays in your browser, and the microphone is only listened to for loudness, nothing is recorded or sent. Music starts only when you click it, stops when you leave the Studio, and is off after a reload. When the conductor needs you, he stops dancing and asks. The choice is kept in the browser. With "reduce motion" he neither dances nor flashes.

**The lists of the topics.** Every topic has a list, with or without a chat behind it: `~/conductor/lists/<topic>.md`, one line for each thing. `examples/conductor` in this repository is a set to begin with, `RULES.md` in it describes the format: `cp -r examples/conductor ~/conductor`. The chats keep these files, the board only reads them and never writes in that folder. On the map a topic shows how many things are open, and an orange dot if one of them waits for you. A click opens the whole list: what waits for you first, then what is open and what is being done, later after that, and what is done folded away. A chat that is linked in a line opens with a click. If the topic has a chat, you get the chat with the list next to it. A new line shows up within a few seconds.

Above the conductor stands **For you**: everything from the five lists and from `lists/decisions.md` that needs you, which means that it is open or being done and its `needs:` begins with "owner". Things with a day come first, then the newest, five at most; a click shows all of them. A line that is written in another way is shown as plain text, and a list that is missing says so.

"+" on a topic starts a real chat, or gives the topic to a chat you already have. Its first message is the text of `~/conductor/prompts/<topic>.md`, read at that moment, and you can change it before you send it. If the file is missing the window says so and fills in nothing. Topic chats think with you and keep their list; only the conductor starts work in projects. Which chat has which topic is only known to the board: in T3 these chats stay in the project they are in.

## Your devices

T3 can link this server to your other machines. The board asks T3 which ones there are each time, so one you link later is here by itself, with its chats. There is nothing to switch on. "Show the chats of your other devices" in the settings switches them off.

**The corner.** At the bottom right of the Studio a small line says how many devices are connected, one dot for each: full is connected, hollow is not. A click lets it grow up into the list. Every device is drawn with its open chats on it, in the colours of their projects, orange for those that wait for you, breathing for those that work. Click a device for how busy its processor and memory are and how much room its disk has, through what T3 reaches it (T3 Connect, Tailscale, your own network or a tunnel), how long the link lasts, and "Show only its chats". Of one that is not connected it says what brings it back. Esc or a click anywhere else closes it. On a phone it is in the same corner, and the settings have the list too.

**To add one.** On the new device switch on T3 Connect in T3 Code, under Settings, Sharing & access (a Tailscale address works too), then tell any chat in T3 "link my Mac mini". T3 asks you in a card. A link through a tunnel, with an address that starts with 127.0.0.1, only works while somebody keeps that tunnel open.

- The board reads there and changes nothing. T3 gives the list of chats only to its tools, so the board has a second sign-in that can only read: "First Brain: other machines" in T3, under Settings, Sharing & access. It is made when there is another machine or when you open the list. How the devices are connected it asks the `t3` command on this server; the addresses stay there, the page only gets what kind they are.
- A project that is on two machines is one bubble: the same repository first, then the same title. When two projects only might be the same, they stay two. A project that is on no other machine is here as long as a chat in it is open.
- A chat of another machine has a small mark with the name of its machine. You read it here and answer it in the T3 app; the button opens the right chat on the right machine. It can not be pinned, snoozed, settled or filed from here, and carries no notes. What was made over there lies over there, so only links are shown as results.
- While the board is open it looks there every 15 seconds, otherwise every 3 minutes. A machine that does not answer twice is taken to be asleep: its chats stay, grey, with the time it was last seen. They also stay when the board is restarted meanwhile. Of a machine that never answered the board there is only its name.
- "Mark as seen" on such a chat is kept here. What you read over there counts here too.
- A pin set over there counts while something happened in the chat within a week.
- A link ends after 30 days. In the last week the device says so. Link the machine again in T3.

| Key | What it does |
| --- | --- |
| A | answer the open questions |
| J, K | next and previous question |
| Enter in an empty reply box | skip this question |
| R | reply to the open chat |
| N | new idea |
| 0, +, - | 100%, larger, smaller (also Ctrl or Cmd with the wheel) |
| Esc | close or stop |

## Open it

The link has a secret part. This prints it:

    npm run link

It only answers on this machine, at port 4747. T3's Browser panel, T3's port forwarding or an SSH tunnel (`ssh -L 4747:localhost:4747 you@server`) brings it to another computer. After the first time, the browser remembers the secret and `http://localhost:4747` is enough.

## Keep it running

On Linux it can run as a service of your user and start with the machine. `first-brain.service` expects the folder `~/first-brain`; change the two paths in it if yours is another one.

    systemctl --user enable --now ~/first-brain/first-brain.service
    systemctl --user status first-brain          # is it running
    systemctl --user restart first-brain         # after an update
    journalctl --user -u first-brain -n 50       # what it said
    systemctl --user disable --now first-brain   # switch it off

To remove it for good, switch it off and delete the folder. T3 Code and your chats stay as they are.

## Settings

All of them are environment variables, and none is needed.

| Name | What it does |
| --- | --- |
| `FIRST_BRAIN_PORT` | another port than 4747 |
| `FIRST_BRAIN_DATA` | where it keeps its own things, otherwise `data/` in its folder |
| `FIRST_BRAIN_CONDUCTOR` | another folder for the lists than `~/conductor` |
| `FIRST_BRAIN_T3_HOME` | where T3 Code keeps its things, otherwise `~/.t3` |
| `FIRST_BRAIN_T3_BIN` | the `t3` command, if it is not found |
| `FIRST_BRAIN_CHROME` | a Chrome or chrome-headless-shell that makes the small pictures of pages |
| `FIRST_BRAIN_FFMPEG` | the ffmpeg that makes pictures small. It is found by itself; empty means do without |

## What goes to T3 and what stays here

| You do this | Where it goes |
| --- | --- |
| Pin, Snooze, Settle, Mark as seen, Reply, New chat, Send notes | T3 Code, as if you did it there |
| Send on an idea | T3 Code: one new chat, or a message to each tied chat |
| Start it (a chat for a topic) | T3 Code: one new chat |
| Mark as seen on a chat of another machine | `data/machines.json` here |
| Folders, notes and ideas you have not sent, ties, which chat has which topic, colours, order and look | `data/board.json` here |

Opening a finished chat and leaving it again marks it as seen in T3, as T3 does itself. Going past it with J or K counts as leaving it. A chat that needs you stays until you answer it, press "Mark as seen", snooze it or settle it.

`data/` also holds what the board read from the chats (`index.json`), what it saw last on other machines (`machines.json`, emptied when you switch them off), small pictures (`cache/`, up to about 200 MB), the secret (`key`) and the id of its T3 session. Back up `data/board.json` if the notes matter to you. The last good copy is next to it as `board.json.bak`.

## Safety

- The board listens on 127.0.0.1 only and needs the secret from the link.
- It signs in to T3 with its own session named "First Brain" (read chats, send messages), renews it twice a day and signs out when it stops.
- For the chats of other machines it has a second sign-in, "First Brain: other machines". It can read the chats of this server and of every machine linked to it, and change nothing. It lives in memory, is never written down, and is signed out when the board stops or you switch the machines off. T3 shows it under Settings, Sharing & access, where you can take it back.
- Pages made by agents run in a sealed frame. They cannot see the board or act for you. Pictures of them are made with the network switched off.
- T3's own screen comes through the board's address (`lib/door.mjs`), only for browsers that have the secret, and only the board may show it. T3 still asks for its own sign-in. A browser that has signed in there can do everything your T3 app can, terminals included, until you take it back in T3 under Settings, Connections.
- Anyone who has the link and can reach this machine's ports can read and message your chats. Treat the link like a password. To get a new one, delete `data/key` and restart.

## How it is built

Node 22 without a build step. `server.mjs` starts everything.

| File | What it does |
| --- | --- |
| `lib/t3.mjs` | signs in to T3, listens to its live channel, sends commands |
| `lib/machines.mjs` | the other machines: which there are, their chats, whether they answer, and which projects belong together |
| `lib/reader.mjs` | the second sign-in that can only read |
| `lib/board.mjs` | decides what state a chat is in and when to read it, tells every open page what changed |
| `lib/results.mjs` | finds results, their captions and the open question in a chat |
| `lib/media.mjs`, `lib/pdf.mjs` | small pictures of images, videos, PDFs and pages (ffmpeg, PDFium, T3's own small Chrome) |
| `lib/pixels.mjs` | the same without ffmpeg: how large a picture is, and writing a PNG |
| `lib/lists.mjs` | reads the lists and first messages of the topics, and never writes there. `FIRST_BRAIN_CONDUCTOR` names another folder |
| `lib/places.mjs` | which place each chat has in its project |
| `lib/compose.mjs` | turns notes and a choice, or an idea and its chats, into one message |
| `lib/store.mjs` | everything in `data/board.json` |
| `lib/http.mjs` | the web server and who may do what |
| `lib/door.mjs` | hands T3's own screen through for the T3 view |
| `lib/frame.js` | runs inside shown pages, so notes know the words under a click |
| `public/js/` | the page: `data.js` holds the state, `columns.js`, `bubbles.js` (the studio) and `review.js` are the views, `studio.js` is who leads, `lists.js` sorts what the lists say and `topics.js` shows it, `sand.js` is the conductor, `stage.js` what it stands on, `naughty.js` the switch for the naughty mode, `diddy.js` who comes out of the sand, `music.js` plays or listens and `beats.js` finds the beat in it, `flow.js` works out where the bubbles go and who makes room, `motion.js` moves them, `tubes.js` paints the tubes and the colour in them, `machines.js` is the mark, the question and the switch for other machines, `pop.js` is what a bubble shows when it is blown up, `room.js` is one chat, large, `talk.js` the conversation and the box to write, `t3.js` is the T3 view, `ideas.js` is what you think and send |

T3 speaks "protocol 2" today. If a T3 update changes that, the board says so at the top and stops, instead of guessing.

## Tests

    npm test

They start the real board against a stand-in T3 (`test/fake-t3.mjs`) with made-up chats, so they never touch real ones. The tests of the page need the small Chrome that T3 Code installs, or one named in `FIRST_BRAIN_CHROME`; without it they are skipped. `npm run demo` shows the same stand-in with a busy week in it.
