# How the lists work

Every topic has one file in `lists/`: `tech.md`, `design.md`, `money.md`, `marketing.md`, `ideas.md`. What belongs to no topic goes to `decisions.md`. The chats keep these files. The board only reads them.

One line for each thing:

    - [open] Project | what it is | needs: owner | by: 27 Jan | 2 Jan, from you

- **State**: `[open]`, `[doing]`, `[later]` or `[done 2 Jan]`. A link to the chat that works on it can stand behind it: `[doing](t3-thread://v2/<environment>/<thread>)`.
- **Project**: its name in T3 Code, or `general`.
- **needs**: who has to act. `owner` means you, and a short reason may follow: `needs: owner, one click in the hosting account`. Everything that needs the owner also stands above the conductor, under "For you". Otherwise `nobody`, or a name.
- **by**: a day, or `-`.
- Last: when it was written down, and where it came from.

A line in another form is shown as plain text, so nothing gets lost.

Only the conductor starts work in projects. The topic chats think with you and keep their list.
