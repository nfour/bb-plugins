// The accordion for folds. Runs only for the fold's duration, on the rows already mounted; no React state.
type Run = { from: number; to: number };

const DURATION = 160;
const EASING = "cubic-bezier(0.2, 0, 0, 1)";

const stillMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A capped section moves as one box; its rows move on their own only when the fold is inside it. */
function targets(list: HTMLElement, run: Run) {
  const inRun = (value: string | undefined) => {
    const index = Number(value);
    return index >= run.from && index < run.to;
  };
  const holder = (element: HTMLElement) => element.parentElement?.closest<HTMLElement>("[data-threaded-cap]");
  const out = [...list.querySelectorAll<HTMLElement>("[data-threaded-cap]")].filter((box) => {
    const outer = holder(box);
    return inRun(box.dataset.threadedCap) && !(outer && inRun(outer.dataset.threadedCap));
  });
  for (const item of list.querySelectorAll<HTMLElement>("[data-threaded-index]")) {
    if (!inRun(item.dataset.threadedIndex)) continue;
    const box = holder(item);
    if (!box || !inRun(box.dataset.threadedCap)) out.push(item);
  }
  return out;
}

function run(elements: readonly HTMLElement[], frames: (height: number) => Keyframe[], fill: FillMode) {
  const heights = elements.map((element) => element.offsetHeight);
  return elements.map((element, index) => {
    element.dataset.folding = "";
    const animation = element.animate(frames(heights[index]!), { duration: DURATION, easing: EASING, fill });
    const clear = () => delete element.dataset.folding;
    animation.addEventListener("finish", clear);
    animation.addEventListener("cancel", clear);
    return animation;
  });
}

/** Shrinks the rows, then lets the fold happen. `done` runs exactly once. */
export function collapse(list: HTMLElement, range: Run, done: () => void) {
  const elements = stillMotion() ? [] : targets(list, range);
  if (elements.length === 0) return done();
  const animations = run(elements, (height) => [{ height: `${height}px` }, { height: "0px" }], "forwards");
  const finish = () => {
    done();
    // Anything the fold did not unmount gets its height back.
    requestAnimationFrame(() => animations.forEach((animation) => animation.cancel()));
  };
  void Promise.allSettled(animations.map((animation) => animation.finished)).then(finish);
}

export function expand(list: HTMLElement, range: Run) {
  if (stillMotion()) return;
  run(targets(list, range), (height) => [{ height: "0px" }, { height: `${height}px` }], "none");
}

/** A card's list growing or shrinking with a fold inside it, in step with the fold's rows. */
export function resizeBox(box: HTMLElement, from: number, to: number) {
  if (stillMotion() || from === to) return null;
  return box.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: DURATION, easing: EASING, fill: "forwards" });
}

/** A whole box opening from nothing or shutting to nothing, like a fold: a hover card's list under its pill. `done` runs once. */
export function slideBox(box: HTMLElement, opening: boolean, done?: () => void) {
  if (stillMotion()) return done?.();
  const height = box.offsetHeight;
  box.dataset.folding = "";
  const frames = opening ? [{ height: "0px" }, { height: `${height}px` }] : [{ height: `${height}px` }, { height: "0px" }];
  const animation = box.animate(frames, { duration: DURATION, easing: EASING, fill: opening ? "none" : "forwards" });
  const end = () => delete box.dataset.folding;
  animation.finished.then(
    () => {
      end();
      done?.();
    },
    end,
  );
}
