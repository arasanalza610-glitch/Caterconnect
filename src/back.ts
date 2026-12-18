import { useEffect, useRef, useSyncExternalStore } from "react";

// One back action at a time, owned by whichever screen is open, shown once in the
// pinned bar at the top of the app.
type Entry = { id: number; label: string; run: () => void; title?: string } | null;

let current: Entry = null;
let seq = 0;
const subs = new Set<() => void>();

function emit() {
  subs.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

function getSnapshot() {
  return current;
}

export function useBack() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useBackHandler(label: string, run: (() => void) | null | undefined, title?: string) {
  const held = useRef(run);
  held.current = run ?? null;
  const active = !!run;

  useEffect(() => {
    if (!active) return;
    const id = ++seq;
    current = {
      id,
      label,
      title,
      run: () => {
        held.current?.();
      },
    };
    emit();
    return () => {
      if (current && current.id === id) {
        current = null;
        emit();
      }
    };
  }, [active, label, title]);
}

// The phone's own back button and the browser's back both arrive as popstate.
// A programmatic popstate (the business page keeps its id in the URL) is marked
// so it is not mistaken for the person pressing back.
let syntheticPops = 0;

export function firePop() {
  syntheticPops += 1;
  window.dispatchEvent(new PopStateEvent("popstate"));
}

// The phone's own back walks the app's own screens. One guard entry is always held,
// so a back press arrives here instead of leaving the app: with internal history it
// goes there and re-arms, at a root tab the first press only eats the guard and the
// next one closes the app, which is what Android does everywhere else.
export function HardwareBack({ run }: { run: (() => void) | null }) {
  const held = useRef(run);
  held.current = run;
  const guarded = useRef(false);
  const mayExit = useRef(false);

  useEffect(() => {
    const guard = () => {
      window.history.pushState({ ccBack: 1 }, "");
      guarded.current = true;
    };
    const onPop = () => {
      // A popstate the app fired itself (the business page keeps its id in the
      // URL) is not the person pressing back.
      if (syntheticPops > 0) {
        syntheticPops -= 1;
        return;
      }
      guarded.current = false;
      const fn = held.current;
      if (fn) {
        fn();
        mayExit.current = false;
        guard();
        return;
      }
      // At a root tab. The guard is eaten once so he is not thrown out mid-use;
      // the next press, with no guard left, closes the app.
      if (mayExit.current) {
        mayExit.current = false;
        return;
      }
      mayExit.current = true;
      guard();
    };
    guard();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Going deeper into the app always starts the count again.
  useEffect(() => {
    if (run) mayExit.current = false;
  }, [run]);

  return null;
}
