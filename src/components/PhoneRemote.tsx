import React from 'react';
import { PanResponder, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Accelerometer } from 'expo-sensors';
import { SCREEN } from '../theme';
import { useCanvas, nudgeCanvas, scaleCanvas, resetCanvas } from './Canvas';
import { windowAt, rectOf, placeOf, setPlace, useWindowsVersion, mainWindow, tapWindow, type Place } from './Movable';
import { C } from '../theme';
import { HText } from './Primitives';
import { VoiceBar, ClockWeather, MicStatus, MapBlock } from './Widgets';
import { useSettings } from '../settings/Settings';
import { useCamera } from '../camera/Camera';
import { useYouTube } from '../youtube/YouTube';
import { useLive } from '../live/LiveData';
import { toggleMapBig, getMapBig, getMapView, setMapZoom, setMapPan, recenterMap, metresPerPixel, useMapView, setMapSatellite, setMapTraffic } from './mapView';
import { GlassesMirror, mirrorSupported } from '../../modules/glasses-display';

/**
 * What the phone shows while the glasses have their own screen: the phone
 * stays upright and works as a remote. The HUD itself is on the glasses.
 */
export type RemoteKey = 'photo' | 'video' | 'stop' | 'camera' | 'next' | 'home' | 'side' | 'full' | 'settings';

function Key({ label, onPress, primary, alert }: { label: string; onPress: () => void; primary?: boolean; alert?: boolean }) {
  const color = alert ? C.alert : primary ? C.accent : C.rule;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({
      flexBasis: '47%', flexGrow: 1, margin: 6, paddingVertical: 22, alignItems: 'center',
      borderWidth: 1.5, borderColor: color, backgroundColor: pressed ? 'rgba(242,238,227,0.12)' : 'transparent',
    })}>
      <HText style={{ fontSize: 19, fontWeight: '600', color: alert ? C.alert : primary ? C.accent : C.text }}>{label}</HText>
    </Pressable>
  );
}

