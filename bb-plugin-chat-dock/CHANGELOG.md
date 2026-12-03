# Changelog

Releases are the tags `chat-dock/vX.Y.Z` of https://github.com/nfour/bb-plugins.

## 0.1.9 (2026-12-03)

- Needs BB 0.51 or later.
- Plugin settings in the thread menu opens BB's settings page for the plugin directly.

## 0.1.8 (2026-12-01)

- Restores the plugin's category and search tags in the marketplace. Nothing else changed.

## 0.1.7 (2026-11-15)

- Where the composer goes (the column, the panel's strip, the Chat tab or the phone drawer) is now decided by one rule for every pane, so moving between them is steadier. Nothing should look different.
- With docking off, Chat Dock watches nothing on the page.

## 0.1.6 (2026-11-12)

- The composer docks in a split workspace: the pane you are in docks into its own right panel.
- Two palette commands: toggle docking the composer, and switch between the panel's bottom strip and a Chat tab.
- Far less work while idle: it looks for panes only when the page's layout changes, and nothing is checked while the browser tab is in the background.
- The plugin adds no page-wide style rules.

## 0.1.5 (2026-11-10)

- The dock button's chevron follows the docking setting instead of where the composer is right now: it points left while docking is on and right while it is off. On a phone with the drawer closed, a composer under the timeline used to show a right chevron whose tap seemed to do nothing.

## 0.1.4 (2026-11-10)

- On a phone, the composer docked in the drawer works: send, the pickers and the cards respond, tapping the box expands it and shows its footer (and tapping away hides it, as under the timeline), and it stays above the on-screen keyboard.
- In a narrow side panel on desktop, the composer's footer (environment, permission mode, context meter) stays shown instead of fading out.

## 0.1.3 (2026-10-30)

- The dock button shows where a click sends the composer: a chevron pointing right, toward the panel, while the composer is under the timeline, and pointing left once it is docked.

## 0.1.2 (2026-10-29)

- With the right panel split into tiles, the composer docks under the bottom tile (the left one of a bottom row), not the first tile BB created.

## 0.1.1 (2026-10-29)

- Requires BB 0.48 or later.
- The dock button switches docking on and off. The other options moved to a **Chat dock** submenu in the thread's actions menu.

## 0.1.0 (2026-10-29)

- First release.
