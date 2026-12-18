import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Where the whole picture sits on the glasses. Some parts of the glasses'
 * view are hard to see (often the bottom), so everything can be nudged up,
 * down, left or right, and shrunk or grown. Remembered between starts.
 */
export type CanvasPlace = { dx: number; dy: number; scale: number };

const KEY = 'yb.canvas.v1';
const HOME: CanvasPlace = { dx: 0, dy: 0, scale: 1 };
const STEP = 30;
let place: CanvasPlace = HOME;
const listeners = new Set<() => void>();
const set = (p: CanvasPlace) => {
  place = {
    dx: Math.max(-400, Math.min(400, p.dx)),
    dy: Math.max(-300, Math.min(300, p.dy)),
    scale: Math.max(0.6, Math.min(1.1, Math.round(p.scale * 100) / 100)),
  };
  listeners.forEach(l => l());
  AsyncStorage.setItem(KEY, JSON.stringify(place)).catch(() => {});
};
AsyncStorage.getItem(KEY).then(v => {
  if (!v) return;
  try { place = { ...HOME, ...JSON.parse(v) }; listeners.forEach(l => l()); } catch {}
}).catch(() => {});

export type Nudge = 'up' | 'down' | 'left' | 'right';
export function nudgeCanvas(d: Nudge, steps = 1) {
  const s = STEP * steps;
  set({ ...place, dx: place.dx + (d === 'left' ? -s : d === 'right' ? s : 0), dy: place.dy + (d === 'up' ? -s : d === 'down' ? s : 0) });
}
export function scaleCanvas(factor: number) { set({ ...place, scale: place.scale * factor }); }
export function resetCanvas() { set(HOME); }

export function useCanvas(): CanvasPlace {
  return React.useSyncExternalStore(
    l => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => place,
    () => place,
  );
}
