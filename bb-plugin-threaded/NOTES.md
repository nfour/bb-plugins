# Threaded: working notes

Not released yet (Local only until 2026-11-25, when the user chose to prepare it for release): no tag, version bump or index entry until the user asks. The full plan and every decision live in the owner thread's `PLAN.md`.

## Where things are

- `src/shared.ts`: import-free. `SETTINGS`, the saved state's type, the realtime channel, fold keys. A setting is added when the feature reading it is built.
- `src/saved.ts`: pure. Reads saved (untrusted) values, merges a fold.
- `src/schema.ts`: a few lines of Standard Schema, so the backend carries no validation library. Backend only.
- `src/store.ts`: the one store, outside React. `ingest` compares threads by identity and wakes only the changed ids; the layout version moves only when `movesLayout` says a change can move a row.
- `src/List.tsx`: the list slot. The only component that reads `experimental_useSidebarThreads`.
- `src/layout.ts`: pure. The flat item list, `sectionOf` (the wake rule) and `placedIn` (a section switched off).
- `src/actions.ts`: Super Pin and Settle in bb's thread menus, offered only while this list is mounted.
- `src/window.ts`: pure. Which items are mounted; the range can be one render behind a shorter list, so `segments` clamps it.
- `src/Panel.tsx`: the settings shell (open state, drag, rail, find box), floating from a thread action and as the settings page section. Its parts: `src/panelControls.tsx` (switches, sliders, segments, colour and font pickers, help notes, group reset), `src/panelPages.tsx` (each group's own controls, picked in `GroupBody`), `src/ProjectsEditor.tsx` (default sections and each project's colour, sections, name, removal). Sliders write the list's custom properties while dragged and save on release. The key `__all` in `projects.sections` is what every project follows until it has its own.
- `server.ts`: settings, key-value rows, one realtime channel. Read-merge-writes go through `serial`, so two folds at once cannot lose one.

- `src/limits.ts`, `src/limitsServer.ts`: pure limit detection, and the backend's map of stopped threads with their scheduled Continue. Event driven, one scan at start.
- `src/portScan.ts`, `src/portsHost.ts`, `src/portsServer.ts`: pure parsing; the host entry (`lsof`, `/proc`, docker); the backend's snapshot. A scan follows a thread event, a list opening or Look Again, never a clock, so a server started by hand shows after the next of those.
- `src/clean.ts`, `src/cleanServer.ts`: what a settle by hand closes. Rules and the import write `settled` themselves, so they never clean. Each step rereads the thread first. A terminal with typed input stays; only ports carrying this thread's `BB_THREAD_ID` are stopped, and not while another thread is working in the same checkout. Agent tools that inherit the marker (`isAgentTool`) are never listed or stopped.
- Needs You: derived in `buildLayout` from bb's fields, no saved state. Its rows are links (`needsRow`), so a thread keeps one shortcut anchor.

