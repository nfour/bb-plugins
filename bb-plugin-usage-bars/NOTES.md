# Usage Bars — notes

## How it gets onto BB's button

Footer items are host-drawn buttons that take an icon *name*. BB's built-in `bb--provider-usage` registers its footer item with `icon: "ChartColumn"`. A name registered with `app.experimental_icons.register()` shadows a built-in icon, so this plugin registers its own `ChartColumn` (`src/Icon.tsx`). Between plugins the first plugin id in lexical order wins a name; on 2026-11-25 no other installed plugin registered `ChartColumn`.

Shadowing changes the icon everywhere BB draws it (the plugin's branding in settings, the footer's More menu, Usage Meter's own button, which also uses `ChartColumn`). So the component always draws BB's glyph (paths copied from bb 0.50.1) and adds the bars group only once there is data; `src/styles.css` shows the bars and drops the glyph only under `[data-footer-item="plugin:bb--provider-usage/usage"] > button`. No JS decides where the icon sits.

BB wraps a registered icon in its own `span[data-icon-root][data-icon=ChartColumn]` (sized by the button to 16 px) and passes a sizing class down, so the svg carries no `data-icon-root` of its own. The button dims that span to 80%; a `:has()` rule scoped to the footer item puts it back to 100% while bars show.

## Data

- `server.ts` calls `getUsage` on `bb--provider-usage` with `bb.sdk.plugins.callRpc` the way BB's card does: once with `providerIds: []` (the built-in then fetches nothing and only lists its cache), then, for the machine `pickMachine` picks from the page's `chosenId`/`threadHostId`, again with `machineIds: [id]`, that machine's provider ids and the page's `maxAgeMs`, which the built-in refreshes when its copy is older. An empty `providerIds` makes every read cache-only (the first version's bug: bars moved only when BB's card was opened). It returns a trimmed copy (`UsageMachine[]` in `src/shared.ts`), so the page bundle has no zod.
- The built-in caches per provider and marks the cache stale on `thread.idle` / `thread.failed`. This server listens to `experimental_thread.settled` (bb 0.51) and acts on its `completed` and `failed` outcomes (the same two), and publishes `stale` on realtime once finished turns have been quiet for 10 s, at most once a minute. Pages read with `maxAgeMs` 60 s on that signal.
- `src/refresh.ts` (`Refresher`, tested with `mock.timers`) decides when to read: first read 5 min, every 30 min in view (the built-in content script's own pace), on `stale`, on realtime reconnect (not the first connection), after the earliest reset + 5 s, at once with the card's 2 min freshness on a click on the footer button, and once on coming back after 5 min away or with a signal owed. The half hour counts from the last read, so short absences don't push it back. A failed read is retried after 15 s, 1 min, 5 min, then every 5 min until one works. A read queued while one is in flight is owed, not made, if the tab went to the background. No timers while the tab is in the background.
- BB's card is portaled out of the footer. A click while it is open (`[data-provider-usage-header]` present) re-reads the machine choice from localStorage on the next tick (localStorage sends no event within the page) and reads again if it changed. The reset timer and the drawn bars use the same pick.
- `experimental_icons.register` rejects a `memo()` object ("component must be a React component function"): `ChartColumnIcon` is a plain function rendering a memoised body. The store keeps the shapes and colours, worked out once per change.
- The machine pick mirrors the built-in card (`Cn` in its app.js): the machine chosen in the card (localStorage `bb.bb--provider-usage.selected-machine.v1`), a `source:` entry with something in it, the thread's host, a connected machine, the first. The thread's host comes from `experimental_useThread` and `experimental_useEnvironment` (bb 0.51), which read bb's own cache: no request for a thread the sidebar holds, and they follow a thread's environment as it changes. Until a switched-to thread is known the pick falls back to a connected machine. The provider is the first with `ok` usage and windows.

## Colours

`STOPS` in `src/model.ts` (33, 50, 66, 98; below the first stop the fill is that stop's colour) and `--usage-bars-stop-0..3` in `src/styles.css` (`light-dark()`: the ink/white, amber, orange, red). `fillColour` mixes the two neighbouring stops with `color-mix(in oklab, …)` as the rect's own `style` fill.

## Testing in a headless browser without touching the user's settings

The user's footer order and More list are server UI preferences (`sidebar.hiddenFooterItems`). To show the button in a headless page, wrap `window.fetch` with `evaluateOnNewDocument` and drop `plugin:bb--provider-usage/usage` from the `GET /api/v1/preferences/ui` answer. Fake windows and the layout the same way, by rewriting `/api/v1/plugins/usage-bars/rpc/usage` and `/api/v1/plugins/usage-bars/settings` answers.

## Utility words

The build turns any bare Tailwind word anywhere in the folder into a page-wide rule. `pageAway()` spells the visibility state in two pieces for that reason. After a build, `dist/app.css` must have 0 `:where([data-bb-plugin=` rules.
