import React from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SCREEN } from '../theme';

/**
 * Windows you can move and resize: YouTube, the camera box and the side panels
 * (mail, Ask AI, feeds, trips, photos). You drag them on the phone's copy of
 * the glasses, or say "move window to the top left", "window bigger".
 * Where you put each one is remembered.
 */

/** extra: added height (unscaled HUD pixels), for a taller YouTube window. */
/** zoom: magnifies what's inside the window (pinch on the phone), around zox/zoy (0-1 across/down). */
export type Place = { dx: number; dy: number; scale: number; extra?: number; zoom?: number; zox?: number; zoy?: number };
export const ZOOM_MAX = 4;
export type Rect = { x: number; y: number; w: number; h: number };
/** Where the window sits before it's moved: distance from the HUD's edges. */
export type Anchor = { left?: number; right?: number; top: number };

const KEY = 'yb.windows.v1';
const MIN = 0.5, MAX = 1.8;
const HOME: Place = { dx: 0, dy: 0, scale: 1 };

let places: Record<string, Place> = {};
/** Windows on screen now, with where they'd be if never moved (unscaled). */
const mounted = new Map<string, Rect & { extra: number; fixed?: boolean }>();
const listeners = new Set<() => void>();
let version = 0;
const notify = () => { version++; listeners.forEach(l => l()); };

AsyncStorage.getItem(KEY).then(v => { if (v) { try { places = JSON.parse(v) ?? {}; notify(); } catch {} } }).catch(() => {});
let saveTimer: any = null;
const save = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => AsyncStorage.setItem(KEY, JSON.stringify(places)).catch(() => {}), 400);
};

export const placeOf = (id: string): Place => places[id] ?? HOME;

/** Height before any added extra. */
const plainH = (base: Rect & { extra: number }) => base.h - base.extra;

/** Keeps the whole window inside the screen: never bigger than it, never past its edges. */
function fit(base: Rect & { extra: number }, p: Place): Place {
  let extra = Math.max(0, p.extra ?? 0);
  const hh = plainH(base);
  let scale = Math.max(MIN, Math.min(MAX, SCREEN.w / base.w, SCREEN.h / hh, p.scale));
  if ((hh + extra) * scale > SCREEN.h) extra = Math.max(0, SCREEN.h / scale - hh);
  const w = base.w * scale, h = (hh + extra) * scale;
  const x = Math.max(0, Math.min(SCREEN.w - w, base.x + p.dx));
  const y = Math.max(0, Math.min(SCREEN.h - h, base.y + p.dy));
  const zoom = Math.max(1, Math.min(ZOOM_MAX, p.zoom ?? 1));
  const zf = zoom > 1.02 ? { zoom, zox: Math.max(0, Math.min(1, p.zox ?? 0.5)), zoy: Math.max(0, Math.min(1, p.zoy ?? 0.5)) } : {};
  return { dx: x - base.x, dy: y - base.y, scale, ...(extra ? { extra } : {}), ...zf };
}

export function setPlace(id: string, p: Place, persist = true) {
  const base = mounted.get(id);
  if (base?.fixed) return; // shown, but not movable right now (the full-screen camera)
  places = { ...places, [id]: base ? fit(base, p) : p };
  notify();
  if (persist) save();
}

/** Where the window is now on the HUD. */
export function rectOf(id: string): Rect | null {
  const base = mounted.get(id);
  if (!base) return null;
  const p = base.fixed ? HOME : placeOf(id);
  return { x: base.x + p.dx, y: base.y + p.dy, w: base.w * p.scale, h: (plainH(base) + (p.extra ?? 0)) * p.scale };
}

/** The window under a point on the HUD (the smallest one, if they overlap). */
export function windowAt(x: number, y: number): string | null {
  let best: string | null = null, area = Infinity;
  for (const id of mounted.keys()) {
    const r = rectOf(id);
    if (!r || x < r.x || x > r.x + r.w || y < r.y || y > r.y + r.h) continue;
    if (r.w * r.h < area) { area = r.w * r.h; best = id; }
  }
  return best;
}

/** The biggest window on screen: the one "move window" means. */
export function mainWindow(skip?: string): string | null {
  let best: string | null = null, area = 0;
  for (const id of mounted.keys()) {
    // The time and "Say Yo Banana" can be moved, but they're never the open window.
    if (id === skip || id === 'clock' || id === 'mic') continue;
    const r = rectOf(id);
    if (r && r.w * r.h > area) { area = r.w * r.h; best = id; }
  }
  return best;
}

export type Spot = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'center' | 'left' | 'right' | 'top' | 'bottom';

/** "move window to the top left": puts the main window in that spot. */
export function moveMain(spot: Spot): boolean {
  const id = mainWindow();
  const base = id ? mounted.get(id) : null;
  if (!id || !base) return false;
  const p = placeOf(id);
  const r = rectOf(id)!;
  const w = r.w, h = r.h, m = 50;
  const x = spot.includes('left') ? m : spot.includes('right') ? SCREEN.w - m - w : (SCREEN.w - w) / 2;
  const y = spot.includes('top') ? 130 : spot.includes('bottom') ? SCREEN.h - m - h : (SCREEN.h - h) / 2;
  setPlace(id, { ...p, dx: x - base.x, dy: y - base.y });
  return true;
}

