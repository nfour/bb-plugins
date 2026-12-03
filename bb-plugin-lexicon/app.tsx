// bb-plugin-lexicon — frontend entry.
//
// A content script, nothing rendered. It paints the project's terms over the
// thread timeline with the CSS Custom Highlight API (src/paint.ts); a null
// overlay (src/Loader.tsx) hands it the lexicon and the settings. "Add to lexicon"
// (a message action, so also in the text-selection menu) opens src/AddDialog.tsx.
import { definePluginApp, experimental_lazy as lazy } from "@get-bb/plugin-sdk/app";
import { openAdd } from "./src/addState";
import { Loader } from "./src/Loader";
import { install } from "./src/paint";
import { threadMenu } from "./src/ThreadMenu";
import "./src/styles.css";

// The dialog and the page load after startup: painting needs neither.
const AddDialog = lazy(() => import("./src/AddDialog").then((m) => ({ default: m.AddDialog })));
const SettingsSection = lazy(() => import("./src/Settings").then((m) => ({ default: m.SettingsSection })));
const SettingsTab = lazy(() => import("./src/Settings").then((m) => ({ default: m.SettingsTab })));

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "loader", component: Loader });
  app.slots.experimental_appOverlay({ id: "add", component: AddDialog });
  app.slots.messageAction({ id: "add", title: "Add to lexicon", icon: "BookOpen", run: ({ threadId, selectedText }) => openAdd(selectedText ?? "", threadId) });
  app.slots.experimental_threadAction(threadMenu);
  app.slots.settingsSection({ id: "review", title: "Terms", description: "What agents added, what waits for your approval, and what went stale.", component: SettingsSection });
  // The same page as a tab of its own; BB gives a nav panel no scroller, so it scrolls itself.
  app.slots.navPanel({ id: "terms", title: "Lexicon", icon: "News01", path: "terms", component: SettingsTab });
  app.contentScripts.register({
    id: "paint",
    mount({ signal }) {
      return install(signal);
    },
  });
});
