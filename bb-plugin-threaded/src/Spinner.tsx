// The working spinner: one component and one setting for every place a thread shows it is working.
import { memo, useSyncExternalStore, type ComponentProps } from "react";
import { experimental_ThreadStatusGlyph as StatusGlyph } from "@get-bb/plugin-sdk/app";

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
