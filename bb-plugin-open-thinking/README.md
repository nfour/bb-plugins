# Open Thinking

Shows the agent's latest thought in a box at the bottom of the thread while it works, right under BB's "Working..." line. BB folds a thought into a work group such as "Ran 3 commands" as soon as different work follows, so the reasoning behind the tool calls is usually out of sight; the box keeps the newest one in view.

## What you get

- **The box.** It follows the thought that is streaming and, between thoughts, the last one of the turn. A new turn starts with an empty box rather than the last turn's thinking, and an idle thread has no box. While the agent waits on you (a question, an approval or a form is open) the box goes away too, so BB's own "Waiting for ..." row has the room.
- **A status line** on the same row as BB's "Working...", just after its text: the thinking icon, then `for <time> — <time> ago`: how long the thought took (counting up while it streams) and how long ago it began.
- **Always directly under "Working..."**, on a short new chat too (it does not sink to the bottom of the chat). Its height changes are animated, and it folds away when the turn ends.
- **Streams in.** Words that have just arrived fade in, left to right (a setting; off for people who ask their system for less motion).
- **Scrolls itself** to the end as the text grows, until you scroll up in it; scroll back to the end and it follows again. Its scrollbar is always there, so the text never changes width: clear while there is nothing to scroll, faint (10%) once there is, stronger (50%) while the pointer is over the box, and it fades between those over half a second.
- **A chevron** before the status line folds the text up and brings it back. The choice is kept in this browser, across reloads and threads.
- **BB's own thinking style**: the text has the left rule and indent of BB's own thinking rows.
- **The live line is inert.** While BB's "Thinking…" line shows the thought that is streaming, the box already shows it, so a click on that line's toggle does nothing and the line stops looking clickable.
- **Folds away at the end of a turn**: the text folds up and fades out over 0.3 s, with the status line.
- **A fade at the top.** As the text scrolls under the top edge it fades out over 22 px, like the messages in Threaded's hover card (nothing is faded while the text is at its start).
- **No background and no outline**, so it reads as part of the timeline. Its text lines up with BB's "Working..." line.

## Settings

Pick **Open thinking** in a thread's actions menu (the ⋯ in the thread header): it opens a settings panel you can drag, like Threaded's. The same panel is the plugin's section in BB's settings page.

- **Show the latest thinking in a box at the bottom**: the switch for the whole plugin. Off, it attaches nothing to the page.
- **Fade in new words as the thinking streams.**
- **Text size** (10 to 24 px), **font** (the name of any font installed on this device), **colour** (follows the theme until you pick one) and **opacity** (10 to 100%, in steps of 5) of the text.
- **Maximum height** in pixels (steps of 12) or as a share of the window's height (`vh`, steps of 1); taller text scrolls. Switching unit converts the number for the window as it is.
- **Bottom margin** (-16 to 48 px, steps of 2): the space under the box. The default is -12: it takes back part of BB's own space above the composer.

Every number is a slider with steps; the sliders and the colour picker preview live and save when you let go.

Settings are the same for every thread. A change applies at once, no reload.

## How it works

A folded group takes its thinking off the page, so the box cannot be fed from the page. It reads the newest part of the thread's data (tens of KB, a few milliseconds) once per burst of signals about reasoning, only while the thread works and the tab is in view, and draws its own element under the "Working..." line. Whether a turn is working comes from the thread's status, which BB keeps current. The status line ticks once a second while the box is on screen and the tab is in view; nothing else runs on a timer.

Each timeline on the page has its own box, so in a split workspace each pane shows its own thread's thinking.

## Limits

- It needs bb 0.51 or newer.
- It depends on BB's own markup (checked on bb 0.51), which is not documented and can change. If it changes, the box does not appear.
- The "ago" is the browser's clock against the thread's own timestamps: on a machine whose clock is off from the host that runs the agent, the numbers are off by the same amount.
- The plugin no longer opens, closes or unfolds BB's own thinking rows. Settings from the earlier versions of the plugin that did are ignored.
