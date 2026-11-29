# Threaded

A thread list for BB that stays fast with hundreds of threads. Threaded replaces BB's sidebar list (choose it in BB's settings as the thread list) and lays your threads out by project, each project with its own sections, and keeps the threads that need you at the top.

## The ideas

- **Projects and sections.** Each project lists its threads in sections: **Pinned** (BB's own pin), **Active**, and **Settled**. You can turn sections off, reorder them, and give any project its own set (Settings › Projects).
- **Settled.** Threaded's place for threads you are done with for now. Settle a thread from its row, its hover card or its menu; it moves to the project's Settled section and comes back to Active by itself when it asks for you or starts working again. Nothing is archived or deleted.
- **Folders.** Your own sections, per project, each with a name and an icon. Make them in Settings › Projects; send a thread to one by dragging it or with **Send to Folder** in its menu or hover card. Children follow their parent.
- **Super Pins.** A star that lifts a thread into a **Super Pins** section above every project. It keeps a greyed row in its project, and clicking that row goes to the super-pinned one.
- **Needs You.** Threads waiting on your answer, or failed and unread, listed above everything else.
- **Children.** A thread's child threads nest under it with guide lines. Fold a parent and its busy children (working, asking, failed) still show under it. A pinned child comes first and stays listed while the parent is folded.
- **Finished.** A thread whose turn ended after you last looked is marked unread, child threads included, until you open it. Threads you have never opened are not marked.
- **Drag and drop.** Reorder, pin, settle, file, super-pin or nest by dragging. A green dashed frame takes the drop and a red one refuses it, and each kind of drop has its own switch.

## Also in the box

- A **hover card** for each thread and project: its latest messages, model and context, changes and pull requests, the thread's children, actions, and a small composer. Pin a card with **Float** to keep it on top while you work elsewhere.
- **Search** and a **notifications** box at either end of the list.
- **Open ports** each thread has listening (macOS and Linux), with a way to stop them.
- **Rate limits:** a thread stopped by a provider limit shows when it resets, and can send "Continue" then by itself.
- Optional **rules**: settle a thread when its pull request merges, settle threads quiet for some days, fold projects whose threads are all settled. All off until you turn them on.
- **Clean On Settle** (off by default): settling a thread by hand closes its terminals and stops the dev servers it started.

## Settings

Open them from any thread's menu (**Threaded settings**) or from BB's settings page. The panel has a find box, a tab per part of the list, and on each tab a **Behavior** box (what Threaded does) and a **Layout** box (how it looks). Changes show as you make them. Your settings, folds, order and Super Pins are kept by the plugin and follow you to every window.

## Speed

Threaded draws only the rows on screen, a status change redraws only that thread's row, and switching threads redraws almost nothing. Nothing runs while the list is idle except one check a day for the rules; port scans and rules run after threads finish turns, spaced out.
