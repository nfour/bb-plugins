// bb-plugin-threaded — frontend entry. React and the SDK are provided by bb at load time, never bundled.
import { definePluginApp } from "@get-bb/plugin-sdk/app";
import { copyAction, folderAction, limitAction, parentAction, portsAction, stopPortAction, settingsAction, settleAction, superPinAction } from "./src/actions";
import { ThreadedList } from "./src/List";
import { PanelHost, SettingsPage } from "./src/Panel";
import "./src/styles.css";

export default definePluginApp((app) => {
  app.slots.experimental_threadList({
    id: "list",
    title: "Threaded",
    description: "Threads by project, with separate sections per project and Super Pins across them.",
    component: ThreadedList,
  });
  app.slots.experimental_threadAction(superPinAction);
  app.slots.experimental_threadAction(settleAction);
  app.slots.experimental_threadAction(parentAction);
  app.slots.experimental_threadAction(folderAction);
  app.slots.experimental_threadAction(copyAction);
  app.slots.experimental_threadAction(limitAction);
  app.slots.experimental_threadAction(portsAction);
  app.slots.experimental_threadAction(stopPortAction);
  app.slots.experimental_threadAction(settingsAction);
  app.slots.experimental_appOverlay({ id: "panel", component: PanelHost });
  app.slots.settingsSection({ id: "threaded", title: "Threaded", description: "The thread list by project, with sections per project and Super Pins.", component: SettingsPage });
});
