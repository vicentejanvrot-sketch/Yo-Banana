import React from 'react';

/** The compass strip at the top stays hidden until you say "show compass". */
let shown = false;
const listeners = new Set<() => void>();
export function setCompassShown(v: boolean) {
  if (shown === v) return;
  shown = v;
  listeners.forEach(l => l());
}
export function useCompassShown() {
  return React.useSyncExternalStore(
    l => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => shown,
    () => shown,
  );
}
