# Usage Bars

**Local only:** not released.

Draws your usage limits on BB's own **Provider usage** button in the sidebar footer: one small bar per usage window (the five-hour limit, the weekly limit, and model weeklies such as "Weekly · Fable"), each filled to how much of it is used. A click still opens BB's usage card, and the tooltip is still BB's.

![The options, light and dark: columns and rows, two to four windows](../docs/screenshots/usage-bars-options.png)

## Using it

1. Install it: `bb plugin install ./bb-plugin-usage-bars --yes`.
2. Put BB's **Provider usage** button in the footer if it is in the footer's **More** menu: open **More**, then **Customize footer**.

Until there is usage to show (no data yet, the provider signed out, an error) the button keeps BB's plain chart icon.

## What the bars mean

- One bar per window, in the order BB's card lists them, at most four.
- The colour follows how full the bar is: white (the theme's text colour on a light theme) up to 33%, amber at 50%, orange at 66%, red from 98%, blended in between.
- A window whose reset time has passed shows empty until the next read.

## Settings

**Bar direction**: **Columns** stand side by side and fill upward, like BB's chart icon (the default); **Rows** are stacked and fill to the right. It is on the plugin's page in BB's settings.

## Which usage it shows

The same machine BB's card shows: the one you picked in the card, else the current thread's machine, else a connected one. On that machine, the first provider (in BB's order) that has usage windows.

## When it reads

It reads through BB's own usage plugin, which keeps the last answer per provider and asks the provider again only when that answer is older than the read allows:

- on page load, and every 30 minutes while the page is in view (BB's own pace);
- about 10 seconds after threads stop finishing turns (at most once a minute);
- just after a window resets, when you open BB's card, and when you pick another machine in it;
- after a failed read, again after 15 seconds, 1 minute, then every 5 minutes until it works;
- once on coming back to the tab after 5 minutes away, or if a turn finished meanwhile.

Nothing runs while the tab is in the background.
