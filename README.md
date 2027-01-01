<h1 align="center">First Brain</h1>

<p align="center"><strong>Every project, chat and result of T3 Code in one picture.</strong><br>
You see who works, who is done and who waits for you, and answer right there.</p>

<p align="center"><sub>An unofficial board for <a href="https://github.com/pingdotgg/t3code">T3 Code</a>. Not made by, affiliated with or endorsed by T3 Tools, Inc.</sub></p>

![The Studio: one chat in the middle hands out work, four projects and their chats around it](docs/studio.webp)

I run thirty AI chats in several projects at once. In a list I kept losing track of which one needed me. So I built a board where I can see all of them.

## Try it in a minute

No T3 Code needed. This opens the board with made-up chats that work, finish and ask:

```sh
git clone https://github.com/tavjot/first-brain
cd first-brain
npm install
npm run demo
```

## Use it with your chats

You need [T3 Code](https://t3.codes) with its `t3` command (the desktop app sets it up too) and Node 22 or newer. Run this on the machine where T3 Code runs:

```sh
npm start        # starts the board
npm run link     # prints your link, in a second terminal
```

The link has a secret part, so treat it like a password. The board signs in to T3 Code by itself and changes nothing in it. What you answer, pin or settle happens in T3 Code, as if you did it there.

If ffmpeg is installed, the board uses it to make pictures small. Without it everything still works, only videos have no preview picture.

Developed on Linux, where it runs all day. The tests also run on macOS. Windows only through WSL, and nobody has tried that yet.

## What it does

**Studio.** One chat leads and stands in the middle. Your projects flow away from it, each in its own colour. When the chat in the middle hands out work, you see it run to whoever gets it.

**Answer in a row.** Everything that waits for you lights up orange. Press `A` and go through the questions one after the other.

**Compare results.** Pages, pictures, PDFs and tables that your agents made, side by side. Click a spot, write a note, choose one, send it all as one message.

**Your devices.** Chats from every machine linked in T3 Code are on the same board. A small line in the corner says what is connected.

![The list of devices, with the chats that run on each](docs/devices.webp)

**Topics.** Tech, Design, Money, Marketing and Ideas each keep a list. What needs you stands on top, under "For you".

**Columns**, if you like columns. And **T3**, the default view, one click away.

**Naughty mode.** One switch. Turn the sound on.

Everything else is in [the guide](docs/guide.md).

## Who can see what

- The board listens on your own machine only (127.0.0.1) and needs the secret from its link.
- It sends nothing to anybody: no account, no analytics, no outside service.
- Pages your agents made are shown in a sealed frame. They can't see the board or act for you.

More in [Safety](docs/guide.md#safety).

## Good to know

- T3 Code changes quickly. The board speaks its "protocol 2". If an update changes that, the board says so and stops instead of guessing.
- It is a personal project that I use every day and build in public. Bugs and ideas are welcome in the [issues](https://github.com/tavjot/first-brain/issues).

## License

[MIT](LICENSE). What others made and is included here is listed in [THIRD_PARTY.md](THIRD_PARTY.md). "T3 Code" and "T3 Connect" are marks of T3 Tools, Inc. and are only used here to say what the board works with. The figure in the naughty mode is a cartoon made for fun. It has no connection to the real person.
