// Every thread status icon on screen comes from here: rows, stubs, card crumbs, card children, the composer's status
// and fold pills. To change how a status looks, change `ThreadGlyph`; no caller draws its own.
import { memo, useSyncExternalStore, type ComponentProps } from "react";
import { experimental_ThreadStatusGlyph as StatusGlyph, useSidebarThreadRowStatus } from "@get-bb/plugin-sdk/app";
import type { AttentionKind } from "./store";
import { useThreadIndicator } from "./threads";

let chosen = "bb";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function setSpinnerStyle(next: string) {
  if (next === chosen) return;
  chosen = next;
  listeners.forEach((listener) => listener());
}

/** `look` draws one particular spinner, for the settings picker. */
export const Spinner = memo(function Spinner({ look }: { look?: string }) {
  const current = useSyncExternalStore(subscribe, () => chosen);
  const style = look ?? current;
  if (style === "bb") return <StatusGlyph indicator="runtime" size="compact" />;
  return (
    <span className="threaded-spinner" data-spinner={style} role="img" aria-label="Working">
      <i />
      <i />
      <i />
    </span>
  );
});

const TASK_INDICATORS: ReadonlySet<string> = new Set(["background-command", "background-agent", "workflow"]);

/** BB's status glyph, with the chosen spinner while the thread is working. */
export const ThreadGlyph = memo(function ThreadGlyph(props: ComponentProps<typeof StatusGlyph>) {
  if (props.indicator === "runtime") return <Spinner />;
  if (props.indicator === "unread-success") return <span className="threaded-unread-glyph" role="img" aria-label="Unread" />;
  if (props.indicator && TASK_INDICATORS.has(props.indicator)) {
    return (
      <svg className="threaded-task-glyph" viewBox="0 0 11 11" role="img" aria-label="Background tasks">
        <circle cx="5.5" cy="5.5" r="4.25" fill="none" stroke="currentColor" strokeWidth="1.5" pathLength="12" strokeDasharray="1.25 0.75" strokeLinecap="butt" />
      </svg>
    );
  }
  return <StatusGlyph {...props} />;
});

/** A thread's live status icon. Takes only the id, so no caller can hand it an old status. `tone` is for callers that colour it by the status word. */
export const ThreadStatus = memo(function ThreadStatus({ id, tone }: { id: string; tone?: string }) {
  const indicator = useThreadIndicator(id);
  const rowStatus = useSidebarThreadRowStatus(id);
  if (indicator === undefined) return null;
  return (
    <span className={tone === undefined ? "threaded-glyph" : "threaded-glyph threaded-status-icon"} data-tone={tone}>
      <ThreadGlyph indicator={indicator} rowStatus={rowStatus} size="compact" />
    </span>
  );
});

const KIND_ICONS: Record<AttentionKind, ComponentProps<typeof StatusGlyph>["indicator"]> = {
  asking: "waiting-for-input",
  working: "runtime",
  failed: "unread-error",
  tasks: "background-command",
  unread: "unread-success",
};

/** The icon of a status with no one thread behind it, as on a fold pill. */
export const StatusMark = memo(function StatusMark({ kind }: { kind: AttentionKind }) {
  return <ThreadGlyph indicator={KIND_ICONS[kind]} size="compact" />;
});
