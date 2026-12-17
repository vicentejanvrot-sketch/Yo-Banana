import React from 'react';
import { PanResponder, Pressable, ScrollView, View } from 'react-native';
import { SCREEN } from '../theme';
import { windowAt, rectOf, placeOf, setPlace, useWindowsVersion } from './Movable';
import { C } from '../theme';
import { HText } from './Primitives';
import { VoiceBar } from './Widgets';
import { useSettings } from '../settings/Settings';
import { useCamera } from '../camera/Camera';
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
          <View style={{ width: '100%', aspectRatio: 16 / 9, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.rule }}>
            <GlassesMirror style={{ flex: 1 }} />
            <DragPad />
          </View>
          <HText style={{ color: C.muted, fontSize: 13, textAlign: 'center', marginTop: 8, marginHorizontal: 16 }}>{t.remoteDragHint}</HText>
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
function DragPad() {
  useWindowsVersion();
  const [width, setWidth] = React.useState(0);
  const k = width ? SCREEN.w / width : 1; // HUD pixels per phone pixel
  const kRef = React.useRef(k);
  kRef.current = k;
  const drag = React.useRef<{ id: string; mode: 'move' | 'size-r' | 'size-l'; start: { dx: number; dy: number; scale: number }; rect: { x: number; y: number; w: number; h: number } } | null>(null);
  const [active, setActive] = React.useState<string | null>(null);

  const pan = React.useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: e => {
      const x = e.nativeEvent.locationX * kRef.current, y = e.nativeEvent.locationY * kRef.current;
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
      const dx = g.dx * kRef.current, dy = g.dy * kRef.current;
      if (d.mode === 'move') {
        setPlace(d.id, { ...d.start, dx: d.start.dx + dx, dy: d.start.dy + dy }, false);
        return;
      }
      // Resize from a bottom corner: the opposite top corner stays put.
      const grow = d.mode === 'size-r' ? dx : -dx;
      const w = Math.max(80, d.rect.w + Math.max(grow, dy * (d.rect.w / d.rect.h)));
      const scale = d.start.scale * (w / d.rect.w);
      const baseW = d.rect.w / d.start.scale;
      const left = d.mode === 'size-r' ? d.rect.x : d.rect.x + d.rect.w - baseW * scale;
      setPlace(d.id, { scale, dx: d.start.dx + (left - d.rect.x), dy: d.start.dy }, false);
    },
    onPanResponderRelease: () => {
      const d = drag.current;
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
        <View pointerEvents="none" style={{ position: 'absolute', left: r.x / k, top: r.y / k, width: r.w / k, height: r.h / k, borderWidth: 2, borderColor: C.accent }} />
      ) : null}
    </View>
  );
}
