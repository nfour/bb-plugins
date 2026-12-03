# Changelog

Releases are the tags `pinned-turns/vX.Y.Z` of https://github.com/nfour/bb-plugins.

## 0.1.9 (2026-12-03)

- Needs BB 0.51 or later.
- Jumping to a message is now instant: BB highlights it and loads older history by itself, instead of an eased scroll. The address gains `#msg=N` as BB's own message links do; Back works as before.
- The turn counter now counts from BB's own list of the thread's messages, and shows once BB has read the whole thread.
- Plugin settings in the menu opens BB's settings page for the plugin directly.

## 0.1.8 (2026-12-01)

- Restores the plugin's category and search tags in the marketplace. Nothing else changed.

## 0.1.7 (2026-11-20)

- Needs bb 0.50 or later. The bar now sits in bb's own slot at the top of the thread.
- Works with how bb 0.50 sends thread updates; before, a reply's title or status could lag behind.
- The bar appears even when a thread's first messages take a while to load; before, it could give up and never show.
- A pane that was in the background reads the thread again when you come back to it.

## 0.1.6 (2026-11-15)

- Nothing changes on screen: the agent skill now explains how the plugin reads a thread, and the settings are kept in one list.

## 0.1.5 (2026-11-12)

- Every pane of a split workspace has its own bar; before, only the focused pane had one.
- The bar can show only the message or only the reply: Message and reply, Message only, Reply only in the Pinned turns submenu.
- Less work on long threads: an update re-reads only the messages that changed (a 2,000-row thread went from 36 ms to 1 ms an update), and nothing polls on a timer any more.
- Nothing is checked while the browser tab is in the background.

## 0.1.4 (2026-11-11)

- Lighter on BB's styling: the plugin no longer adds page-wide CSS rules. Earlier releases added nine, made from ordinary words in its own code and docs, which BB matched against every element on the page whenever it restyled. Nothing changes in how the bar looks or works.

## 0.1.3 (2026-11-11)

- Much lighter on a working thread. While a turn works, the bar fetches only what changed in the timeline, usually about 1 KB, instead of the whole newest page (70 to 80 KB) each time. It still fetches the whole page now and then, at most once a minute.
- Nothing is fetched while the bar is off the page or the tab is in the background. It catches up once when you come back. The turn counter follows the same rule.

## 0.1.2 (2026-10-29)

- Requires BB 0.48 or later.
- Clicking the latest message from the bottom of a thread jumps to it again. BB 0.48's scroll keeper pulled the jump back to the bottom halfway.
- The options moved from the header button, which BB 0.48 retired, to a **Pinned turns** submenu in the thread's actions menu.

## 0.1.1 (2026-10-29)

- Light theme: the reply half is now lighter than the message half, as in the dark theme. It was the other way round.

## 0.1.0 (2026-10-29)

- First release.
