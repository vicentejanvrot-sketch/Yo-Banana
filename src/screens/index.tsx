import React from 'react';
import { View } from 'react-native';
import { C, SCREEN } from '../theme';
import { Movable } from '../components/Movable';
import { HudFrame } from '../components/HudFrame';
import { HText, Panel, SayHint, DifferentTag, Label } from '../components/Primitives';
import { Icon } from '../components/Icon';
import { ClockWeather, CompassStrip, MapBlock, MicStatus, AppDock, NowPlaying, MessageBanner, CallBanner, SafetyNote } from '../components/Widgets';
import { PhotosPanel } from '../components/PhotosPanel';
import { SpotifyWindow } from '../spotify/SpotifyWindow';
/** About how tall the Spotify window is, for where it starts before it's moved. */
const SPOTIFY_H = 330;
import { YouTubeBox, YouTubeIdle } from '../youtube/YouTubeView';
import { useYouTube } from '../youtube/YouTube';
import { TravelPanel, FeedsPanel, MailReadPanel, MailPanel, BrowserPanel, AskAIPanel, VideoCorner, PanelPill } from '../components/Panels';

// The always-on glance layer shared by every screen.
const base = { topLeft: <ClockWeather />, topCenter: <CompassStrip />, bottomLeft: <MapBlock /> };
const baseSmall = { topLeft: <ClockWeather compact />, topCenter: <CompassStrip width={500} />, bottomLeft: <MapBlock /> };

/** YouTube in the corner, or big in the middle after "bigger". */
function YouTubeScreen() {
  const yt = useYouTube();
  const st = yt?.state;
  if (!st || st.mode === 'idle') return <HudFrame {...baseSmall} topRight={<YouTubeIdle />} />;
  if (st.big) return <HudFrame {...baseSmall} overlay={<View style={{ position: 'absolute', right: 50, top: 130 }}><Movable id="youtube-big" anchor={{ right: 50, top: 130 }}><YouTubeBox /></Movable></View>} />;
  return <HudFrame {...baseSmall} topRight={<Movable id="youtube" anchor={{ right: SCREEN.edge + 4, top: SCREEN.edge }}><YouTubeBox /></Movable>} />;
}

export type ScreenDef = { id: string; title: string; sub: string; mode: 'Walking' | 'Stopped'; panel?: boolean; render: () => React.ReactElement };

export const SCREENS: ScreenDef[] = [
  { id: '01-home', title: 'Home', sub: 'Glance info in the corners. The middle stays clear for walking.', mode: 'Walking',
    render: () => <HudFrame {...base} topRight={<MicStatus />} /> },

  { id: '02-yo-banana-apps', title: '“Yo Banana” → app row', sub: 'Saying the wake word slides up your apps. It hides itself after 5 seconds.', mode: 'Walking',
    render: () => <HudFrame topLeft={<ClockWeather compact />} topCenter={<CompassStrip />} topRight={<MicStatus />}
      overlay={<>
        <View style={{ position: 'absolute', bottom: 70, left: 0, right: 0 }}><AppDock selected="Travel One" /></View>
        <View style={{ position: 'absolute', bottom: 22, left: 0, right: 0, alignItems: 'center' }}><SayHint style={{ color: C.muted }}>Say an app name · “hide apps” to clear the view</SayHint></View>
      </>} /> },

  { id: '03-notifications', title: 'Messages and calls', sub: 'A WhatsApp message and a call arrive. You answer with Siri.', mode: 'Walking',
    render: () => <HudFrame {...base}
      topRight={<View><CallBanner /><DifferentTag text="APPLE'S OWN CALL SCREEN" style={{ top: -16, left: 20 }} /></View>}
      bottomRight={<View><MessageBanner /><DifferentTag text="APPLE'S OWN BANNER" style={{ top: -16, left: 20 }} /></View>} /> },

  { id: '04-music', title: 'Spotify', sub: 'What’s playing on your Spotify, in a window. Spotify keeps playing in the background.', mode: 'Walking',
    render: () => <HudFrame {...base} topRight={<MicStatus />} overlay={<View style={{ position: 'absolute', right: SCREEN.edge + 4, top: SCREEN.h - SCREEN.edge - 10 - SPOTIFY_H }}><Movable id="spotify" anchor={{ right: SCREEN.edge + 4, top: SCREEN.h - SCREEN.edge - 10 - SPOTIFY_H }}><SpotifyWindow /></Movable></View>} /> },

  { id: '05-youtube-corner', title: 'YouTube', sub: 'YouTube plays in a box inside Yo Banana, so the glasses view never gets taken over.', mode: 'Walking',
    render: () => <YouTubeScreen /> },

  { id: '06-travel-one', panel: true, title: 'Travel One panel', sub: 'Your trip as a side panel, drawn by Yo Banana from your Travel One account.', mode: 'Walking',
    render: () => <HudFrame {...baseSmall} right={<TravelPanel />} /> },

  { id: '07-my-feeds', panel: true, title: 'My Feeds panel', sub: 'Posts you follow, with AI summaries. Hide the panel and keep listening.', mode: 'Walking',
    render: () => <HudFrame {...baseSmall} right={<FeedsPanel reading />} /> },

  { id: '08-mail-browser', panel: true, title: 'Mail and Browser panels', sub: 'Gmail reply by voice with a “send it?” check, plus a text-only web page.', mode: 'Stopped',
    render: () => <HudFrame {...baseSmall}
      right={<View><MailReadPanel /><View style={{ height: 20 }} /><BrowserPanel /></View>} /> },

  { id: '09-ask-ai', panel: true, title: 'Ask AI', sub: 'Ask anything. The answer appears on the right and can be read aloud.', mode: 'Stopped',
    render: () => <HudFrame {...baseSmall} right={<AskAIPanel />} /> },

  { id: '11-photos', panel: true, title: 'Photos', sub: 'Your latest photos and videos at the side. Say “open Photos app” for full screen.', mode: 'Walking',
    render: () => <HudFrame {...baseSmall} right={<PhotosPanel />} /> },

  { id: '12-camera', title: 'Camera', sub: 'What the phone camera sees. “take a photo”, “start video”, “stop video”.', mode: 'Walking',
    render: () => <HudFrame {...baseSmall} /> },

  // Drawn by App (it knows which two things you picked); see src/screens/Split.tsx.
  { id: '13-split', title: 'Split screen', sub: 'Two things side by side. “YouTube on the left”, “Ask AI on the right”.', mode: 'Stopped',
    render: () => <HudFrame {...baseSmall} /> },

  { id: '10-social-warning', title: 'Opening Instagram while walking', sub: 'Social apps take the whole view, so Yo Banana asks first.', mode: 'Walking',
    render: () => <HudFrame {...base}
      overlay={<View style={{ position: 'absolute', top: 330, left: 0, right: 0, alignItems: 'center' }}>
        <Panel color={C.accent} style={{ width: 760, paddingTop: 24 }}>
          <Label color={C.accent}>Heads up</Label>
          <HText style={{ fontSize: 40, fontWeight: '600', marginTop: 8 }}>You're moving</HText>
          <HText style={{ fontSize: 24, marginTop: 10, lineHeight: 34 }}>Instagram fills your whole view and blocks the street.{'\n'}Open it anyway, or see Instagram posts in My Feeds?</HText>
          <SayHint style={{ marginTop: 16, fontSize: 22 }}>“open anyway” · “show in My Feeds” · “cancel”</SayHint>
        </Panel>
      </View>} /> },
];
