import React from 'react';
import { Image, View } from 'react-native';
import { C, T } from '../theme';
import { HText, Label } from './Primitives';
import { SidePanel } from './Panels';
import { Icon } from './Icon';
import { useSettings } from '../settings/Settings';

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

  const size = 176;
  return (
    <SidePanel color={C.cyan} footer={t.photosHint}>
      <Label>{t.photosTitle.toUpperCase()}</Label>
      {state === 'ok' && items.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, gap: 10 }}>
          {items.map(it => (
            <View key={it.id} style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: C.cyan }}>
              <Image source={{ uri: it.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              {it.video ? (
                <View style={{ position: 'absolute', left: 8, bottom: 6, flexDirection: 'row', alignItems: 'center' }}>
                  <Icon name="play" color={C.white} size={26} />
                  <HText style={{ fontSize: 16, marginLeft: 4, fontWeight: '700' }}>
                    {Math.floor(it.duration / 60)}:{String(Math.round(it.duration % 60)).padStart(2, '0')}
                  </HText>
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : (
        <HText style={{ fontSize: T.body, color: C.cyan, marginTop: 18, lineHeight: 34 }}>
          {state === 'loading' ? '…' : state === 'denied' ? t.photosAllow : state === 'missing' ? t.photosNextBuild : t.photosEmpty}
        </HText>
      )}
    </SidePanel>
  );
}
