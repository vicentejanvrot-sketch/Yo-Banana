import React from 'react';

/** The map window: "big map" fills most of the view, "zoom map in/out" shows less or more around you. */
type MapView = { big: boolean; zoom: number };
let state: MapView = { big: false, zoom: 0 };
const listeners = new Set<() => void>();
const set = (p: Partial<MapView>) => { state = { ...state, ...p }; listeners.forEach(l => l()); };

export const setMapBig = (big: boolean) => set({ big });
export const getMapBig = () => state.big;
export const toggleMapBig = () => set({ big: !state.big });
/** One step closer (+1) or further out (-1); from 2 steps out to 2 steps in. */
export const zoomMap = (step: number) => set({ zoom: Math.max(-2, Math.min(2, state.zoom + step)) });

export function useMapView() {
  return React.useSyncExternalStore(
    l => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => state,
    () => state,
  );
}
