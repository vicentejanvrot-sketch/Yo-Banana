import React from 'react';
import { View } from 'react-native';
import { C } from '../theme';
import { HudFrame } from '../components/HudFrame';
import { HText, Panel, SayHint, DifferentTag } from '../components/Primitives';
import { Icon } from '../components/Icon';
import { ClockWeather, CompassStrip, MapBlock, MicStatus, VoiceLine, AppDock, NowPlaying, MessageBanner, CallBanner, SafetyNote } from '../components/Widgets';
import { TravelPanel, FeedsPanel, MailReadPanel, MailPanel, BrowserPanel, AskAIPanel, VideoCorner, PanelPill } from '../components/Panels';

// The always-on glance layer shared by every screen.
const base = { topLeft: <ClockWeather />, topCenter: <CompassStrip />, bottomLeft: <MapBlock /> };
const baseSmall = { topLeft: <ClockWeather compact />, topCenter: <CompassStrip width={500} />, bottomLeft: <MapBlock /> };

export type ScreenDef = { id: string; title: string; sub: string; mode: 'Walking' | 'Stopped'; render: () => React.ReactElement };

export const SCREENS: ScreenDef[] = [
  { id: '01-home', title: 'Home', sub: 'Glance info in the corners. The middle stays clear for walking.', mode: 'Walking',
    render: () => <HudFrame {...base} topRight={<MicStatus />} /> },

  { id: '02-yo-banana-apps', title: '“Yo Banana” → app row', sub: 'Saying the wake word slides up your apps. It hides itself after 5 seconds.', mode: 'Walking',
    render: () => <HudFrame topLeft={<ClockWeather compact />} topCenter={<CompassStrip />} topRight={<MicStatus listening />}
      overlay={<>
        <View style={{ position: 'absolute', top: 600, left: 0, right: 0, alignItems: 'center' }}>
          <VoiceLine said="Yo Banana, open Travel One" doing="Opening the Travel One panel…" />
        </View>
        <View style={{ position: 'absolute', bottom: 70, left: 0, right: 0 }}><AppDock selected="Travel One" /></View>
        <View style={{ position: 'absolute', bottom: 22, left: 0, right: 0, alignItems: 'center' }}><SayHint style={{ color: C.cyan }}>Say an app name · “hide apps” to clear the view</SayHint></View>
      </>} /> },

  { id: '03-notifications', title: 'Messages and calls', sub: 'A WhatsApp message and a call arrive. You answer with Siri.', mode: 'Walking',
    render: () => <HudFrame {...base}
      topRight={<View><CallBanner /><DifferentTag text="APPLE'S OWN CALL SCREEN" style={{ top: -16, left: 20 }} /></View>}
      bottomRight={<View><MessageBanner /><DifferentTag text="APPLE'S OWN BANNER" style={{ top: -16, left: 20 }} /></View>} /> },

  { id: '04-music', title: 'Music while walking', sub: 'Music plays in the background. Spotify never opens, so your view stays clear.', mode: 'Walking',
    render: () => <HudFrame {...base} topRight={<MicStatus />} bottomRight={<NowPlaying />}
      bottomCenter={<VoiceLine said="Yo Banana, play my walking playlist" doing="Playing in the background" />} /> },

  { id: '05-youtube-corner', title: 'YouTube in the corner', sub: 'Video stays small while walking. “Listen only” hands off to YouTube Premium.', mode: 'Walking',
    render: () => <HudFrame {...baseSmall}
      topRight={<View><VideoCorner /><DifferentTag text="YOUTUBE'S PLAYER BUTTONS" style={{ top: -16, left: 20 }} /></View>}
      bottomRight={<SafetyNote title="Walking detected" text="Video stays small. Stop walking to make it bigger." />}
      bottomCenter={<VoiceLine said="Yo Banana, play the sunset video" />} /> },

  { id: '06-travel-one', title: 'Travel One panel', sub: 'Your trip as a side panel, drawn by Yo Banana from your Travel One account.', mode: 'Walking',
    render: () => <HudFrame {...baseSmall} right={<TravelPanel />}
      bottomCenter={<View style={{ marginRight: 620 }}><VoiceLine said="Yo Banana, show my Lisbon trip" /></View>} /> },

  { id: '07-my-feeds', title: 'My Feeds panel', sub: 'Posts you follow, with AI summaries. Hide the panel and keep listening.', mode: 'Walking',
    render: () => <HudFrame {...baseSmall} right={<FeedsPanel reading />}
      bottomCenter={<View style={{ marginRight: 620 }}><VoiceLine said="Yo Banana, read it" /></View>} /> },

  { id: '08-mail-browser', title: 'Mail and Browser panels', sub: 'Gmail reply by voice with a “send it?” check, plus a text-only web page.', mode: 'Stopped',
    render: () => <HudFrame {...baseSmall}
      right={<View><MailReadPanel /><View style={{ height: 20 }} /><BrowserPanel /></View>}
      bottomCenter={<View style={{ marginRight: 620 }}><VoiceLine said="Reply: sounds good, see you Sunday" doing="Ready to send. Say “send it”." /></View>} /> },

  { id: '09-ask-ai', title: 'Ask AI', sub: 'Ask anything. The answer appears on the right and can be read aloud.', mode: 'Stopped',
    render: () => <HudFrame {...baseSmall} right={<AskAIPanel />} /> },

  { id: '10-social-warning', title: 'Opening Instagram while walking', sub: 'Social apps take the whole view, so Yo Banana asks first.', mode: 'Walking',
    render: () => <HudFrame {...base}
      overlay={<View style={{ position: 'absolute', top: 330, left: 0, right: 0, alignItems: 'center' }}>
        <Panel color={C.yellow} style={{ width: 760, padding: 32, alignItems: 'center' }}>
          <Icon name="warn" color={C.yellow} size={64} />
          <HText style={{ fontSize: 34, fontWeight: '800', color: C.yellow, marginTop: 10 }}>You're moving</HText>
          <HText style={{ fontSize: 24, marginTop: 10, textAlign: 'center', lineHeight: 34 }}>Instagram fills your whole view and blocks the street.{'\n'}Open it anyway, or see Instagram posts in My Feeds?</HText>
          <SayHint style={{ marginTop: 16, fontSize: 22 }}>“open anyway” · “show in My Feeds” · “cancel”</SayHint>
        </Panel>
      </View>}
      bottomCenter={<VoiceLine said="Yo Banana, open Instagram" />} /> },
];