- `src/panelLayout.ts`: which tab and group holds each setting (a test keeps every setting in exactly one place) and what the find box matches. `src/Panel.tsx` and `src/panelPages.tsx` draw it.
- `src/messageFeed.ts`: keeps a card's messages current. Each thread change asks for a read: 700 ms after the last, 3 s at most during a stream, and one more 2 s after a burst, because bb can move a thread's time just before the event is readable. No timer while nothing changed. A waiting question comes from `system/interaction/lifecycle` (only an interaction's newest event counts) and shows only while bb says the thread has one pending.
- `src/hoverData.ts`, `src/hoverParts.tsx`: what an open card reads, and the small pieces it is drawn from. Pointer logic and `Card` stay in `src/Hover.tsx`.
- `src/ProjectMenu.tsx`: the right-click menu on a project title (Open Project, Remove From List, Threaded Settings). Its listeners exist only while it is open.

## Rules

- No utility words anywhere in this folder, docs included: `dist/app.css` must have 0 `:where([data-bb-plugin=` rules.
- No timers while idle, on the page or the backend.
- The page never polls. `state` is read once per mount; other windows' changes arrive on the channel.
- Pure modules import with the `.ts` extension, so `node --test` runs them.

`restsSettled` (`src/store.ts`) is the one test for settled: a woken thread has a record but does not rest, so every Settle control offers Settle.

## Busy children under a folded parent

`peekChildren` (default on) with `peekStatusesOff` (statuses left out, default none): a folded thread still lists each child whose `attentionKind` is picked, or that leads to one (`keepsShowing` in `buildLayout`). The parent's row keeps `folded: true`, so its chevron stays folded and unfolding shows the rest. While it is on, the store rebuilds the layout when a thread's `attentionKind` changes (`setPeek`). `peekProjects` (nested, default on) does the same for a folded project: only its own top-level threads that are busy or open are listed under its title, alone (no children, chevron folded) and without section headers; a busy or open child leaves the project fully folded. Folded sections stay fully closed (user, 2026-11-25) (marked `bare` with their section), in section order. Children follow the Active section's sort (`activeOrder(sort, saved.order[parentId])`); Manual uses each parent's saved order.

## Ages

A row only renders when its thread changes, so its "5m" / "3h" would go stale. Every age element carries `data-threaded-at`, and `src/ages.ts` keeps them current: one timeout set for the soonest label change (a minute for minutes, an hour for hours, a day for days), rewriting React's own text node in place (never `textContent`, which would leave React writing to a detached node). Nothing runs while the page is in the background or no age is on screen; thread changes, saved changes and `scrollend` re-read it. This is the list's one timer.

## Finished turns

BB marks a finished turn unread only when the thread's notification level is "all"; child threads default to "input-only" (questions only), so they never showed Unread after a turn. `src/finishedServer.ts` notes a turn's end on `thread.idle`, waits 3s for an open view to mark it read, and keeps it in kv `finished` if `lastReadAt` is still older. The page (`useFinished` in `src/List.tsx`) copies those threads with `isUnread`, `finished` and the unread indicator before the store ingests them (`markFinished` in `src/finished.ts`, one stable copy per bb object), so every row, pill and card treats them as unread; the word is Finished. Opening the thread clears it here at once, and anywhere else on the next `finished_list` (which rechecks `lastReadAt`). Setting `finishedUnread`, default on.

Finished While Away (`finishedAway`, nested, default on): BB marks an open thread read even in a background window, so the page also notes a thread going from working to idle while `document.hasFocus()` is false, on this page only, and drops those on the window's `focus` event.

## Never in a probe

With Clean On Settle on, settling a real thread closes its terminals and stops its processes. Probes must not settle a thread that has either.

Clicking a row opens the thread, and opening a thread marks it read in BB for every client. A probe that switches threads must only open threads that are already read.

Treat every write a probe triggers as saved, even a held request: settings, kept cards and folds have all reached the user's real state that way. Fake the state in the response and never press the control.

Do not click a fold header either. A held `fold` request in a probe did not stop the fold being saved to the real list (seen 2026-11-23, cause not found); drive folds through a faked `state` answer instead.

- A probe that moves a settings slider saves the user's real setting. Stop only after it has put the value back (a shortened panel probe left Row height at 40 on 2026-11-22; restored to 30).

## Checking it

Threaded is the user's live list since 2026-11-22, so a reload shows on their screen. A headless page still rewrites its own `/api/v1/preferences/ui` response from `bb-sidebar/inbox` to `threaded/list` in case the preference changes back. On automated pages only, `window.__threaded` is the store, for the budget probes.

## Render structure

`ThreadedList` (reads bb, feeds the store) > `Body` > `Interactions` (one menu, one split handle) > `Layout` (items) > `Windowed` (scroll range) > rows. Each boundary exists so a change stops there: a status change wakes one row, a thread switch two, a scroll only `Windowed` and the rows entering. The menu's trigger hands its handlers to its child, so that child must be a DOM element. React collects an event's handlers before dispatch, so a `disabled` set in a capture handler applies one click late.

A thread switch renders no row: `attachActivePaint` (`src/List.tsx`) moves `data-active` and `aria-current`, and a row reads the open thread only when it renders. The first draw waits for the saved state and settings (at most 1.2 s), because drawing before them mounted every row again.

Activity Fade (`src/fade.ts`): titles register with `fadePaint`, which writes `--threaded-age` only when a value changes, so a row never renders for it. A parent counts its children's activity and a project all of its threads'. Off, it runs nothing; on, one clock at a hundredth of the duration, stopped in a background tab.

A project title has its own hover card (`src/ProjectCard.tsx`, pure counts in `src/projectStats.ts`) on the same hover logic, keyed `project:<id>`: actions, activity, its colour and its own sections. It holds while its colour picker is open.

A hover card can be kept on screen (`src/PinnedCard.tsx`): an overlay with a title bar, one per thread or project, saved in kv key `pins` so a reload brings it back (not drawn on touch screens). Composer drafts stay in `sessionStorage`. Kept cards live in one `.threaded-pin-layer`; the saved order is back to front, and pressing, dragging or focusing a card raises it by z-index only (moving it in the page would reset its scroll). Dragging writes its style and renders nothing. A message click opens the thread at that message with `navigate.toThread(id, { messageSeq })` (bb 0.51; it replaced a history and popstate workaround); the card's composer sends through `thread_send`.

Card messages read every kind the timeline shows: people, the agent, other threads (`relay`, from `senderThreadId`), bb and automation notices, errors and stopped turns, questions and their answers; parts marked `agent-only` are left out. The card composer takes files by paste, drop or picker: `src/attachments.ts` keeps them per thread outside React, so a hover card can close during an upload; the picker input is created outside the card for the same reason. Uploads go through `sdk.projects.attachments.upload`, and `readSendAttachments` (`src/shared.ts`) checks them again on the backend.

The card's timeline shows `hoverMessageLines` of each message. Resting on one opens `src/MessageTip.tsx` (one host for the page, listening only while a card is open): BB's `Markdown` with the whole message, read on demand through `thread_message`, on the side of the card with room (`tipPlace`).

## Guide lines

`markGuides` (`src/layout.ts`) records per row which levels run past it; `derivePaint` (`src/guides.ts`) walks the list upward and marks the pieces on a working thread's path: the trunk runs to the lowest working child, a sibling it passes keeps a quiet elbow, a folded parent with work under it lights its own line. Both read the item list, so windowing cannot break a line. `GuideLines` subscribes to its own row key, so only rows whose paint string changed render. One background per row, no two pieces on one pixel. Live pieces read `--threaded-guide-live`, the place to animate them.

## Phasing

Every phasing animation is written as `var(--threaded-phase-<name>, threaded-phase-<name>) var(--threaded-phase-duration, 2.4s) var(--threaded-phase-timing, ease-in-out) infinite`, and the dim end as `var(--threaded-phase-low, 50%)`; those fallbacks are the defaults (Smooth, Strength 50%). `src/phaseLook.ts` turns the Animations settings (speed, strength, style, variant, glow) into those custom properties and two attributes on `<html>`, written only off their defaults, so hover and kept cards follow too. Heartbeat and Blink are their own keyframes (`threaded-phase-<name>-beat|blink`); Wave delays each row by `sibling-index()`, minus 400 whole cycles so every row is already moving, in a rule weighted past the ones that start the animation (their shorthand resets the delay). A new phasing animation must use the same three variables or the settings miss it. Animate All (`src/demo.ts`) shows the page's copy of every thread outside Settled as working for 10 s; nothing is written.

## Project colour

From Project Title (`titleColors`): an RGB colour seeded from the title, unique across projects; a clash steps round the wheel, and a colour the reader chose is not reused. Renaming a project changes its seeded colour.

## Drag

- Drop zones on a row (`rowZone` in `src/drop.ts`): on a drag the right half nests (between 15% and 85% of the row height), the left half places above or below by vertical half; Alt+arrow keeps the old quarters.
- While dragging, the item under the pointer carries `data-drop-target` = ok (green dashed edge: the drop would change something) or no (red: refused, or a note-only drop); the plain hover tint is off during a drag (`setAimed` in `src/drag.ts`).
- Drag switches (Sidebar › Drag and Drop, all on by default): `DRAG_KINDS`/`DRAG_SETTINGS` in `src/shared.ts`; `kindOf(effect, drop, context)` in `src/drop.ts` names each effect's kind (a parent effect is nest on a middle drop, children on an edge, unnest when null; an order owned by a thread id is a child order), and `resolveDrop` refuses a whole drop that needs a switched-off kind, so no ghost shows and Alt+arrow follows too. A thread never goes under itself or its descendants (`wouldLoop`); checked live 2026-11-26 on middle and both edges of a child and a grandchild.

`src/drop.ts` is pure: from the items and a pointer position to a list of effects, which the page applies at once where they are saved state and the backend's `move` RPC performs in order. `src/drag.ts` holds the pointer work and finds the item by hit test, because a stuck header sits over the row scrolled under it. Past the list's sides the drag ends and bb's split drag takes over. Real pin, pin-order and parent writes were only checked as the effects sent, with the request stubbed, so no real thread changed.

The dragged item is held by key, not index: the list can rebuild during a drag. A point over no row resolves to no drop.

## Capped sections and folds

- `src/flow.ts` (pure) is where items sit once long sections are capped: the outer list counts a capped section as one piece of the cap's height, and `CappedRun` (`src/Capped.tsx`) windows its rows on its own. A long child list is capped the same way, and a section's box can hold child boxes (`Cap.inner`, `subFlow`). Caps are worked out from the deepest list up: a parent gets a box only if its own rows, not counting those already boxed under it, exceed the cap.
- Both the list and capped boxes use Threaded's thin scrollbar (`CapThumb`), so no scrollbar takes width from the rows. bb's wrapper keeps an empty scrollbar lane; `Windowed` turns it off while mounted and puts it back on unmount.
- `src/foldMotion.ts` shrinks mounted rows and then commits the fold; opening commits first and grows them. Both respect reduced motion.
- The event name for a window size change is a utility word: it is split as `WINDOW_SIZE` in `src/List.tsx`.

## Sections

Pinned, Active, Settled. Off on Pinned or Active removes the header only: rows carry `bare` (`src/layout.ts`), come first under the project title, and drag, Alt+arrow and caps treat each bare list as its own. Off on Settled leaves the list. Working threads sit in Active.

## Hover card layout

`src/cardLayout.ts` reads the saved action and row lists: unknown names are dropped and anything new joins the end, so adding an action or row later needs no migration. Float, Pin, Super Pin, Settle, Rename, Split and More are the configurable actions; the limit actions appear only when a thread has hit a limit. Title cannot be turned off. Agent, model, effort and mode live in the Composer, so there is no Agent row. A floating card moves its actions into its drag bar unless Actions in the drag bar is off.

## Card lists

A hover card's title row has the sidebar's pill. Opening it shows a part of the sidebar under the title (`CardList` in `src/List.tsx`): `buildLayout(..., { scope: { project } | { thread } })` lays out a project's sections and rows without its header, or a thread's descendants from depth 1, followed by any child listed in a section of its own. The same `Windowed` component draws both lists. With `cardGo` set it skips drag, Alt-arrow, row buttons, hover cards, Activity Fade's clock, the open-thread row kept in range, and bb's jump keys and windowed-nav gaps. bb reads `data-sidebar-thread-shortcut-target` across the whole page for Ctrl+1..9, so a card list must never carry it. A card list has its own guide paint (`GuidePaintOf` in `src/Items.tsx`), because the sidebar's paint is replaced whole on every update. Folds belong to the card alone: they start from the defaults, never change the sidebar, and are forgotten when the card closes (D91). The pill's open state belongs to the card (`hoverListProject`, `hoverListThread`), and its height is `hoverListView` percent of the window.

## Changing something that shows in several places

- A status icon: `ThreadGlyph` in `src/Spinner.tsx`. Rows, stubs, card crumbs, card children, the composer and fold pills all draw through it.
- A new kind of status: `ATTENTION_KINDS` and `attentionKind` in `src/store.ts`; the compiler then asks for its icon and words. Add its word to `statusWord` in `src/layout.ts`.
- A new setting: `SETTINGS` in `src/shared.ts`, whose comment lists the other places.
- A new card action or row: `src/cardLayout.ts`, whose comment lists the other places.

## Tooltips

Never use the native `title` attribute on an element. Put `data-threaded-tip="text"` on it: `src/tooltip.ts` shows one tooltip for the whole plugin, above the element with an arrow (under it when there is no room), after 280 ms, at once when moving between elements. Line breaks in the text are kept. Surfaces that can be on the page without the list call `useTooltips()`.

## Showing a thread

A component that draws a thread takes its id and reads it from `src/threads.ts` (`useThread`, `useThreadIndicator`, `useWorkingFacts`). Never pass a thread object or its status down as a prop to something reusable: a parent that does not re-render leaves it showing the old status. `ThreadStatus`, `Crumb`, `CrumbRow`, `FamilyRow` and `LiveTitle` take only ids, so TypeScript refuses the old way.

A project title outside the list's own header is always `ProjectName` (`src/Items.tsx`), so the Project text settings apply everywhere. Weight and size stay the surface's own until the user sets them.

## Last activity times

BB moves `updatedAt` whenever a thread is opened (it then equals `lastReadAt`), so ages read from it go stale-young. `src/worked.ts` (`activityAt`: newest of last turn, attention, an update that is not a read, creation) and `src/workedServer.ts` (kv `worked`, set on `thread.active`/`thread.idle`, a thread never seen is looked up once by its last turn event; RPC `worked_list {ids}`, realtime `threaded-worked`). Row ages, Activity Fade and the hover card time all use `activityAt`.

## Settings page

On `/settings/plugins/threaded` a rule in `src/styles.css` hides the plain list BB generates from the definitions, inside `[data-testid="plugin-detail-threaded"]`, leaving only `[data-testid="plugin-settings-sections"]` (both test ids are BB's, as in Minimap; recheck after a BB upgrade). Settings values can be undefined there on first render: every reader must tolerate it.

## Behavior and Layout boxes

Every settings tab draws its group twice, as a Behavior box (what Threaded does) above a Layout box (how it looks), each titled with an icon (`PART_ICONS` in `src/PanelIcons.tsx`). `partOf(key)` in `src/panelLayout.ts` classifies settings (`BEHAVIOR_KEYS`; everything else is Layout); `extras` says where a group's non-setting controls go, which `GroupBody` wraps in `InPart`. A box with nothing in it is left out. The find box still shows whole groups. A new setting that changes behaviour must be added to `BEHAVIOR_KEYS`.

## Durability (release review, 2026-11-25)

- Every backend write chain (`serial` in `server.ts`, `write` in `src/workedServer.ts`, `change` in `src/finishedServer.ts`) runs the next write after a failed one; memory takes a value only after kv holds it.
- Capped maps (`worked`, `finished`, `settled`, `folds`) keep the newest past their cap; a removed or archived thread's fold, Super Pin, settle and turn time are forgotten.
- bb calls inside the write queue give up after `BB_CALL_WAIT` (15 s), so one hung call cannot hold later saves.
- The page retries a failed `state` read (1 s, doubling to 30 s) and refuses drags and Alt-arrow moves until it has arrived, so an empty screen order is never written over the saved one.
- Turn times: `worked_list` answers with what is known at once and pushes looked-up times in batches of 40 (`{ times }` on `threaded-worked`); a turn's start is not pushed.
- Ports: a machine whose scan fails with "needs macOS or Linux" or ENOENT is not asked again until the backend restarts; Look Again waits for the scan already running.
- A failed settings save shows "Could not save" in the panel header for 4 s (`noteSaveFailure`, `SaveNote` in `src/panelControls.tsx`).
- Rules (auto-settle, auto-collapse) run 30 s after a thread goes idle, is archived or is settled by hand, at most once per 10 minutes, plus one daily cron (`rules`, 04:17). Port scans are at least 10 s apart.
- A scheduled Continue is deleted when the thread finishes a turn that did not fail (`afterTurn` in `src/limitsServer.ts`), unless bb has already claimed it.
- Defaults are for a stranger (2026-11-25, user's 3.1): Clean On Settle, quiet auto-settle and auto-collapse off, row Pin/Settle on, hover delay 300 ms, default weights and letter case. The author's own values were written explicitly first, so they did not change.
- Notifications: the newest 1,000 are kept (`MAX_NOTICES`, whole chunks of 100; `addNotice` returns the chunk to `drop`). The backend's socket to BB is open only while the Notifications box is on (`settings.onChange` wakes the service).
- A Layout setting whose Behavior switch is off is greyed and `inert`, and its box says which switch to turn on (`NEEDS` in `src/panelLayout.ts`, `NeedsNote` in `src/Panel.tsx`).
- A finished turn is marked at once, whatever the reader opened around then (user, 2026-11-30). Only opening it after the end clears the mark (`seenSince` has no slack); the page clears the open thread's own mark before paint.
- A child thread is marked Finished only when the reader prompted it last (user, 2026-11-30: a child its parent's agent keeps prompting looked unread, when the parent is the one with news). `readerAskedLast` in `src/finished.ts` reads the newest prompts: initiator `agent` (with `senderThreadId`) is not the reader, `system` (child completed) is skipped, an answered question is the reader's, and a child's spawn prompt is nobody's because bb records initiator `user` for a spawn by an agent too. An automation's prompt is initiator `user`, so an automated thread is still marked. Old marks are judged again on `finished_list`.
- Finished marks only threads the reader has opened themselves, whoever started the turn (user, 2026-11-26 and 2026-11-29: bot scans must not look unread, but a thread the reader opened should after its automation). BB stamps `lastReadAt` 0 to 15 ms after a thread's first `client/turn/requested` (28 threads measured 2026-11-29), which can be many seconds after `createdAt`, so `everOpened` compares with that request (`firstAskedAt` in `src/finishedServer.ts`). Comparing with `createdAt` + 5 s wrongly counted slow-starting scans as opened. Finished While Away asks the backend (`finished_opened`), one call per turn that ends while the window is in the background. A rule that ignored automation runs was tried 2026-11-28 and removed.

- A focused field in the hover card (composer, title, colour) holds it open while the pointer is elsewhere (`typingInCard` in `src/Hover.tsx`). Kept apart from `onCard`, which only says where the pointer is: when leaving left `onCard` true, losing focus never closed the card (user, 2026-11-29).

- A pinned child (bb's own pin) is first under its parent and carries a pin mark; it is never promoted to the project's Pinned (user, 2026-11-29). `pinnedChildren` (default on) keeps it listed under a folded parent, through the same path as busy children (`keepsShowing` in `src/layout.ts`) but with its own switch. A drop across the pinned line is refused with a note, and an order saved from a partly listed parent keeps the unlisted children's places (`withUnlisted` in `src/drop.ts`).

- bb changes `lastReadAt` only when the opened thread counts as unread to bb (checked 2026-11-30 on a read thread in a focused page: no change). So for most child and automation threads a Finished mark is cleared by the page's `finished_seen`, not by the read time. A failed read of a thread keeps its mark.
- A child card, like a kept one, needs `matchMedia("(hover: hover)")`, which a fresh headless page does not report: a probe must override it. Typing in a child card's composer holds both cards until focus leaves.

## Folders

- A folder row's pill shows its top status open or folded, like a parent thread's (`showsTopStatus` in `src/projectActivity.ts` matches `s:<project>:f…`); built-in sections list their kinds only when folded.

A project's own sections, kept in `projects.folders[projectId]` (`Folder { id: f…, name, icon, titled }`, at most 40); which folder a thread is in lives in kv `filed` (`thread id → folder id`, at most 5000, newest kept). Rules (user, 2026-11-26): Pinned and Settled show over a folder and keep the filing, so unpinning or waking puts the thread back in its folder; only top-level threads are filed and a child follows its parent; folders join the section order after Active (reordered in the project's Sections list once it has its own, else by the folder list); a folder that is off or gone sends its threads to Active. An empty folder keeps its header so it can take a drop (not during a search). Send to Folder is a thread menu entry (only in projects with folders) and a hover card action with its choices in a row under the actions; drops into a folder unpin, unsettle and unparent, Active takes a thread back out, and order inside a folder is saved under the folder's id. `titled` (default on for new folders) keeps a folder's name with Section Names off. The project card's Settings opens Threaded's panel at that project (`openProjectSettings`), where Folders and the link to bb's own project settings live.
