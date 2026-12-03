// bb-plugin-usage-bars — frontend entry.
//
// Puts live usage bars on BB's own Provider usage button in the sidebar footer. Footer buttons take an icon name,
// not a component, so the plugin registers its own `ChartColumn` (the name that button uses); a registered name
// shadows BB's built-in icon. The button, its tooltip and the card it opens stay BB's. React and
// @get-bb/plugin-sdk/app are provided by BB at load time, never bundled.
import { definePluginApp } from "@get-bb/plugin-sdk/app";
import { ChartColumnIcon } from "./src/Icon";
import { Usage } from "./src/Usage";
import "./src/styles.css";

export default definePluginApp((app) => {
  app.experimental_icons.register({ name: "ChartColumn", component: ChartColumnIcon });
  app.slots.experimental_appOverlay({ id: "usage-bars", component: Usage });
});
