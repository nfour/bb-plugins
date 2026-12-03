// Click To Answer, page side: one per thread composer, renders nothing. A click on an option of any
// reply's Needs you list, or on an open bullet (a suggestion or anything not done), writes it into this composer's draft.
// Nothing is sent.
import { useEffect } from "react";
import { useComposer, useSettings } from "@get-bb/plugin-sdk/app";
import { cleanLabel, moveMentions, plainLine, toggleAnswer, toggleLine, type Picked } from "./answer-edit";
import { valueOf } from "./shared";

const OPEN_BOX = ':scope > input[type="checkbox"]:not(:checked), :scope > p:first-child > input[type="checkbox"]:not(:checked)';
const NOT_THE_LINE = "a, button, summary, details, blockquote, pre, kbd";
const NOT_ON_BULLET = "a, button, summary, blockquote, pre, kbd";
const UNDER_THE_LINE = ":scope > :is(ul, ol, details, blockquote, pre, div)";
const SUGGESTIONS_LABEL = /^(?:🟠|❔)(?:\s*Suggestions)?$/u;
const HOVER_MARK = "data-reply-style-open-line";

function place(li: Element): number {
  const list = li.parentElement as HTMLOListElement;
  return (list.start || 1) + [...list.children].indexOf(li);
}

/** The text of an item's own line, without what is nested under it. */
function lineText(li: Element): string {
  const first = li.querySelector(":scope > p:first-child");
  if (first) return first.textContent ?? "";
  let text = "";
  for (const node of li.childNodes) {
    if (node instanceof Element && node.matches("ul, ol, details, blockquote, pre, div, p")) break;
    text += node.textContent ?? "";
  }
  return text;
}

function titleOf(li: Element): string {
  const bold = li.querySelector(":scope > strong, :scope > p:first-child > strong");
  return cleanLabel(bold?.textContent ?? lineText(li));
}

/** Whether the pointer is on the item's own text rather than on what is nested under it. */
function onOwnLine(event: MouseEvent, li: Element, target: Element): boolean {
  const first = li.querySelector(":scope > p:first-child");
  if (first) return first.contains(target);
  const under = li.querySelector(UNDER_THE_LINE);
  return !under || event.clientY < under.getBoundingClientRect().top;
}

/** The question and option a click landed on, or null when it was not on an open option's own line. */
export function optionAt(event: MouseEvent, threadId: string): Picked | null {
  const target = event.target;
  if (!(target instanceof Element) || target.closest(NOT_THE_LINE)) return null;
  const li = target.closest("[data-markdown-preview] > ol > li > ol > li");
  const parent = li?.parentElement?.parentElement;
  if (!li || !parent || !li.querySelector(OPEN_BOX) || !parent.querySelector(OPEN_BOX)) return null;
  const id = li.closest("[data-timeline-row-id]")?.getAttribute("data-timeline-row-id") ?? "";
  if (!id.startsWith(`${threadId}:assistant:`) || !onOwnLine(event, li, target)) return null;
  return { question: place(parent), option: place(li), title: titleOf(parent), label: cleanLabel(lineText(li)) };
}

/** The open bullet whose own line the pointer is on, in a reply or its progress spoiler. */
function openLineAt(event: MouseEvent, threadId: string): Element | null {
  const target = event.target;
  if (!(target instanceof Element) || target.closest(NOT_ON_BULLET)) return null;
  const li = target.closest("[data-markdown-preview] ul > li");
  if (!li || !li.querySelector(OPEN_BOX)) return null;
  const id = li.closest("[data-timeline-row-id]")?.getAttribute("data-timeline-row-id") ?? "";
  if (!id.startsWith(`${threadId}:assistant:`)) return null;
  return onOwnLine(event, li, target) ? li : null;
}

/** What the line is called in the draft: the section is known only by its label's text. */
function kindOf(li: Element): string {
  const label = li.parentElement?.previousElementSibling;
  return label?.tagName === "P" && SUGGESTIONS_LABEL.test((label.textContent ?? "").trim()) ? "Suggestion" : "Not done";
}

export function Answers() {
  const composer = useComposer();
  const { values } = useSettings();
  const on = valueOf((values ?? {}) as Record<string, unknown>, "answers") === true;
  const threadId = composer.scope.kind === "thread" ? composer.scope.threadId : null;
  useEffect(() => {
    if (!on || !threadId) return;
    const write = (edit: (text: string) => string) => {
      composer.replace((current) => {
        const text = edit(current.text);
        const mentions = moveMentions(current.mentions, current.text, text);
        return mentions ? { text, mentions } : current;
      });
      // On a touch screen focus would open the keyboard over the reply being read.
      if (window.matchMedia("(hover: hover)").matches) composer.focus();
    };
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const picked = window.getSelection();
      if (picked && !picked.isCollapsed) return;
      const hit = optionAt(event, threadId);
      if (hit) return write((text) => toggleAnswer(text, hit));
      const open = openLineAt(event, threadId);
      if (open) {
        const line = `${kindOf(open)}: ${plainLine(lineText(open))}`;
        write((text) => toggleLine(text, line));
      }
    };
    // CSS cannot tell a bullet's own line from what is under it, so the hovered line carries a mark.
    let marked: Element | null = null;
    const mark = (li: Element | null) => {
      if (li === marked) return;
      marked?.removeAttribute(HOVER_MARK);
      li?.setAttribute(HOVER_MARK, "");
      marked = li;
    };
    const onMove = (event: MouseEvent) => mark(openLineAt(event, threadId));
    document.addEventListener("click", onClick);
    document.addEventListener("mousemove", onMove, { passive: true });
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("mousemove", onMove);
      mark(null);
    };
  }, [composer, on, threadId]);
  return null;
}
