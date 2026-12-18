import React from 'react';

/**
 * The map window: "big map" fills most of the view, "zoom map in/out" shows less or
 * more around you. Pinching on the phone's map sets any zoom in between, and dragging
 * it moves the map away from you (pan, in metres east and north); "re-centre" brings it back.
 */
type MapView = { big: boolean; zoom: number; panE: number; panN: number; satellite: boolean; traffic: boolean };
let state: MapView = { big: false, zoom: 0, panE: 0, panN: 0, satellite: false, traffic: false };
const listeners = new Set<() => void>();
const set = (p: Partial<MapView>) => { state = { ...state, ...p }; listeners.forEach(l => l()); };

export const ZOOM_MIN = -3, ZOOM_MAX = 3;
const clampZoom = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
export const setMapBig = (big: boolean) => set({ big });
export const getMapBig = () => state.big;
export const toggleMapBig = () => set({ big: !state.big });
/** One step closer (+1) or further out (-1). */
export const zoomMap = (step: number) => set({ zoom: clampZoom(Math.round(state.zoom) + step) });
/** Any zoom, from a pinch. */
export const setMapZoom = (zoom: number) => set({ zoom: clampZoom(zoom) });
export const getMapView = () => state;
/** Move the map's centre this many metres east and north of where you are (at most 5 km away). */
export const setMapPan = (panE: number, panN: number) => {
  const d = Math.hypot(panE, panN), k = d > 5000 ? 5000 / d : 1;
  set({ panE: panE * k, panN: panN * k });
};
/** Satellite photos (with street names) or the plain dark map; traffic on top of either. */
export const setMapSatellite = (satellite: boolean) => set({ satellite });
export const setMapTraffic = (traffic: boolean) => set({ traffic });
export const recenterMap = () => set({ panE: 0, panN: 0 });
/** Metres across a map this many pixels wide (matches the Apple Maps camera height used). */
export const metresPerPixel = (zoom: number) => (420 * Math.pow(2, -zoom)) / 380;

export function useMapView() {
  return React.useSyncExternalStore(
    l => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => state,
    () => state,
  );
}
