# Changelog

Releases are the tags `threaded/vX.Y.Z` of https://github.com/nfour/bb-plugins.

## 0.1.2 (2026-12-03)

- Recent order, row ages and Activity Fade now use BB's own record of when each thread last changed status. Opening a thread still doesn't count as activity. Page loads do less work, and the plugin no longer keeps its own copy of these times.

## 0.1.1 (2026-12-03)

- Needs BB 0.51 or later.
- Clicking a message in a hover card or a notification opens the thread at that message instead of at its end.

## 0.1.0 (2026-11-30)

- First version of Threaded, built to be the most feature rich, most performant and most configurable sidebar for BB: a thread list by project, with Pinned, Active and Settled sections per project, Super Pins above every project, a Needs You section, and child threads nested under their parents.
- Folders: your own sections in a project, with a name and an icon, filled by dragging or with Send to Folder.
- A pinned child comes first under its parent and can stay listed while the parent is folded.
- A finished turn you have not seen marks the thread unread. A child thread is marked only when you were the last to prompt it.
- Drag and drop to reorder, pin, settle, file, super-pin and nest, with a switch for each.
- Hover cards for threads and projects, with messages, details, actions and a small composer; a card can float on top.
- Search, a notifications box, open ports, and Continue after a provider rate limit.
- Optional rules to settle merged or quiet threads and fold settled projects, and Clean On Settle; all off to start with.
- A settings panel with a find box, live preview, and Behavior and Layout boxes on every tab.
