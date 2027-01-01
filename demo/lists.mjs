// The lists of the five topics for the demo, with days around today.
import fs from 'node:fs';
import path from 'node:path';

const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const LISTS = () => ({
  tech: `# Tech
- [open] fernway | Renew the certificate of the recipe server | needs: owner, one click in the hosting account | by: ${day(2)} | ${day(-2)}, from the weekly check
- [open] HarborClub | Move the nightly backup to the second disk | needs: nobody | by: - | ${day(-3)}, from the harbour chat
- [open] general | Try the new search tool on one project first | needs: nobody | by: - | ${day(-4)}, your idea
- [doing] Tern OS | Cut the time a page takes to open in half | needs: nobody | by: ${day(10)} | ${day(-5)}, from you
- [later] northlight | Look at cheaper storage for the photos | needs: nobody | by: - | ${day(-12)}, from the cost check
- [done ${day(-1)}] fernway | Turned on two-step sign in for everybody | needs: nobody | by: - | ${day(-9)}, from you
`,
  money: `# Money
- [open] HarborClub | Say yes or no to the yearly plan, it saves a fifth | needs: owner | by: ${day(1)} | ${day(-2)}, from you
- [open] Tern OS | Send the bill to the rowing club | needs: nobody | by: - | ${day(-1)}, from the Conductor
- [open] fernway | Compare three price pages of others | needs: nobody | by: - | ${day(-3)}, from you
`,
  design: `# Design
- [open] fernway | Choose one of the two start pages | needs: owner | by: today | ${day(0)}, from the website chat
- [open] northlight | One set of icons for app and site | needs: nobody | by: - | ${day(-2)}, from you
`,
  marketing: `# Marketing
- [open] HarborClub | Short film of the scanner at work | needs: nobody | by: - | ${day(-2)}, from you
- [open] northlight | Write to ten small clubs | needs: nobody | by: - | ${day(-3)}, from you
- [open] general | Which two channels are worth it this year | needs: nobody | by: - | ${day(-4)}, from you
`,
  ideas: `# Ideas
- [open] fernway | A week of dinners from what is already in the fridge | needs: nobody | by: - | ${day(-1)}, from you
`,
  decisions: '# Decisions\n',
});

export function writeLists(dir, prompts) {
  fs.mkdirSync(path.join(dir, 'lists'), { recursive: true });
  for (const [name, text] of Object.entries(LISTS())) fs.writeFileSync(path.join(dir, 'lists', `${name}.md`), text);
  fs.cpSync(prompts, path.join(dir, 'prompts'), { recursive: true });
  return dir;
}
