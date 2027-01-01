// The switch for the naughty mode at the bottom left of the studio, and the music he dances to. What it does to the sand is in
// diddy.js, where the music comes from in music.js.
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { Icon } from './bits.js';
import { keep, set, ui } from './data.js';
import { hearing, hush, listen, playBeat, playSong, ready } from './music.js';

/** How much room the conductor needs above itself on a phone: somebody may look out of it. */
export const above = () => (ui.naughty ? 50 : 16);

const HEARS = {
  start: () => 'Listening',
  dead: () => 'No sound from the microphone. Allow it for this browser in the settings of your computer.',
  quiet: (mic) => `Play something near ${mic || 'the microphone'}`,
  sound: () => 'Looking for the beat',
  music: () => 'Got the beat',
};
/** What the microphone hears right now, so that you see whether it hears anything at all. */
function Hears({ mic }) {
  const bar = useRef();
  const [is, setIs] = useState('start');
  useEffect(() => {
    let was = ['start', 0];
    const look = setInterval(() => {
      const now = hearing();
      if (!now || !bar.current) return;
      bar.current.style.transform = `scaleX(${now.level.toFixed(3)})`;
      // Words that change all the time cannot be read.
      if (now.is !== was[0] && performance.now() - was[1] > (now.is === 'music' ? 0 : 1200)) { was = [now.is, performance.now()]; setIs(now.is); }
    }, 80);
    return () => clearInterval(look);
  }, []);
  return html`<p class="hears ${is}" role="status"><i><b ref=${bar}></b></i><span>${HEARS[is](mic)}</span></p>`;
}

export function Naughty() {
  const file = useRef();
  // Where you cannot see him, nothing plays.
  useEffect(() => {
    const soon = ui.naughty && setTimeout(ready, 4000);
    return () => { clearTimeout(soon); hush(); };
  }, []);
  const turn = () => {
    if (ui.naughty) hush();
    else ready();
    keep('naughty', !ui.naughty);
    set({ naughty: !ui.naughty });
  };
  const from = ui.music?.from ?? null;
  const SOUNDS = [
    [null, 'Off', 'No music', hush],
    ['beat', 'Beat', 'A beat made by the board', playBeat],
    ['song', from === 'song' ? ui.music.name : 'My song', 'A song from this device. It stays here.', () => file.current.click()],
    ['room', 'Listen', 'He dances to whatever plays around you. Needs the microphone, nothing is recorded.', listen],
  ];
  const picked = (e) => {
    const [one] = e.target.files;
    e.target.value = '';
    if (one) playSong(one);
  };
  return html`<section class="naughty" aria-label="Naughty mode">
    ${ui.naughty && from === 'room' ? html`<${Hears} mic=${ui.music.name} />` : null}
    ${ui.naughty ? html`<div class="sounds" role="group" aria-label="Music"><${Icon} name="sound" size="15" />${SOUNDS.map(([id, name, title, go]) => html`<button type="button" key=${id} aria-pressed=${id === from} title=${title} onClick=${go}><span>${name}</span></button>`)}<input ref=${file} type="file" accept="audio/*" hidden onChange=${picked} /></div>` : null}
    <button type="button" class="wild" role="switch" aria-checked=${ui.naughty} aria-label="Naughty mode" onClick=${turn}><span>Naughty<b> mode</b></span><i class="switch" aria-checked=${ui.naughty}></i></button>
  </section>`;
}