export function PhoneRemote({ screenTitle, side, onKey }: { screenTitle: string; side: boolean; onKey: (k: RemoteKey) => void }) {
  const { t } = useSettings();
  const cam = useCamera();
  const rec = !!cam?.state.recording;
  // A live copy of the glasses on the phone; the buttons stay a tap away.
  const [keys, setKeys] = React.useState(!mirrorSupported);
  // The phone's layout stays upright; only the copy of the glasses turns when the phone does.
  // Measure the phone's own screen: while the glasses are plugged in, the window size
  // React Native reports can be the glasses' screen, which pushed everything off the phone.
  const win = useWindowDimensions();
  const [box, setBox] = React.useState<{ width: number; height: number } | null>(null);
  const [headH, setHeadH] = React.useState(120);
  const turn = useDeviceTurn();
  const [dragging, setDragging] = React.useState(false);
  useWindowsVersion();
  const shown = mainWindow('map');
  const measure = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0 && (!box || Math.abs(box.width - width) > 1 || Math.abs(box.height - height) > 1)) setBox({ width, height });
  };
  const rootStyle = { position: 'absolute' as const, left: 0, top: 0, right: 0, bottom: 0, backgroundColor: C.bg };
  if (mirrorSupported && !box) return <View style={rootStyle} onLayout={measure} />;
  const phone = box ?? { width: Math.min(win.width, win.height), height: Math.max(win.width, win.height) };
  const buttons = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      <Key label={t.remotePhoto} primary onPress={() => onKey('photo')} />
      {rec
        ? <Key label={t.remoteStop} alert onPress={() => onKey('stop')} />
        : <Key label={t.remoteVideo} primary onPress={() => onKey('video')} />}
      <Key label={t.remoteCamera} onPress={() => onKey('camera')} />
      <Key label={t.remoteNext} onPress={() => onKey('next')} />
      <Key label={t.remoteHome} onPress={() => onKey('home')} />
      <Key label={side ? t.remoteFull : t.remoteSide} onPress={() => onKey(side ? 'full' : 'side')} />
      <Key label={t.remoteSettings} onPress={() => onKey('settings')} />
    </View>
  );
  if (mirrorSupported && turn !== 0) {
    // Phone held sideways: the copy fills the phone, turned to stay upright.
    const long = Math.max(phone.width, phone.height), short = Math.min(phone.width, phone.height);
    const copyW = Math.min(long - 40, (short - 20) * 16 / 9);
    const copyH = copyW * 9 / 16;
    if (shown && shown.startsWith('youtube')) {
      // Watching YouTube: the video goes wide and fills the sideways phone.
      // As wide as fits while the whole video (16:9) stays in view.
      const hh = short - 24, ww = Math.min(long - 24, hh * 16 / 9 * 0.95);
      return (
        <View style={rootStyle} onLayout={measure}>
          <View style={{ position: 'absolute', left: (phone.width - ww) / 2, top: (phone.height - hh) / 2, width: ww, height: hh, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${turn}deg` }] }}>
            <WindowCopy width={ww} maxHeight={hh} onDragging={setDragging} bare turn={turn} center={{ x: phone.width / 2, y: phone.height / 2 }} />
          </View>
        </View>
      );
    }
    return (
      <View style={rootStyle} onLayout={measure}>
        <View style={{ position: 'absolute', left: (phone.width - copyW) / 2, top: (phone.height - copyH) / 2, width: copyW, height: copyH, borderWidth: 1, borderColor: C.rule, transform: [{ rotate: `${turn}deg` }] }}>
          <GlassesMirror style={{ flex: 1 }} />
          <DragPad turn={turn} />
        </View>
      </View>
    );
  }
  if (mirrorSupported) {
    // Upright phone: one frame fills the first screen, with the time and "Say Yo Banana"
    // at its top and the open window under them. Scroll down for the map, screen
    // position and buttons. The frame stays clear of the camera notch and home bar.
    const top = 58, bottom = 30, side = 10;
    const frameW = phone.width - side * 2, frameH = phone.height - top - bottom;
    const mapW = phone.width - 32, mapH = Math.round(mapW * 260 / 380);
    return (
      <View style={rootStyle} onLayout={measure}>
        <ScrollView scrollEnabled={!dragging} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 60 }}>
          <View style={{ height: phone.height, paddingTop: top, paddingHorizontal: side }}>
            <View style={{ width: frameW, height: frameH, overflow: 'hidden' }}>
              <View onLayout={e => { const h = Math.round(e.nativeEvent.layout.height); if (h > 0 && Math.abs(h - headH) > 1) setHeadH(h); }}
                style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingTop: 12, paddingBottom: 14, paddingHorizontal: 14 }}>
                <View style={{ flexShrink: 1, paddingRight: 8 }}><ClockWeather fontSize={17} /></View>
                <View style={{ marginTop: 4 }}><MicStatus fontSize={12} /></View>
              </View>
              <WindowCopy width={frameW} maxHeight={Math.max(120, frameH - headH)} onDragging={setDragging} bare />
              <View pointerEvents="none" style={{ position: 'absolute', left: 12, right: 12, bottom: 12 }}><VoiceBar /></View>
            </View>
          </View>
          <View style={{ marginHorizontal: 16, marginTop: 14 }}><MapTouch width={mapW} height={mapH} onDragging={setDragging} /></View>
          <HText style={{ color: C.muted, fontSize: 13, textAlign: 'center', marginTop: 16, marginHorizontal: 16 }}>{t.remotePortraitHint}</HText>
          <ScreenAdjust label={t.remoteAdjust} />
          <Pressable onPress={() => setKeys(k => !k)} style={{ alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 20 }}>
            <HText mono style={{ color: C.muted, fontSize: 14, letterSpacing: 2 }}>{(keys ? t.remoteHideKeys : t.remoteShowKeys).toUpperCase()}</HText>
          </Pressable>
          {keys ? <View style={{ paddingHorizontal: 18 }}>{buttons}</View> : null}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 70, paddingBottom: 40 }}>
        <View style={{ borderTopWidth: 2, borderTopColor: C.accent, paddingTop: 14, marginHorizontal: 6 }}>
          <HText mono style={{ color: C.accent, fontSize: 13, letterSpacing: 2 }}>{t.remoteTitle.toUpperCase()}</HText>
          <HText style={{ fontSize: 30, fontWeight: '600', marginTop: 6 }}>{screenTitle}</HText>
          <HText style={{ color: C.muted, fontSize: 16, marginTop: 6 }}>{t.remoteHint}</HText>
        </View>
        <View style={{ minHeight: 70, justifyContent: 'center', marginHorizontal: 6, marginVertical: 14 }}>
          <VoiceBar />
        </View>
        {buttons}
      </ScrollView>
    </View>
  );
}

/**
 * Touch layer over the phone's copy of the glasses. Press a window and drag
 * to move it; start near its bottom corners to resize it instead.
 */
/** At most one window update per screen refresh, so dragging stays smooth. */
let pendingFrame: (() => void) | null = null;
function frame(f: () => void) {
  const first = !pendingFrame;
  pendingFrame = f;
  if (first) requestAnimationFrame(() => { const g = pendingFrame; pendingFrame = null; g?.(); });
}

/** Stands for the big map in a drag (it isn't a movable window). */
const BIG_MAP = '__bigmap';

function DragPad({ turn, onDragging }: { turn: number; onDragging?: (on: boolean) => void }) {
  const turnRef = React.useRef(turn);
  turnRef.current = turn;
  const onDragRef = React.useRef(onDragging);
  onDragRef.current = onDragging;
  useWindowsVersion();
  const yt = useYouTube();
  const ytRef = React.useRef(yt);
  ytRef.current = yt;
  const grabbed = React.useRef<{ x: number; y: number } | null>(null);
  const lastMapTap = React.useRef(0);
  const cam = useCamera();
  const camRef = React.useRef(cam);
  camRef.current = cam;
  const camZoomStart = React.useRef(0);
  // The map: pinch zooms it and, when it's big, one finger moves around it.
  const mapStart = React.useRef(getMapView());
  const live = useLive();
  const headingRef = React.useRef(0);
  headingRef.current = live.heading ?? 0;
  const [width, setWidth] = React.useState(0);
  const k = width ? SCREEN.w / width : 1; // HUD pixels per phone pixel
  const kRef = React.useRef(k);
  kRef.current = k;
  // The whole picture may be nudged or shrunk ("move screen up"): undo that to find the window.
  const canvas = useCanvas();
  const cRef = React.useRef(canvas);
  cRef.current = canvas;
  const toHud = (px: number, py: number) => {
    const c = cRef.current, kk = kRef.current;
    return { x: (px * kk - SCREEN.w / 2 - c.dx) / c.scale + SCREEN.w / 2, y: (py * kk - SCREEN.h / 2 - c.dy) / c.scale + SCREEN.h / 2 };
  };
  const toPhone = (x: number, y: number) => ({ x: ((x - SCREEN.w / 2) * canvas.scale + SCREEN.w / 2 + canvas.dx) / k, y: ((y - SCREEN.h / 2) * canvas.scale + SCREEN.h / 2 + canvas.dy) / k });
  const drag = React.useRef<{ id: string; mode: 'move' | 'size'; right: boolean; bottom: boolean; start: Place; rect: { x: number; y: number; w: number; h: number }; pinch?: { dist: number; start: Place; rect: { x: number; y: number; w: number; h: number } } } | null>(null);
  const [active, setActive] = React.useState<string | null>(null);

  const pan = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    // Keep the finger: the page mustn't scroll away in the middle of a drag.
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: e => {
      const { x, y } = toHud(e.nativeEvent.locationX, e.nativeEvent.locationY);
      grabbed.current = { x, y };
      const id = windowAt(x, y);
      const rect = id ? rectOf(id) : null;
      mapStart.current = getMapView();
      if (!id && getMapBig() && y > 240) {
        // The big map isn't a movable window: pinch zooms it, a finger moves around it.
        drag.current = { id: BIG_MAP, mode: 'move', right: false, bottom: false, start: placeOf('map'), rect: { x: 0, y: 240, w: SCREEN.w, h: SCREEN.h - 240 } };
        onDragRef.current?.(true);
        return;
      }
      if (!id || !rect) { drag.current = null; return; }
      // Any corner (about a sixth of the window, at least 90 HUD pixels) resizes.
      const grab = Math.max(90, Math.min(rect.w, rect.h) / 6);
      const top = y < rect.y + grab, bottom = y > rect.y + rect.h - grab;
      const left = x < rect.x + grab, right = x > rect.x + rect.w - grab;
      // Small things (the time, "Say Yo Banana") only move; a corner of a real window resizes it.
      const corner = Math.min(rect.w, rect.h) >= 200 && (top || bottom) && (left || right);
      drag.current = { id, mode: corner ? 'size' : 'move', right, bottom, start: placeOf(id), rect };
      setActive(id);
      onDragRef.current?.(true);
    },
    onPanResponderMove: (e, g) => {
      const d = drag.current;
      if (!d) return;
      // Two fingers: pinch to make the window bigger or smaller around its middle.
      const touches = e.nativeEvent.touches;
      if (touches && touches.length >= 2) {
        const dist = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        if (!d.pinch) { d.pinch = { dist: Math.max(dist, 1), start: placeOf(d.id), rect: rectOf(d.id) ?? d.rect }; camZoomStart.current = camRef.current?.state.zoom ?? 0; return; }
        const p = d.pinch;
        const f = Math.max(0.2, Math.min(5, dist / p.dist));
        // On the camera: pinch zooms the camera instead of resizing the box.
        if (d.id === 'camera' && camRef.current) { camRef.current.setZoom(pinchZoom(camZoomStart.current, f)); return; }
        // On the map: pinch zooms the map, like on the upright phone.
        if (d.id === 'map' || d.id === BIG_MAP) { frame(() => setMapZoom(mapStart.current.zoom + Math.log2(f))); return; }
        const w = Math.max(80, p.rect.w * f), h = w * (p.rect.h / p.rect.w);
        const scale = p.start.scale * (w / p.rect.w);
        frame(() => setPlace(d.id, { ...p.start, scale, dx: p.start.dx + (p.rect.w - w) / 2, dy: p.start.dy + (p.rect.h - h) / 2 }, false));
        return;
      }
      if (d.pinch) return; // one finger lifted after a pinch: wait for the other
      // The copy may be turned with the phone: turn the finger's movement back.
      const t = turnRef.current;
      const sx = t === 90 ? g.dy : t === -90 ? -g.dy : g.dx;
      const sy = t === 90 ? -g.dx : t === -90 ? g.dx : g.dy;
      const dx = (sx * kRef.current) / cRef.current.scale, dy = (sy * kRef.current) / cRef.current.scale;
      if (d.id === BIG_MAP) {
        // The map is turned so the way you face is up: turn the movement into east/north.
        const th = (headingRef.current * Math.PI) / 180, m = metresPerPixel(mapStart.current.zoom);
        const east = dx * Math.cos(th) - dy * Math.sin(th), north = -dx * Math.sin(th) - dy * Math.cos(th);
        frame(() => setMapPan(mapStart.current.panE - east * m, mapStart.current.panN - north * m));
        return;
      }
      if (d.mode === 'move') {
        frame(() => setPlace(d.id, { ...d.start, dx: d.start.dx + dx, dy: d.start.dy + dy }, false));
        return;
      }
      // Resize from a corner: the opposite corner stays put.
      const r = d.rect;
      const growX = d.right ? dx : -dx, growY = d.bottom ? dy : -dy;
      const w = Math.max(80, r.w + Math.max(growX, growY * (r.w / r.h)));
      const h = w * (r.h / r.w);
      const scale = d.start.scale * (w / r.w);
      const left = d.right ? r.x : r.x + r.w - w;
      const top = d.bottom ? r.y : r.y + r.h - h;
      frame(() => setPlace(d.id, { ...d.start, scale, dx: d.start.dx + (left - r.x), dy: d.start.dy + (top - r.y) }, false));
    },
    onPanResponderRelease: (_e, gs) => {
      const g = pendingFrame; pendingFrame = null; g?.();
      const d = drag.current;
      // A tap (no real movement) on the YouTube box is passed into it: pick a video, pause, play.
      onDragRef.current?.(false);
      // Double-tap the map: big map, double-tap again: back in its box.
      const tapped = Math.abs(gs.dx) < 6 && Math.abs(gs.dy) < 6 && !d?.pinch;
      const onMap = d?.id === 'map' || d?.id === BIG_MAP;
      if (tapped && onMap) {
        const now = Date.now();
        if (now - lastMapTap.current < 350) { lastMapTap.current = 0; toggleMapBig(); }
        else lastMapTap.current = now;
        if (d && d.id !== BIG_MAP) setPlace(d.id, d.start, false);
        drag.current = null;
        setActive(null);
        return;
      }
      if (d && !d.pinch && d.id !== BIG_MAP && Math.abs(gs.dx) < 6 && Math.abs(gs.dy) < 6 && !d.id.startsWith('youtube') && grabbed.current) {
        // A tap in another window (a photo...): tell what's inside where it landed.
        const r = d.rect, z = d.start.zoom ?? 1;
        let fx = (grabbed.current.x - r.x) / r.w, fy = (grabbed.current.y - r.y) / r.h;
        if (z > 1.02) { const ox = d.start.zox ?? 0.5, oy = d.start.zoy ?? 0.5; fx = ox + (fx - ox) / z; fy = oy + (fy - oy) / z; }
        setPlace(d.id, d.start, false);
        tapWindow(d.id, fx, fy);
        drag.current = null;
        setActive(null);
        return;
      }
      if (d && !d.pinch && Math.abs(gs.dx) < 6 && Math.abs(gs.dy) < 6 && d.id.startsWith('youtube') && grabbed.current) {
        setPlace(d.id, d.start, false);
        const r = d.rect, border = 3 * (r.w / (r.w / d.start.scale)) ;
        const vw = r.w - border * 2, vh = (vw * 9) / 16 + (d.start.extra ?? 0) * d.start.scale;
        const fy = (grabbed.current.y - r.y - border) / vh;
        if (fy <= 1) ytRef.current?.tap((grabbed.current.x - r.x - border) / vw, fy);
        drag.current = null;
        setActive(null);
        return;
      }
      if (d && d.id !== BIG_MAP) setPlace(d.id, placeOf(d.id));
      drag.current = null;
      setActive(null);
    },
    onPanResponderTerminate: () => { const d = drag.current; if (d && d.id !== BIG_MAP) setPlace(d.id, placeOf(d.id)); drag.current = null; setActive(null); onDragRef.current?.(false); },
  }), []);

  const r = active ? rectOf(active) : null;
  return (
    <View
      style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
      {...pan.panHandlers}
    >
      {r && width ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: toPhone(r.x, r.y).x, top: toPhone(r.x, r.y).y, width: (r.w * canvas.scale) / k, height: (r.h * canvas.scale) / k, borderWidth: 2, borderColor: C.accent }} />
      ) : null}
    </View>
  );
}

/** Nudges the whole picture on the glasses, for the part of the view you see best. */
function ScreenAdjust({ label }: { label: string }) {
  const b = (text: string, onPress: () => void) => (
    <Pressable key={text} onPress={onPress} style={({ pressed }) => ({ minWidth: 44, paddingVertical: 10, paddingHorizontal: 12, margin: 4, alignItems: 'center', borderWidth: 1, borderColor: C.rule, backgroundColor: pressed ? 'rgba(242,238,227,0.12)' : 'transparent' })}>
      <HText style={{ fontSize: 18, fontWeight: '600' }}>{text}</HText>
    </Pressable>
  );
  return (
    <View style={{ alignItems: 'center', marginTop: 14 }}>
      <HText mono style={{ color: C.muted, fontSize: 12, letterSpacing: 2 }}>{label.toUpperCase()}</HText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: 6 }}>
        {b('▲', () => nudgeCanvas('up'))}
        {b('▼', () => nudgeCanvas('down'))}
        {b('◀', () => nudgeCanvas('left'))}
        {b('▶', () => nudgeCanvas('right'))}
        {b('−', () => scaleCanvas(1 / 1.05))}
        {b('+', () => scaleCanvas(1.05))}
        {b('↺', () => resetCanvas())}
      </View>
    </View>
  );
}

/**
 * Which way the phone is held, from its motion sensor (the app's layout stays
 * upright, so the screen can't tell): 0 upright, 90 turned left (top to the
 * left), -90 turned right. Lying flat keeps the last answer.
 */
function useDeviceTurn() {
  const [turn, setTurn] = React.useState(0);
  React.useEffect(() => {
    if (Platform.OS === 'web') return;
    let sub: { remove: () => void } | null = null;
    try {
      Accelerometer.setUpdateInterval(250);
      sub = Accelerometer.addListener(({ x, y, z }) => {
        if (Math.abs(z) > 0.8) return;
        // Gravity along the phone's side means it's sideways; along its length, upright.
        if (Math.abs(x) > 0.7 && Math.abs(x) > Math.abs(y) + 0.2) setTurn(x < 0 ? 90 : -90);
        else if (Math.abs(y) > 0.7 && Math.abs(y) > Math.abs(x) + 0.2) setTurn(0);
      });
    } catch {}
    return () => { sub?.remove(); };
  }, []);
  return turn;
}

/**
 * The window that's open on the glasses (the biggest one), shown upright on the
 * phone. Swipe inside to scroll the page, tap to press, drag the bar at the
 * bottom to make the window taller (on the glasses too), pinch to resize.
 * With no window open it shows the whole glasses view.
 */
/**
 * Where a finger is inside the window copy. Turned with a sideways phone, the
 * touch position iOS reports doesn't follow the turn, so work it out from the
 * finger's place on the screen and the copy's centre instead.
 */
function localPoint(t: { locationX: number; locationY: number; pageX: number; pageY: number }, L: { turn: number; center?: { x: number; y: number }; width: number; height: number }) {
  if (!L.turn || !L.center) return { x: t.locationX, y: t.locationY };
  const dx = t.pageX - L.center.x, dy = t.pageY - L.center.y;
  const lx = L.turn === 90 ? dy : -dy, ly = L.turn === 90 ? -dx : dx;
  return { x: L.width / 2 + lx, y: L.height / 2 + ly };
}

/** HUD pixels cut off the top of a window shown on the phone (its edge line). */
const TRIM = 4;

function WindowCopy({ width: boxW, maxHeight, onDragging, bare, turn = 0, center }: { width: number; maxHeight: number; onDragging: (on: boolean) => void; bare?: boolean; turn?: number; center?: { x: number; y: number } }) {
  useWindowsVersion();
  const canvas = useCanvas();
  const yt = useYouTube();
  const { t } = useSettings();
  // The map has its own place further down, so it's never the window shown here.
  const id = mainWindow('map');
  const rect = (id && rectOf(id)) || { x: 0, y: 0, w: SCREEN.w, h: SCREEN.h };
  // Where the window is on the glasses picture (after "move screen" / "screen smaller").
  // Skip the window's top edge line (a panel's rule, a box border) so no line shows under the time.
  const trim = id ? TRIM : 0;
  const sx = (rect.x - SCREEN.w / 2) * canvas.scale + SCREEN.w / 2 + canvas.dx;
  const sy = (rect.y + trim - SCREEN.h / 2) * canvas.scale + SCREEN.h / 2 + canvas.dy;
  const sw = rect.w * canvas.scale, sh = (rect.h - trim) * canvas.scale;
  // Phone points per glasses pixel. Set by the window's biggest possible size, so the
  // copy gets smaller on the phone when the window is made smaller on the glasses.
  const pl = id ? placeOf(id) : null;
  const baseW = pl ? rect.w / pl.scale : rect.w, baseH = pl ? rect.h / pl.scale : rect.h;
  const maxS = pl ? Math.min(1.8, SCREEN.w / baseW, SCREEN.h / baseH) : 1;
  // The camera fills the whole box instead: its picture is cut to the box's shape
  // (tall on an upright phone), like the phone's own camera.
  const camFill = id === 'camera';
  const picH = sw * 9 / 16; // the camera picture, without the hint under it
  const k = camFill
    ? Math.max(boxW / sw, maxHeight / picH)
    : pl
      ? Math.min(boxW / (baseW * maxS * canvas.scale), maxHeight / (baseH * maxS * canvas.scale))
      : boxW / sw;
  const width = camFill ? boxW : Math.min(boxW, sw * k); // the window's width on the phone
  const height = camFill ? maxHeight : Math.max(80, Math.min(maxHeight, sh * k));
  const cropX = camFill ? Math.max(0, (sw * k - boxW) / 2) : 0;
  const cropY = camFill ? Math.max(0, (picH * k - maxHeight) / 2) : 0;

  // A YouTube window opens as tall as this box, so the page fills the phone without
  // stretching it by hand (it gets narrower and taller on the glasses too).
  const sized = React.useRef<string | null>(null);
  React.useEffect(() => {
    const key = `${id}:${Math.round(boxW)}x${Math.round(maxHeight)}`;
    if (!id || !id.startsWith('youtube') || yt?.state.mode !== 'browse' || sized.current === key) return;
    const r = rectOf(id);
    if (!r) return;
    sized.current = key;
    const p = placeOf(id);
    const want = maxHeight / boxW; // height per width that fills the box
    const baseW = r.w / p.scale, plain = r.h / p.scale - (p.extra ?? 0);
    // Fit the box both ways: taller if it's short, shorter if an earlier size left it too tall.
    if (Math.abs(plain + (p.extra ?? 0) - want * baseW) < 2) return;
    const extra = Math.max(0, want * baseW - plain);
    const scale = Math.max(0.5, Math.min(Math.max(p.scale, 1), (SCREEN.h - 20) / (plain + extra)));
    setPlace(id, { ...p, scale, extra });
  }, [id, maxHeight, boxW, yt?.state.mode]);

  const cam = useCamera();
  const camZoomStart = React.useRef(0);
  const live = React.useRef({ id, rect, k, yt, canvas, onDragging, cam, turn, center, width, height });
  live.current = { id, rect, k, yt, canvas, onDragging, cam, turn, center, width, height };
  const g = React.useRef<{ mode: 'page' | 'height' | 'corner'; right?: boolean; bottom?: boolean; start: ReturnType<typeof placeOf>; rect: typeof rect; lastDy: number; x: number; y: number; pinch?: { dist: number; start: ReturnType<typeof placeOf>; rect: typeof rect } } | null>(null);
  const [handleOn, setHandleOn] = React.useState(false);

  const pan = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: (e) => {
      const L = live.current;
      const { x, y } = localPoint(e.nativeEvent, L);
      const boxH = Math.min(maxHeight, L.rect.h * L.canvas.scale * L.k);
      // A corner (about 48 points of it) resizes the window; the bottom bar makes it taller.
      const C_ = 48;
      const right = x > width - C_, left = x < C_, bottom = y > boxH - C_, top = y < C_;
      const corner = !!L.id && (left || right) && (top || bottom);
      const mode = corner ? 'corner' : L.id && y > boxH - 44 ? 'height' : 'page';
      g.current = { mode, right, bottom, start: L.id ? placeOf(L.id) : { dx: 0, dy: 0, scale: 1 }, rect: L.rect, lastDy: 0, x, y };
      if (mode === 'height') setHandleOn(true);
      L.onDragging(true);
    },
    onPanResponderMove: (e, gs0) => {
      const L = live.current, d = g.current;
      // Shown turned with a sideways phone: turn the finger's movement back.
      const gs = L.turn === 90 ? { dx: gs0.dy, dy: -gs0.dx } : L.turn === -90 ? { dx: -gs0.dy, dy: gs0.dx } : gs0;
      if (!d || !L.id) return;
      const id = L.id;
      const touches = e.nativeEvent.touches;
      if (touches && touches.length >= 2) {
        const dist = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        if (!d.pinch) {
          const start = placeOf(id);
          // Zoom in around the point between the fingers (when not zoomed in already).
          if ((start.zoom ?? 1) <= 1.02) {
            const boxH = Math.max(1, Math.min(maxHeight, d.rect.h * L.canvas.scale * L.k));
            const p0 = localPoint(touches[0], L), p1 = localPoint(touches[1], L);
            const mx = (p0.x + p1.x) / 2, my = (p0.y + p1.y) / 2;
            start.zox = Math.max(0, Math.min(1, mx / width));
            start.zoy = Math.max(0, Math.min(1, (my / boxH) * (boxH / Math.max(1, d.rect.h * L.canvas.scale * L.k))));
          }
          d.pinch = { dist: Math.max(dist, 1), start, rect: rectOf(id) ?? d.rect };
          camZoomStart.current = L.cam?.state.zoom ?? 0;
          return;
        }
        const p = d.pinch, f = Math.max(0.2, Math.min(5, dist / p.dist));
        if (id === 'camera' && L.cam) { L.cam.setZoom(pinchZoom(camZoomStart.current, f)); return; }
        // Pinch zooms what's inside the window (the page, the video, the photo...).
        frame(() => setPlace(id, { ...p.start, zoom: (p.start.zoom ?? 1) * f }, false));
        return;
      }
      if (d.pinch) return;
      // Zoomed in: one finger moves around the zoomed picture.
      const zs = d.start.zoom ?? 1;
      if (d.mode === 'page' && zs > 1.02) {
        const boxH = Math.max(1, d.rect.h * L.canvas.scale * L.k);
        const zox = (d.start.zox ?? 0.5) - (gs.dx / width) / (zs - 1);
        const zoy = (d.start.zoy ?? 0.5) - (gs.dy / boxH) / (zs - 1);
        frame(() => setPlace(id, { ...d.start, zox, zoy }, false));
        return;
      }
      // Phone points to unscaled window pixels.
      const toBase = 1 / (L.k * L.canvas.scale * d.start.scale);
      if (d.mode === 'corner') {
        // Phone points to glasses pixels; the opposite corner stays put.
        const r = d.rect, toHud = 1 / (L.k * L.canvas.scale);
        const growX = (d.right ? gs.dx : -gs.dx) * toHud, growY = (d.bottom ? gs.dy : -gs.dy) * toHud;
        const w = Math.max(160, r.w + Math.max(growX, growY * (r.w / r.h)));
        const h = w * (r.h / r.w);
        const left = d.right ? r.x : r.x + r.w - w, top = d.bottom ? r.y : r.y + r.h - h;
        frame(() => setPlace(id, { ...d.start, scale: d.start.scale * (w / r.w), dx: d.start.dx + (left - r.x), dy: d.start.dy + (top - r.y) }, false));
        return;
      }
      if (d.mode === 'height') {
        if (id.startsWith('youtube')) {
          frame(() => setPlace(id, { ...d.start, extra: (d.start.extra ?? 0) + gs.dy * toBase }, false));
        } else {
          const f = Math.max(0.2, (d.rect.h + gs.dy / (L.k * L.canvas.scale)) / d.rect.h);
          frame(() => setPlace(id, { ...d.start, scale: d.start.scale * f }, false));
        }
        return;
      }
      // Swipe inside: scroll the page in the YouTube box (finger up = further down the page).
      if (id.startsWith('youtube') && L.yt) {
        const step = gs.dy - d.lastDy;
        if (Math.abs(step) > 4) {
          d.lastDy = gs.dy;
          L.yt.scroll(-step / Math.max(1, Math.min(maxHeight, d.rect.h * L.canvas.scale * L.k)));
        }
      }
    },
    onPanResponderRelease: (_e, gs) => {
      const L = live.current, d = g.current;
      const pf = pendingFrame; pendingFrame = null; pf?.();
      g.current = null;
      setHandleOn(false);
      L.onDragging(false);
      if (!d || !L.id) return;
      const id = L.id;
      if (d.mode === 'page' && !d.pinch && Math.abs(gs.dx) < 6 && Math.abs(gs.dy) < 6 && !id.startsWith('youtube')) {
        // A tap in another window (a photo...): tell what's inside where it landed.
        let fx = d.x / width, fy = (d.y / (L.k * L.canvas.scale) + TRIM) / d.rect.h;
        const z = d.start.zoom ?? 1;
        if (z > 1.02) { const ox = d.start.zox ?? 0.5, oy = d.start.zoy ?? 0.5; fx = ox + (fx - ox) / z; fy = oy + (fy - oy) / z; }
        if (tapWindow(id, fx, fy)) return;
      }
      if (d.mode === 'page' && !d.pinch && Math.abs(gs.dx) < 6 && Math.abs(gs.dy) < 6 && id.startsWith('youtube') && L.yt) {
        // A tap: press whatever is there in the page.
        const s = d.start.scale, r = d.rect;
        const baseW = r.w / s, vw = baseW - 6, vh = vw * 9 / 16 + (d.start.extra ?? 0);
        let fx = d.x / width, fy = (d.y / (L.k * L.canvas.scale) + TRIM) / r.h;
        const z = d.start.zoom ?? 1;
        if (z > 1.02) { const ox = d.start.zox ?? 0.5, oy = d.start.zoy ?? 0.5; fx = ox + (fx - ox) / z; fy = oy + (fy - oy) / z; }
        L.yt.tap((fx * baseW - 3) / vw, (fy * (r.h / s) - 3) / vh);
        return;
      }
      setPlace(id, placeOf(id));
    },
    onPanResponderTerminate: () => {
      const L = live.current;
      g.current = null; setHandleOn(false); L.onDragging(false);
      if (L.id) setPlace(L.id, placeOf(L.id));
    },
  }), [width, maxHeight]);

  if (bare && !id) {
    // Nothing open: a tip on what to say, not a tiny copy of the whole glasses view.
    return (
      <View style={{ width: boxW, height: maxHeight, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 30, backgroundColor: '#0d0d0d' }}>
        <HText style={{ color: C.muted, fontSize: 17, textAlign: 'center', lineHeight: 26 }}>{t.remoteNothingOpen}</HText>
      </View>
    );
  }
  return (
    <View style={{ width: boxW, alignItems: 'center' }}>
    <View style={{ width, height, overflow: 'hidden', borderWidth: bare ? 0 : 1, borderColor: id ? C.accent : C.rule, backgroundColor: '#000' }} {...pan.panHandlers}>
      <View pointerEvents="none" style={{ position: 'absolute', left: -sx * k - cropX, top: -sy * k - cropY, width: SCREEN.w * k, height: SCREEN.h * k }}>
        <GlassesMirror style={{ flex: 1 }} />
      </View>
      {id && !camFill ? <View pointerEvents="none" style={{ position: 'absolute', bottom: 0, left: width / 2 - 30, width: 60, height: handleOn ? 8 : 6, backgroundColor: C.accent }} /> : null}
      {id && !camFill ? ([['left', 'top'], ['right', 'top'], ['left', 'bottom'], ['right', 'bottom']] as const).map(([hx, vy]) => (
        <View key={hx + vy} pointerEvents="none" style={{ position: 'absolute', [hx]: 0, [vy]: 0, width: 18, height: 18, borderColor: C.accent, opacity: 0.8,
          [hx === 'left' ? 'borderLeftWidth' : 'borderRightWidth']: 3, [vy === 'top' ? 'borderTopWidth' : 'borderBottomWidth']: 3 }} />
      )) : null}
    </View>
    </View>
  );
}

/**
 * The phone's map. Pinch to zoom in and out, drag with one finger to look around,
 * double-tap (or press Re-centre) to come back to where you are. The map on the
 * glasses follows.
 */
function MapTouch({ width, height, onDragging }: { width: number; height: number; onDragging: (on: boolean) => void }) {
  const { t } = useSettings();
  const view = useMapView();
  const live = useLive();
  const heading = React.useRef(0);
  heading.current = live.heading ?? 0;
  const g = React.useRef<{ zoom: number; panE: number; panN: number; dist?: number; pinchZoom?: number; moved: boolean } | null>(null);
  const lastTap = React.useRef(0);
  const pan = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderGrant: () => {
      const v = getMapView();
      g.current = { zoom: v.zoom, panE: v.panE, panN: v.panN, moved: false };
      onDragging(true);
    },
    onPanResponderMove: (e, gs) => {
      const d = g.current;
      if (!d) return;
      const touches = e.nativeEvent.touches;
      if (touches && touches.length >= 2) {
        const dist = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        if (!d.dist) { d.dist = Math.max(dist, 1); d.pinchZoom = getMapView().zoom; d.moved = true; return; }
        const f = dist / d.dist;
        frame(() => setMapZoom((d.pinchZoom ?? 0) + Math.log2(Math.max(0.05, f))));
        return;
      }
      if (d.dist) return; // one finger lifted after a pinch
      if (Math.abs(gs.dx) + Math.abs(gs.dy) > 6) d.moved = true;
      // The map is turned so the way you face is up: turn the finger's movement into east/north.
      const th = (heading.current * Math.PI) / 180;
      const m = metresPerPixel(getMapView().zoom);
      const east = gs.dx * Math.cos(th) - gs.dy * Math.sin(th);
      const north = -gs.dx * Math.sin(th) - gs.dy * Math.cos(th);
      frame(() => setMapPan(d.panE - east * m, d.panN - north * m));
    },
    onPanResponderRelease: () => {
      const d = g.current;
      const pf = pendingFrame; pendingFrame = null; pf?.();
      g.current = null;
      onDragging(false);
      if (d && !d.moved) {
        const now = Date.now();
        if (now - lastTap.current < 350) { recenterMap(); lastTap.current = 0; } else lastTap.current = now;
      }
    },
    onPanResponderTerminate: () => { g.current = null; onDragging(false); },
  }), [onDragging]);
  const panned = Math.hypot(view.panE, view.panN) > 1;
  const choice = (label: string, on: boolean, press: () => void) => (
    <Pressable key={label} onPress={press} style={{ flex: 1, paddingVertical: 10, marginRight: 6, alignItems: 'center', borderWidth: 1, borderColor: on ? C.accent : C.rule, backgroundColor: on ? C.accent : 'transparent' }}>
      <HText mono style={{ color: on ? C.bg : C.text, fontSize: 13, letterSpacing: 1.5 }}>{label.toUpperCase()}</HText>
    </Pressable>
  );
  return (
    <View>
      <View {...pan.panHandlers}><MapBlock window={false} width={width} height={height} /></View>
      <View style={{ flexDirection: 'row', marginTop: 10, marginRight: -6 }}>
        {choice(t.remoteMapStd, !view.satellite, () => setMapSatellite(false))}
        {choice(t.remoteMapSat, view.satellite, () => setMapSatellite(true))}
        {choice(t.remoteMapTraffic, view.traffic, () => setMapTraffic(!view.traffic))}
      </View>
      {panned ? (
        <Pressable onPress={recenterMap} style={{ position: 'absolute', right: 14, top: 14, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: C.accent }}>
          <HText mono style={{ color: C.bg, fontSize: 13, letterSpacing: 1.5 }}>{t.remoteMapCenter.toUpperCase()}</HText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Camera zoom from a pinch: fingers twice as far apart is about 2x more zoom. */
function pinchZoom(start: number, f: number) {
  return start + Math.log2(f) * 0.12;
}