/** "window bigger" / "smaller": grows or shrinks the main window, keeping its middle in place. */
export function resizeMain(factor: number): boolean {
  const id = mainWindow();
  const base = id ? mounted.get(id) : null;
  if (!id || !base) return false;
  const p = placeOf(id);
  const scale = Math.max(MIN, Math.min(MAX, p.scale * factor));
  const hh = plainH(base) + (p.extra ?? 0);
  const cx = base.x + p.dx + (base.w * p.scale) / 2, cy = base.y + p.dy + (hh * p.scale) / 2;
  setPlace(id, { ...p, scale, dx: cx - (base.w * scale) / 2 - base.x, dy: cy - (hh * scale) / 2 - base.y });
  return true;
}

/** "reset windows": everything back where it started. */
export function resetWindows() {
  places = {};
  notify();
  save();
}

/** Re-renders only when this one window's place changes (smooth dragging). */
function usePlace(id: string): Place {
  return React.useSyncExternalStore(
    l => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => places[id] ?? HOME,
    () => places[id] ?? HOME,
  );
}

export function useWindowsVersion() {
  return React.useSyncExternalStore(
    l => { listeners.add(l); return () => { listeners.delete(l); }; },
    () => version,
    () => version,
  );
}

/**
 * Wraps a window. `anchor` says where it normally sits (as its slot puts it);
 * the window is moved and scaled from there.
 */
export function Movable({ id, anchor, fixed, children }: { id: string; anchor: Anchor; fixed?: boolean; children: React.ReactNode }) {
  const placed = usePlace(id);
  const p = fixed ? HOME : placed;
  const extra = p.extra ?? 0;
  // The added height this render was drawn with, so the measured size can be split back.
  const extraRef = React.useRef(extra);
  extraRef.current = extra;
  const [size, setSize] = React.useState<{ w: number; h: number; extra: number } | null>(null);
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!size || Math.abs(size.w - width) > 1 || Math.abs(size.h - height) > 1) setSize({ w: width, h: height, extra: extraRef.current });
  };
  React.useEffect(() => {
    if (!size) return;
    const x = anchor.left !== undefined ? anchor.left : SCREEN.w - (anchor.right ?? 0) - size.w;
    mounted.set(id, { x, y: anchor.top, w: size.w, h: size.h, extra: size.extra, fixed: !!fixed });
    return () => { mounted.delete(id); };
  }, [id, fixed, size?.w, size?.h, size?.extra, anchor.left, anchor.right, anchor.top]);
  const moved = p.dx || p.dy || p.scale !== 1;
  const zoom = p.zoom ?? 1, zox = p.zox ?? 0.5, zoy = p.zoy ?? 0.5;
  return (
    <ExtraCtx.Provider value={extra}>
     <IdCtx.Provider value={id}>
      <View
        onLayout={onLayout}
        style={moved ? { transformOrigin: 'top left', transform: [{ translateX: p.dx }, { translateY: p.dy }, { scale: p.scale }] } : undefined}
      >
        {/* Always the same wrappers, so zooming never reloads what's inside (a playing video). */}
        <View style={{ overflow: 'hidden' }}>
          <View style={zoom > 1 ? { transformOrigin: `${zox * 100}% ${zoy * 100}%`, transform: [{ scale: zoom }] } : undefined}>
            {children}
          </View>
        </View>
      </View>
     </IdCtx.Provider>
    </ExtraCtx.Provider>
  );
}

/**
 * Taps from the phone's copy, passed to what's inside a window (RN can't fake a real
 * touch there). fx/fy: where across and down the window, 0-1, before any zoom.
 */
type TapHandler = (fx: number, fy: number) => void;
const tapHandlers = new Map<string, TapHandler>();
const IdCtx = React.createContext('');
export function useWindowTap(handler: TapHandler) {
  const id = React.useContext(IdCtx);
  const ref = React.useRef(handler);
  ref.current = handler;
  React.useEffect(() => {
    if (!id) return;
    const h: TapHandler = (x, y) => ref.current(x, y);
    tapHandlers.set(id, h);
    return () => { if (tapHandlers.get(id) === h) tapHandlers.delete(id); };
  }, [id]);
}
export const tapWindow = (id: string, fx: number, fy: number) => {
  const h = tapHandlers.get(id);
  if (!h) return false;
  h(fx, fy);
  return true;
};

/** Added height for the window this is inside (a taller YouTube box). */
const ExtraCtx = React.createContext(0);
export const useWindowExtra = () => React.useContext(ExtraCtx);

/** Which screen is showing, so a side panel remembers its place per screen. */
export const ScreenIdCtx = React.createContext('');
