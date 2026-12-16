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
