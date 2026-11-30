---
name: threaded
description: Explain, configure or debug the Threaded plugin, a sidebar thread list laid out by project with sections, folders, Super Pins, Needs You and hover cards. Use when the user asks where a thread went, why one is or is not unread, settled, pinned or filed, how to change the list's look or behaviour, or how to make Threaded the thread list.
---

# Threaded

A thread list for the sidebar. It shows only once it is chosen as the thread list in BB's settings.

## Where a thread is listed

Checked in this order, per project:

1. **Pinned**: BB's own pin, on a top-level thread. A pinned child stays under its parent, first among its siblings.
2. **Settled**: settled by hand or by a rule, until it works again or asks for something.
3. **A folder**: filed there by the reader. Only top-level threads are filed; children follow their parent.
4. **Active**: everything else.

**Super Pins** lists a thread above every project and leaves a greyed row in its place. **Needs You** also lists threads waiting on an answer, and failed ones not looked at yet. A project can be removed from the list: Settings › Projects › Your Projects brings it back.

## Unread

BB marks a thread unread by its notification level, and child threads are usually not marked. Threaded adds its own mark when a turn ends and the thread has not been looked at since, if the reader has ever opened it. Opening it clears the mark. Switches: Threads › Rows. A child thread is marked only when the reader was the last to prompt it (a message or an answered question).

## Settings

Open them from a thread's menu, the button beside the search box, or the plugin's page in BB's settings. The find box finds any setting. `bb plugin config threaded` lists every key and value; change one only when the user asks.

Folders, section order and colours per project are in Settings › Projects › Your Projects.

## Things it does by itself

- Rules (settle on a merged pull request, settle quiet threads, fold settled projects) are off until turned on; they run after threads finish turns and once a day.
- Clean On Settle, off until turned on, closes a thread's terminals and stops the servers it started when it is settled by hand.
- A scheduled Continue after a rate limit is sent only if the user asked for it, and dropped if the thread continues first.

## Debugging

- `bb plugin logs threaded` prints warnings from the backend.
- `bb plugin reload threaded` restarts it; saved state stays.
- Ports need `lsof` on macOS or Linux; without it none are listed.
