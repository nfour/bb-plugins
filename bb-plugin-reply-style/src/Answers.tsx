// Click To Answer, page side: one per thread composer, renders nothing. A click on an option of the
// latest reply's Needs you list writes its path into this composer's draft. Nothing is sent.
import { useEffect } from "react";
import { useComposer, useSettings } from "@get-bb/plugin-sdk/app";
import { moveMentions, toggleAnswer } from "./answer-edit";
import { valueOf } from "./shared";

const OPEN_BOX = ':scope > input[type="checkbox"]:not(:checked), :scope > p:first-child > input[type="checkbox"]:not(:checked)';
const NOT_THE_LINE = "a, button, summary, details, blockquote, pre, kbd";

function place(li: Element): number {
  const list = li.parentElement as HTMLOListElement;
  return (list.start || 1) + [...list.children].indexOf(li);
}

/** The question and option a click landed on, or null when it was not on an open option's own line. */
export function optionAt(event: MouseEvent, threadId: string): { question: number; option: number } | null {
  const target = event.target;
  if (!(target instanceof Element) || target.closest(NOT_THE_LINE)) return null;
  const li = target.closest("[data-markdown-preview] > ol > li > ol > li");
  const parent = li?.parentElement?.parentElement;
  if (!li || !parent || !li.querySelector(OPEN_BOX) || !parent.querySelector(OPEN_BOX)) return null;
  const row = li.closest("[data-timeline-row-id]");
  const id = row?.getAttribute("data-timeline-row-id") ?? "";
  if (!id.startsWith(`${threadId}:assistant:`) || row?.matches(':has(~ [data-timeline-row-id*=":user"])')) return null;
  const first = li.querySelector(":scope > p:first-child");
  if (first ? !first.contains(target) : event.clientY > (li.querySelector("input") as Element).getBoundingClientRect().bottom + 8) return null;
  return { question: place(parent), option: place(li) };
}

export function Answers() {
  const composer = useComposer();
  const { values } = useSettings();
  const on = valueOf((values ?? {}) as Record<string, unknown>, "answers") === true;
  const threadId = composer.scope.kind === "thread" ? composer.scope.threadId : null;
  useEffect(() => {
    if (!on || !threadId) return;
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const picked = window.getSelection();
      if (picked && !picked.isCollapsed) return;
      const hit = optionAt(event, threadId);
      if (!hit) return;
      composer.replace((current) => {
        const text = toggleAnswer(current.text, hit.question, hit.option);
        const mentions = moveMentions(current.mentions, current.text, text);
        return mentions ? { text, mentions } : current;
      });
      // On a touch screen focus would open the keyboard over the reply being read.
      if (window.matchMedia("(hover: hover)").matches) composer.focus();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [composer, on, threadId]);
  return null;
}
