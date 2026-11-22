// The working path's colour phase. Rows mount at different times, so each animation is put on the same clock:
// every line in the chain then brightens and dims together. No timers; the browser runs the animation.
type Phased = Pick<Animation, "startTime"> & { animationName?: string };

export function syncPhase(root: { getAnimations(options: { subtree: boolean }): Phased[] } | null | undefined) {
  if (!root) return;
  for (const animation of root.getAnimations({ subtree: true })) {
    if (animation.animationName?.startsWith("threaded-phase") && animation.startTime !== 0) animation.startTime = 0;
  }
}

/** Anything that starts phasing later (a row scrolled in, an icon swapped, the hover card) joins the one clock. */
export function attachPhaseSync(target: Pick<EventTarget, "addEventListener" | "removeEventListener">) {
  const onStart = (event: Event) => {
    if (!(event as AnimationEvent).animationName?.startsWith("threaded-phase")) return;
    syncPhase(event.target as unknown as Parameters<typeof syncPhase>[0]);
  };
  target.addEventListener("animationstart", onStart, true);
  return () => target.removeEventListener("animationstart", onStart, true);
}
