---
name: open-thinking
description: Explain, configure or debug the Open Thinking plugin, which shows the agent's latest thought in a box at the bottom of the thread while it works. Use when the user asks why the thinking box is or is not showing, how to turn it off or change its text, size or height, or what its status line means.
---

# Open Thinking

BB folds the agent's reasoning into work groups ("Ran 3 commands") as soon as different work follows, so the thought behind a tool call is usually out of sight. Open Thinking shows the newest thought in a box right under BB's "Working..." line while the thread works.

## Settings

Use the **Open thinking** item in a thread's actions menu (⋯ in the thread header): it opens a draggable settings panel, also the plugin's section in BB's settings page, or `bb plugin config open-thinking`.

| Key | Default | Effect |
| --- | --- | --- |
| `enabled` | on | The plugin's switch. Off: nothing is attached to the page. |
| `streamAnimation` | on | Words that have just arrived fade in, left to right. |
| `boxSize` | 14 | Text size in px (10 to 24). |
| `boxFont` | empty | The name of any font installed on the device; empty follows BB's font. |
| `boxColor` | empty | `#rrggbb`; empty follows the theme. |
| `boxAlpha` | 100 | Text opacity in % (10 to 100, steps of 5), for the theme's colour too. |
| `boxHeight` + `boxHeightUnit` | 144 px | The height the text is capped at (`px` 60 to 600 in steps of 12, or `vh` 5 to 60); taller text scrolls. |
| `boxMargin` | -12 | The space under the box in px (-16 to 48, steps of 2); below zero takes back part of BB's own space above the composer. |

## What the box shows

- The status line, on the same row as BB's "Working...", just after its text: the thinking icon, then `for 5s — 40s ago`: how long the thought took (counting up while it streams, with no "ago" yet) and how long ago it began. The "ago" uses this browser's clock against the thread's timestamps.
- The streaming thought once it has text; between thoughts the last thought of the newest turn that has text. A new turn starts with no box, and an idle thread has none, and while the agent waits on a question or an approval the box goes away.
- A chevron before the status line folds the text up (kept in this browser's local storage under `open-thinking:collapsed`). BB's live "Thinking…" line is not clickable while the box is up (a capture-phase click guard, and `data-open-thinking-locked` on its toggle).
- The top of the text fades out as it scrolls under the top edge.
- The box is always directly under "Working...", on a short new chat too, and animates its height.

## If it does not show

Check that the thread is working (BB's "Working..." line is up), that **enabled** is on, that the thread has a thought with text in the newest turn (some turns have none), and `bb plugin logs open-thinking` for read errors. If a BB update renamed `[data-page-scroll-viewport]`, `[data-timeline-row-list]` or `data-timeline-row-id`, the box cannot find where to go and does not appear.

Settings of the earlier click-based versions of the plugin (opening thinking rows, closing them, keeping groups open) are gone; the plugin no longer opens or closes BB's own thinking rows.
