// bb-plugin-open-thinking — frontend entry.
//
// An app overlay (React): while the plugin is on it runs the thinking box, and while the settings panel is open it
// renders that. React and @get-bb/plugin-sdk/app are provided by BB at load time, never bundled.
import { useCallback, useEffect, useRef, useState } from "react";
import { definePluginApp, experimental_lazy as lazy, useSdk } from "@get-bb/plugin-sdk/app";
import { startThinkingBox } from "./src/thinkingBox";
import { useLook, useOptions } from "./src/options";
import { threadMenu } from "./src/ThreadMenu";
import { ThreadWatch } from "./src/ThreadWatch";
import "./src/styles.css";
import "./src/panel.css";

// The settings panel is only needed once someone opens it: its code is a chunk bb loads after startup.
const Panel = lazy(() => import("./src/Panel").then((m) => ({ default: m.Panel })));
const SettingsPage = lazy(() => import("./src/Panel").then((m) => ({ default: m.SettingsPage })));

function Overlay() {
  const sdk = useSdk();
  const { ready, enabled, streamAnimation } = useOptions();
  const look = useLook();
  // The threads the page's timelines show; each gets a `ThreadWatch` that says whether it is working.
  const [threads, setThreads] = useState("");
  // What the box reads while it runs: changed in place, so a change of look or of animation does not restart it.
  const live = useRef({ animateText: streamAnimation, look, working: new Map<string, boolean>(), onThreads: setThreads }).current;
  live.animateText = streamAnimation;
  live.look = look;
  const box = useRef<{ restyle(): void; sync(): void } | null>(null);
  const report = useCallback(
    (id: string, working: boolean | null) => {
      if (working === null) live.working.delete(id);
      else live.working.set(id, working);
      box.current?.sync();
    },
    [live],
  );
  useEffect(() => {
    // Not before the saved settings are known; switched off, nothing is attached to the page.
    if (!ready || !enabled) return;
    const started = startThinkingBox(sdk, live);
    box.current = started;
    return () => {
      box.current = null;
      started.stop();
    };
  }, [sdk, live, ready, enabled]);
  useEffect(() => box.current?.restyle(), [look]);
  return (
    <>
      {enabled && threads.split(" ").map((id) => (id ? <ThreadWatch key={id} id={id} report={report} /> : null))}
      <Panel />
    </>
  );
}

export default definePluginApp((app) => {
  app.slots.experimental_appOverlay({ id: "open-thinking", component: Overlay });
  app.slots.experimental_threadAction(threadMenu);
  app.slots.settingsSection({ id: "open-thinking", title: "Open Thinking", description: "Shows the agent's latest thought in a box at the bottom of the thread while it works.", component: SettingsPage });
});
