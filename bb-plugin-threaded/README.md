# Threaded

Threaded is built to be the most feature rich, most performant and most configurable sidebar for BB.

- **Configure it to your taste.** 125 settings: nearly everything it shows or does has an option, with a live preview and a find box to reach it.
- **Fast on purpose.** It is built to outperform the sidebars that came before it, and it stays quick with hundreds of threads.
- **New ways to work from the sidebar.** Hover cards, rich previews, replies without leaving the page you are on, and cards that float on top.

Choose Threaded as the thread list in BB's settings after installing it.

![The list in the dark theme, with a thread's hover card beside it](screenshots/card-dark.png)

![The same in the light theme](screenshots/card-light.png)

![The settings panel](screenshots/settings.png)

## How your threads are laid out

- **Projects and sections.** Each project lists its threads in sections: **Pinned** (BB's own pin), **Active**, and **Settled**. You can turn sections off, reorder them, and give any project its own set (Settings › Projects).
- **Settled.** Threaded's place for threads you are done with for now. Settle a thread from its row, its hover card or its menu; it moves to the project's Settled section and comes back to Active by itself when it asks for you or starts working again. Nothing is archived or deleted.
- **Folders.** Your own sections, per project, each with a name and an icon. Make them in Settings › Projects; send a thread to one by dragging it or with **Send to Folder** in its menu or hover card. Children follow their parent.
- **Super Pins.** A star that lifts a thread into a **Super Pins** section above every project. It keeps a greyed row in its project, and clicking that row goes to the super-pinned one.
- **Needs You.** Threads waiting on your answer, or failed and unread, listed above everything else.
- **Children.** A thread's child threads nest under it with guide lines. Fold a parent and its busy children (working, asking, failed) still show under it. A pinned child comes first and stays listed while the parent is folded.
- **Finished.** A thread whose turn ended after you last looked is marked unread until you open it. A child thread is marked only when you were the last to prompt it. Threads you have never opened are not marked.
- **Drag and drop.** Reorder, pin, settle, file, super-pin or nest by dragging. A green dashed frame takes the drop and a red one refuses it, and each kind of drop has its own switch.

## See and do more from the sidebar

- **Hover cards.** Rest on a thread for its latest messages, model, context, changes, pull requests, actions and a small composer to reply from. Rest on a project for its own threads. Rest on a thread inside a card for that one's card.
- **Rich previews.** Rest on a message in a card to read all of it, formatted as it is in the thread. Click it to jump there.
- **Floating cards.** **Float** keeps a card on top while you work elsewhere. Drag it anywhere, keep several, and follow or answer threads from them.
- **Live status.** Working threads light the path up to their project, and a folded group still shows the most urgent status inside it.
- **Search** and a **notifications** box at either end of the list.
- **Open ports** each thread has listening (macOS and Linux), with a way to stop them.
- **Rate limits:** a thread stopped by a provider limit shows when it resets, and can send "Continue" then by itself.
- Optional **rules**: settle a thread when its pull request merges, settle threads quiet for some days, fold projects whose threads are all settled. All off until you turn them on.
- **Clean On Settle** (off by default): settling a thread by hand closes its terminals and stops the dev servers it started.

## Configure anything

Open the settings from the button beside the search box, any thread's menu (**Threaded settings**) or BB's settings page. Each tab has a **Behavior** box (what Threaded does) and a **Layout** box (how it looks), and changes show as you make them:

- text, colours, row height, indent and guide lines
- the working spinner, and how working lines phase: style, speed and strength
- what a hover card shows, in which order, and which actions it has
- sections, folders, icons and colours for each project
- which kinds of drag and drop are allowed

Your settings, folds, order and Super Pins are kept by the plugin and follow you to every window.

## Fast on purpose

- Only the rows on screen are drawn.
- A status change redraws that thread's row, not the list.
- Switching threads redraws almost nothing.
- Nothing polls while the list is idle: ages wake once for the next label to change, and the rules get one check a day. Port scans and rules run after threads finish turns, spaced out.

How much React redraws, measured with the same threads in BB 0.50.1 on 30 November 2026:

| Component renders | Threaded | BB's built-in list | BB Sidebar 0.3.17 |
| --- | --- | --- | --- |
| Opening BB | about 550 | 10,360 | 5,760 |
| Switching threads (median of 12) | 2 | 631 | 945 |
| Thread rows drawn meanwhile | 28 | 37 | 5 |

Counted in one headless browser on one machine, each list with the settings and folds it had there. BB Sidebar's page ran against a stand-in for its backend, filled from its saved data. The first switches after opening cost more: up to 27, 1,197 and 1,906 in that order.

## What's next

More is coming. [Send an idea or report a bug](https://github.com/nfour/bb-plugins/issues).
