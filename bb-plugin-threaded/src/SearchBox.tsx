// The search box. Its text lives here, so typing renders the box and the layout and nothing else.
import { useSyncExternalStore, useRef } from "react";
import { useSettings } from "@get-bb/plugin-sdk/app";
import { NoticeDock } from "./NoticeBox";
import { setPanelOpen } from "./Panel";
import { readBoolean, readChoice } from "./shared";

let query = "";
const listeners = new Set<() => void>();
const setQuery = (next: string) => {
  if (next === query) return;
  query = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The search in force: none while the box is switched off, whatever was typed before. */
export function useSearch() {
  const text = useSyncExternalStore(subscribe, () => query);
  return readBoolean(useSettings().values, "searchBox") ? text.trim() : "";
}

function SearchBox() {
  const text = useSyncExternalStore(subscribe, () => query);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="threaded-search">
      <svg
        className="threaded-search-icon"
        viewBox="0 0 16 16"
        role="presentation"
        onMouseDown={(event) => {
          // Otherwise the press takes focus straight back off the input.
          event.preventDefault();
          input.current?.focus();
        }}
      >
        <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <path d="M10.5 10.5 14 14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      <input
        ref={input}
        type="text"
        aria-label="Search threads"
        spellCheck={false}
        value={text}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          setQuery("");
          event.currentTarget.blur();
        }}
      />
      {text ? (
        <button type="button" aria-label="Clear search" title="Clear search" onClick={() => setQuery("")}>
          ✕
        </button>
      ) : null}
      <button type="button" className="threaded-search-cog" aria-label="Threaded settings" title="Threaded settings" onClick={() => setPanelOpen(true)}>
        <svg viewBox="0 0 16 16" role="presentation" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
          <path d="M2 4.5h6.5M12.5 4.5H14M2 11.5h1.5M7.5 11.5H14" />
          <circle cx="10.5" cy="4.5" r="2" />
          <circle cx="5.5" cy="11.5" r="2" />
        </svg>
      </button>
    </div>
  );
}

/** Stands at both ends of the list and shows only at the chosen one. */
export function SearchSlot({ at }: { at: "top" | "bottom" }) {
  const { values } = useSettings();
  const search = readBoolean(values, "searchBox");
  const notices = readBoolean(values, "noticesBox");
  if ((!search && !notices) || readChoice(values, "searchPlace") !== at) return null;
  return <NoticeDock at={at} on={notices} search={search ? <SearchBox /> : null} />;
}
