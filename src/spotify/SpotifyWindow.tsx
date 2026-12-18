import React from 'react';
import { Image, View } from 'react-native';
import { C, T } from '../theme';
import { HText, Label, Panel, SayHint } from '../components/Primitives';
import { Icon } from '../components/Icon';
import { useSettings } from '../settings/Settings';
import { useWindowTap } from '../components/Movable';
import { useSpotify, refreshPlayer, connectSpotify, spotifyNext, spotifyPrevious, spotifyToggle } from './spotify';

const fmt = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** What's playing on your Spotify, with play/pause/next. Spotify keeps playing in the background. */
export function SpotifyWindow() {
  const { t } = useSettings();
  const sp = useSpotify();
  const [, tick] = React.useState(0);
  // Ask Spotify every 3 seconds while the window is shown; move the bar every second in between.
  React.useEffect(() => {
    refreshPlayer();
    const a = setInterval(refreshPlayer, 3000);
    const b = setInterval(() => tick(n => n + 1), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, [sp.status]);
  // Taps from the phone: not signed in → sign in; signed in → the buttons row (back, play/pause, next).
  useWindowTap((fx) => {
    if (sp.status !== 'ready') { connectSpotify(); return; }
    if (fx < 0.33) spotifyPrevious(); else if (fx < 0.66) spotifyToggle(); else spotifyNext();
  });
  const track = sp.track;
  const progress = track ? Math.min(track.duration, sp.progress + (sp.playing ? Date.now() - sp.at : 0)) : 0;
  const message =
    sp.status === 'setup' ? t.spSetup :
    sp.status === 'needsBuild' ? t.spNeedsBuild :
    sp.status === 'signedOut' ? t.spConnect :
    sp.status === 'connecting' ? t.spConnecting :
    !track ? t.spNothing : '';
  return (
    <Panel style={{ width: 640 }}>
      <Label>{`Spotify${sp.status === 'ready' && track ? ` · ${sp.playing ? t.spPlaying : t.spPaused}` : ''}${sp.device ? ` · ${sp.device}` : ''}`}</Label>
      {track ? (
        <View style={{ flexDirection: 'row', marginTop: 12 }}>
          {track.art ? <Image source={{ uri: track.art }} style={{ width: 150, height: 150, backgroundColor: '#111' }} /> : <View style={{ width: 150, height: 150, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' }}><Icon name="music" color={C.muted} size={48} /></View>}
          <View style={{ flex: 1, marginLeft: 20, justifyContent: 'center' }}>
            <HText numberOfLines={2} style={{ fontSize: 30, fontWeight: '600' }}>{track.title}</HText>
            <HText numberOfLines={1} style={{ fontSize: T.small, color: C.muted, marginTop: 4 }}>{track.artist}</HText>
            <View style={{ height: 3, backgroundColor: C.line, marginTop: 16 }}>
              <View style={{ width: `${track.duration ? (progress / track.duration) * 100 : 0}%`, height: 3, backgroundColor: C.accent }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
              <HText mono style={{ fontSize: 16, color: C.muted }}>{fmt(progress)}</HText>
              <HText mono style={{ fontSize: 16, color: C.muted }}>{fmt(track.duration)}</HText>
            </View>
          </View>
        </View>
      ) : (
        <HText style={{ fontSize: T.small, color: C.muted, marginTop: 14, lineHeight: 32 }}>{message}</HText>
      )}
      {sp.status === 'ready' ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: 16 }}>
          <View style={{ transform: [{ scaleX: -1 }] }}><Icon name="skip" color={C.text} size={34} /></View>
          <Icon name={sp.playing ? 'pause' : 'play'} color={C.accent} size={38} />
          <Icon name="skip" color={C.text} size={34} />
        </View>
      ) : null}
      {sp.note ? <HText style={{ fontSize: 18, color: C.alert, marginTop: 10 }}>{sp.note === 'noDevice' ? t.spNoDevice : sp.note === 'premium' ? t.spPremium : t.spFailed}</HText> : null}
      <SayHint style={{ marginTop: 12, fontSize: 20 }}>{t.spHint}</SayHint>
    </Panel>
  );
}
