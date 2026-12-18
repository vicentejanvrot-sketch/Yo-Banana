import React from 'react';
import { PanResponder, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { SCREEN } from '../theme';
import { useCanvas, nudgeCanvas, scaleCanvas, resetCanvas } from './Canvas';
import { windowAt, rectOf, placeOf, setPlace, useWindowsVersion } from './Movable';
import { C } from '../theme';
import { HText } from './Primitives';
import { VoiceBar } from './Widgets';
import { useSettings } from '../settings/Settings';
import { useCamera } from '../camera/Camera';
import { useYouTube } from '../youtube/YouTube';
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
  // Upright phone: the copy is as wide as the phone. Sideways: as big as fits the height.
  const win = useWindowDimensions();
  const sideways = win.width > win.height;
  const copyW = sideways ? Math.min(win.width - 40, (win.height - 60) * 16 / 9) : win.width;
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
  if (mirrorSupported) {
    return (
      <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: C.bg }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: keys ? 'flex-start' : 'center', paddingTop: keys ? 60 : 0, paddingBottom: 40 }}>
          <View style={{ width: copyW, aspectRatio: 16 / 9, alignSelf: 'center', marginTop: sideways ? 20 : 0, borderWidth: sideways ? 1 : 0, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.rule }}>
            <GlassesMirror style={{ flex: 1 }} />
            <DragPad />
          </View>
          <HText style={{ color: C.muted, fontSize: 13, textAlign: 'center', marginTop: 8, marginHorizontal: 16 }}>{t.remoteDragHint}</HText>
          <ScreenAdjust label={t.remoteAdjust} />
          <View style={{ minHeight: 60, justifyContent: 'center', marginHorizontal: 24, marginTop: 10 }}>
            <VoiceBar />
          </View>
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

function DragPad() {
  useWindowsVersion();
  const yt = useYouTube();
  const ytRef = React.useRef(yt);
  ytRef.current = yt;
  const grabbed = React.useRef<{ x: number; y: number } | null>(null);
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
  const drag = React.useRef<{ id: string; mode: 'move' | 'size-r' | 'size-l'; start: { dx: number; dy: number; scale: number }; rect: { x: number; y: number; w: number; h: number } } | null>(null);
  const [active, setActive] = React.useState<string | null>(null);

  const pan = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: e => {
      const { x, y } = toHud(e.nativeEvent.locationX, e.nativeEvent.locationY);
      grabbed.current = { x, y };
      const id = windowAt(x, y);
      const rect = id ? rectOf(id) : null;
      if (!id || !rect) { drag.current = null; return; }
      // Bottom corners (about a sixth of the window, at least 90 HUD pixels) resize.
      const grab = Math.max(90, Math.min(rect.w, rect.h) / 6);
      const nearBottom = y > rect.y + rect.h - grab;
      const mode = nearBottom && x > rect.x + rect.w - grab ? 'size-r' : nearBottom && x < rect.x + grab ? 'size-l' : 'move';
      drag.current = { id, mode, start: placeOf(id), rect };
      setActive(id);
    },
    onPanResponderMove: (_e, g) => {
      const d = drag.current;
      if (!d) return;
      const dx = (g.dx * kRef.current) / cRef.current.scale, dy = (g.dy * kRef.current) / cRef.current.scale;
      if (d.mode === 'move') {
        frame(() => setPlace(d.id, { ...d.start, dx: d.start.dx + dx, dy: d.start.dy + dy }, false));
        return;
      }
      // Resize from a bottom corner: the opposite top corner stays put.
      const grow = d.mode === 'size-r' ? dx : -dx;
      const w = Math.max(80, d.rect.w + Math.max(grow, dy * (d.rect.w / d.rect.h)));
      const scale = d.start.scale * (w / d.rect.w);
      const baseW = d.rect.w / d.start.scale;
      const left = d.mode === 'size-r' ? d.rect.x : d.rect.x + d.rect.w - baseW * scale;
      frame(() => setPlace(d.id, { scale, dx: d.start.dx + (left - d.rect.x), dy: d.start.dy }, false));
    },
    onPanResponderRelease: (_e, gs) => {
      const g = pendingFrame; pendingFrame = null; g?.();
      const d = drag.current;
      // A tap (no real movement) on the YouTube box is passed into it: pick a video, pause, play.
      if (d && Math.abs(gs.dx) < 6 && Math.abs(gs.dy) < 6 && d.id.startsWith('youtube') && grabbed.current) {
        setPlace(d.id, d.start, false);
        const r = d.rect, border = 3 * (r.w / (r.w / d.start.scale)) ;
        const vw = r.w - border * 2, vh = (vw * 9) / 16;
        const fy = (grabbed.current.y - r.y - border) / vh;
        if (fy <= 1) ytRef.current?.tap((grabbed.current.x - r.x - border) / vw, fy);
        drag.current = null;
        setActive(null);
        return;
      }
      if (d) setPlace(d.id, placeOf(d.id));
      drag.current = null;
      setActive(null);
    },
    onPanResponderTerminate: () => { drag.current = null; setActive(null); },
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
