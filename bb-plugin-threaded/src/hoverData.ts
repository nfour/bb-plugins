// What an open card reads from the backend, cached per thread. No request until a card asks.
import { useEffect, useReducer, useSyncExternalStore } from "react";
import { useRpc, type PluginSidebarThread } from "@get-bb/plugin-sdk/app";
import type { rpcContract } from "../server";
import type { ThreadDetails, ThreadMessage, ThreadWork } from "./shared";
import { createFeed, type Feed } from "./messageFeed";

type Rpc = ReturnType<typeof useRpc<typeof rpcContract>>;
type Thread = PluginSidebarThread;

const DETAILS_WAIT = 120;
const MAX_KEPT = 100;
export const details = new Map<string, ThreadDetails>();

/** The model and usage of a thread, read once per update of it, and only once the card has rested on it. */
export function useDetails(rpc: Rpc, id: string, updatedAt: number) {
  const key = `${id}:${updatedAt}`;
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (details.has(key)) return;
    let live = true;
    const timer = setTimeout(() => {
      rpc.call("thread_details", { id }).then(
        (result) => {
          if (details.size >= MAX_KEPT) details.delete(details.keys().next().value as string);
          details.set(key, result);
          if (live) repaint();
        },
        () => undefined,
      );
    }, DETAILS_WAIT);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [rpc, id, key]);
  const exact = details.get(key);
  if (exact) return exact;
  // While a working thread's newest numbers load, its last ones are close.
  let previous: ThreadDetails | undefined;
  for (const [saved, value] of details) if (saved.startsWith(`${id}:`)) previous = value;
  return previous;
}

const works = new Map<string, ThreadWork>();

/** Changes and pull requests, read once per update of a thread after the card has rested on it. */
export function useWork(rpc: Rpc, thread: Thread, stamp: number, environmentIds: readonly string[], on: boolean) {
  const key = `${thread.id}:${stamp}`;
  const ids = environmentIds.join(",");
  const [, repaint] = useReducer((count: number) => count + 1, 0);
  useEffect(() => {
    if (!on || works.has(key)) return;
    let live = true;
    const timer = setTimeout(() => {
      rpc.call("thread_work", { id: thread.id, environmentId: thread.environment?.id ?? null, environmentIds: ids ? ids.split(",") : [] }).then(
        (result) => {
          if (works.size >= MAX_KEPT) works.delete(works.keys().next().value as string);
          works.set(key, result);
          if (live) repaint();
        },
        () => undefined,
      );
    }, DETAILS_WAIT);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [rpc, key, ids, on, thread.id, thread.environment?.id]);
  const exact = works.get(key);
  if (exact) return exact;
  let previous: ThreadWork | undefined;
  for (const [saved, value] of works) if (saved.startsWith(`${thread.id}:`)) previous = value;
  return previous;
}

const feeds = new Map<string, Feed<ThreadMessage[]>>();

/** The latest messages, on their own request so they do not wait for git. */
const FEED_TIMES = { first: DETAILS_WAIT, wait: 700, most: 3000, settle: 2000 };
const sameMessages = (a: readonly ThreadMessage[], b: readonly ThreadMessage[]) =>
  a.length === b.length && a.every((message, index) => message.seq === b[index]!.seq && message.text === b[index]!.text && message.role === b[index]!.role && message.answer === b[index]!.answer && message.label === b[index]!.label && message.attached === b[index]!.attached && message.fromThread === b[index]!.fromThread && message.queuedId === b[index]!.queuedId && message.sendAt === b[index]!.sendAt);

function feedFor(rpc: Rpc, id: string, limit: number) {
  const key = `${id}:${limit}`;
  let feed = feeds.get(key);
  if (feed) {
    // Most recently used last, so the oldest is what falls out.
    feeds.delete(key);
    feeds.set(key, feed);
    return feed;
  }
  // Another count of the same thread shows at once while this one loads.
  let nearest: ThreadMessage[] | undefined;
  for (const [saved, other] of feeds) if (saved.startsWith(`${id}:`)) nearest = other.get() ?? nearest;
  feed = createFeed(() => rpc.call("thread_messages", { id, limit }), FEED_TIMES, sameMessages, nearest?.slice(-limit));
  feeds.set(key, feed);
  if (feeds.size > MAX_KEPT) feeds.delete(feeds.keys().next().value as string);
  return feed;
}

/** Reads a thread's messages again now: a queued send changes nothing else the card can see. */
export function refreshMessages(id: string) {
  for (const [key, feed] of feeds) if (key.startsWith(`${id}:`)) feed.poke();
}

/** `change` is anything that says the thread moved; every change gets a read, however closely they come. */
export function useMessages(rpc: Rpc, id: string, change: string, limit: number, on: boolean) {
  const feed = feedFor(rpc, id, limit);
  const value = useSyncExternalStore(feed.subscribe, feed.get);
  useEffect(() => {
    if (on) feed.poke();
  }, [feed, change, on]);
  return value;
}
