import React from 'react';
import { Image, View } from 'react-native';
import { C, T } from '../theme';
import { HText, Label } from './Primitives';
import { SidePanel } from './Panels';
import { Icon } from './Icon';
import { useSettings } from '../settings/Settings';
import { useWindowTap } from './Movable';

// Loaded lazily: builds made before the photo add-on still run and show a note instead.
// The classic API lives at 'expo-media-library/legacy' in SDK 58.
let ML: typeof import('expo-media-library/legacy') | null = null;
try { ML = require('expo-media-library/legacy'); } catch { ML = null; }

type Item = { id: string; uri: string; video: boolean; duration: number };

/** Your latest photos and videos in the side panel, so the middle of your view stays clear. */
export function PhotosPanel() {
  const { t } = useSettings();
  const [state, setState] = React.useState<'loading' | 'ok' | 'denied' | 'missing'>(ML ? 'loading' : 'missing');
  const [items, setItems] = React.useState<Item[]>([]);

  React.useEffect(() => {
    if (!ML) return;
    let alive = true;
    const M = ML;
    (async () => {
      try {
        const p = await M.requestPermissionsAsync(false, ['photo', 'video']);
        if (!p.granted) { alive && setState('denied'); return; }
        const page = await M.getAssetsAsync({
          first: 9,
          sortBy: [[M.SortBy.creationTime, false]],
          mediaType: [M.MediaType.photo, M.MediaType.video],
        });
        if (!alive) return;
        setItems(page.assets.map(a => ({ id: a.id, uri: a.uri, video: a.mediaType === 'video', duration: a.duration ?? 0 })));
        setState('ok');
      } catch {
        alive && setState('missing');
      }
    })();
    return () => { alive = false; };
  }, []);

  const size = 176, gap = 10;
  // Tapping a photo on the phone's copy opens it big in the panel; another tap goes back.
  const [open, setOpen] = React.useState<Item | null>(null);
  const panelSize = React.useRef({ w: 1, h: 1 });
  const grid = React.useRef({ x: 0, y: 0, w: 1 });
  const body = React.useRef({ x: 0, y: 0 });
  useWindowTap((fx, fy) => {
    if (open) { setOpen(null); return; }
    const x = fx * panelSize.current.w - body.current.x - grid.current.x;
    // The panel's top line and padding (2 + 20) sit above the body.
    const y = fy * panelSize.current.h - 22 - body.current.y - grid.current.y;
    if (x < 0 || y < 0) return;
    const cols = Math.max(1, Math.floor((grid.current.w + gap) / (size + gap)));
    const col = Math.floor(x / (size + gap)), row = Math.floor(y / (size + gap));
    if (col >= cols || x - col * (size + gap) > size || y - row * (size + gap) > size) return;
    const it = items[row * cols + col];
    if (it) setOpen(it);
  });
  return (
    <View onLayout={e => { panelSize.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}>
    <SidePanel footer={open ? t.photosBack : t.photosHint}>
     <View style={{ flex: 1 }} onLayout={e => { body.current = { x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y }; }}>
      <Label>{t.photosTitle.toUpperCase()}</Label>
      {open ? (
        <View style={{ flex: 1, marginTop: 10 }}>
          <Image source={{ uri: open.uri }} style={{ width: '100%', flex: 1 }} resizeMode="contain" />
          {open.video ? <HText style={{ fontSize: T.small, color: C.muted, marginTop: 10 }}>{t.photosVideoNext}</HText> : null}
        </View>
      ) : state === 'ok' && items.length > 0 ? (
        <View onLayout={e => { const l = e.nativeEvent.layout; grid.current = { x: l.x, y: l.y, w: l.width }; }} style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, gap }}>
          {items.map(it => (
            <View key={it.id} style={{ width: size, height: size, overflow: 'hidden' }}>
              <Image source={{ uri: it.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              {it.video ? (
                <View style={{ position: 'absolute', left: 8, bottom: 6, flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="play" color={C.text} size={26} />
                  <HText mono style={{ fontSize: 16, marginLeft: 4 }}>
                    {Math.floor(it.duration / 60)}:{String(Math.round(it.duration % 60)).padStart(2, '0')}
                  </HText>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <HText style={{ fontSize: T.body, color: C.muted, marginTop: 18, lineHeight: 34 }}>
          {state === 'loading' ? '…' : state === 'denied' ? t.photosAllow : state === 'missing' ? t.photosNextBuild : t.photosEmpty}
        </HText>
      )}
     </View>
    </SidePanel>
    </View>
  );
}
