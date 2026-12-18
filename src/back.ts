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

// The phone's own back walks the app's own screens. One history entry is always
// held, so a back press arrives here instead of leaving the app: with somewhere to
// go it goes there, at a root tab it holds him in the app once and lets the next
// press close the app, which is the normal Android behaviour.
export function HardwareBack({ run }: { run: (() => void) | null }) {
  const held = useRef(run);
  held.current = run;
  const trapped = useRef(false);
  const lastRootPop = useRef(0);

  useEffect(() => {
    const arm = () => {
      if (trapped.current) return;
      window.history.pushState({ ccBack: 1 }, "");
      trapped.current = true;
    };
    const onPop = () => {
      // A popstate the app fired itself (the business page keeps its id in the
      // URL) is not the person pressing back.
      if (syntheticPops > 0) {
        syntheticPops -= 1;
        return;
      }
      trapped.current = false;
      const fn = held.current;
      if (fn) {
        fn();
        arm();
        return;
      }
      // At a root tab: the first press keeps him in, the second one closes.
      const now = Date.now();
      if (now - lastRootPop.current < 2000) {
        lastRootPop.current = 0;
        return;
      }
      lastRootPop.current = now;
      arm();
    };
    arm();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return null;
}
