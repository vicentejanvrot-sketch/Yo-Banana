import React, { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Linking } from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import { SCREENS } from './src/screens';
import { C, T, SCREEN, FONTS, fontState } from './src/theme';
import { HText } from './src/components/Primitives';
import { LiveProvider } from './src/live/LiveData';
import { VoiceProvider } from './src/voice/Voice';
import { VoiceBar } from './src/components/Widgets';
import { SettingsProvider, useSettings } from './src/settings/Settings';
import { SettingsScreen } from './src/settings/SettingsScreen';
import { AccountsProvider, useAccounts } from './src/accounts/Accounts';
import { AskProvider, useAsk } from './src/ask/Ask';
import { reach } from './src/voice/reach';
import { YouTubeProvider, useYouTube } from './src/youtube/YouTube';
import type { Action } from './src/voice/commands';

/**
 * Yo Banana. The whole app is one 1920x1080 HUD canvas, scaled to fit the
 * phone. With the glasses plugged in, iOS mirrors the phone screen, so this
 * canvas is exactly what you see through the lenses.
 *
 * Say "Yo Banana, <command>" to switch screens (see src/voice/commands.ts).
 * Tap anywhere for the next screen, long-press to go back to Home
 * (long-press on Home, or say "settings", opens Settings).
 */
/** Opens the phone's own Photos / Gallery app (full screen, like any other app). */
function openPhotosApp() {
  const url = Platform.OS === 'ios' ? 'photos-redirect://' : 'content://media/external/images/media';
  Linking.openURL(url).catch(() => {});
}

/**
 * On launch, look for a newer over-the-air update and switch to it straight
 * away (only in the first few seconds, so it never interrupts you later).
 * Without this, a new update would only show up on the second launch.
 */
function useFreshUpdate() {
  useEffect(() => {
    if (__DEV__ || Platform.OS === 'web') return;
    let Updates: any = null;
    try { Updates = require('expo-updates'); } catch { return; }
    const started = Date.now();
    (async () => {
      try {
        const check = await Updates.checkForUpdateAsync();
        if (!check.isAvailable) return;
        await Updates.fetchUpdateAsync();
        if (Date.now() - started < 15000) await Updates.reloadAsync();
      } catch {}
    })();
  }, []);
}

/**
 * Loads Barlow and IBM Plex Mono. Waits at most 2.5 s; if they can't load,
 * the app carries on with the phone's system font.
 */
function useAppFonts() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let done = false;
    const finish = (ok: boolean) => { if (done) return; done = true; fontState.ready = ok; setReady(true); };
    const timer = setTimeout(() => finish(false), 2500);
    try {
      const Font = require('expo-font');
      Font.loadAsync(FONTS).then(() => finish(true), () => finish(false));
    } catch { finish(false); }
    return () => clearTimeout(timer);
  }, []);
  return ready;
}

export default function App() {
  useFreshUpdate();
  const fontsReady = useAppFonts();
  if (!fontsReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SettingsProvider>
      <AccountsProvider>
        <AskProvider>
          <YouTubeProvider>
            <Hud />
          </YouTubeProvider>
        </AskProvider>
      </AccountsProvider>
    </SettingsProvider>
  );
}

function Hud() {
  useKeepAwake();
  useEffect(() => {
    if (Platform.OS !== 'web') ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
  }, []);

  const { width, height } = useWindowDimensions();
  const scale = Math.min(width / SCREEN.w, height / SCREEN.h);
  const [index, setIndex] = useState(0);
  const [showLabel, setShowLabel] = useState(true);

  useEffect(() => {
    setShowLabel(true);
    const t = setTimeout(() => setShowLabel(false), 2500);
    return () => clearTimeout(t);
  }, [index]);

  const screen = SCREENS[index];
  const { loaded, settings, t } = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  // First launch: show Settings so the language and wake phrase can be chosen.
  useEffect(() => { if (loaded && !settings.setupDone) setSettingsOpen(true); }, [loaded]);

  const accounts = useAccounts();
  const asker = useAsk();
  // Tip shown before a video app opens: how to keep it floating over Yo Banana (Picture in Picture).
  const [pipTip, setPipTip] = useState<string | undefined>();
  const pipTimer = React.useRef<any>(null);
  const yt = useYouTube();
  const YT_SCREEN = '05-youtube-corner';
  const indexRef = React.useRef(index);
  indexRef.current = index;
  const voiceContext = React.useCallback(() => ({ youtube: SCREENS[indexRef.current]?.id === YT_SCREEN && yt?.state.mode !== 'idle' }), [yt]);
  const onAction = (a: Action): void | string | Promise<string | void> => {
    // YouTube plays inside Yo Banana, in a box on the HUD (never the YouTube app).
    if (a.id === 'ytPlay' && a.query && yt) {
      goTo(YT_SCREEN);
      const q = a.query;
      return yt.play(q).then(title => (title ? t.doYtPlaying(title) : t.ytNotFound(q)));
    }
    if (yt && a.id?.startsWith('yt')) {
      if (a.id === 'ytPause') yt.pause();
      if (a.id === 'ytResume') yt.resume();
      if (a.id === 'ytBigger') yt.setBig(true);
      if (a.id === 'ytSmaller') yt.setBig(false);
      if (a.id === 'ytClose') { yt.close(); goTo('01-home'); return; }
      if (a.id === 'ytNext' || a.id === 'ytPrev') {
        const title = yt.move(a.id === 'ytNext' ? 1 : -1);
        return title ? t.doYtPlaying(title) : undefined;
      }
      return;
    }
    // "YouTube" / "open YouTube": YouTube's home page in the box (or back to what was playing).
    if (a.id === 'video') yt?.openHome();
    // "call Mom" / "text Paul saying …": opens the phone's call or message screen, filled in; you tap Call or Send.
    if (a.comms) return reach(a.comms, t);
    // Netflix / YouTube: show the floating-window tip for a few seconds, then open the app.
    if (a.url && a.pip) {
      const url = a.url;
      clearTimeout(pipTimer.current);
      setPipTip(t.pipTip(a.pip));
      pipTimer.current = setTimeout(() => { setPipTip(undefined); Linking.openURL(url).catch(() => {}); }, 4500);
      return;
    }
    // "open Spotify": hand over to the phone's own app (Yo Banana stops listening until you come back).
    if (a.url) { Linking.openURL(a.url).catch(() => {}); return; }
    // Feeds are scanned for new posts only when you ask, never on their own.
    if (a.id === 'refreshFeeds') accounts?.refreshAllFeeds();
    if (a.id === 'feedNext') accounts?.moveFeed(1);
    if (a.id === 'feedPrev') accounts?.moveFeed(-1);
    if (a.id === 'feedPlay') { accounts?.openFeed(a.index); return; }
    if (a.id === 'feedClose') accounts?.closeFeed();
    if (a.id === 'feedMore') accounts?.pageFeed(1);
    if (a.id === 'feedLess') accounts?.pageFeed(-1);
    // Same statuses as the My Feeds app, saved to your My Feeds account (the card on screen, or the open post).
    if (a.id === 'feedSeen') accounts?.setFeedStatus('watched');
    if (a.id === 'feedLike') accounts?.setFeedStatus('liked');
    if (a.id === 'feedLater') accounts?.setFeedStatus('watch_later');
    if (a.id === 'feedUnmark') accounts?.setFeedStatus('not_watched');
    if (a.id === 'clear') accounts?.closeFeed();
    // "Yo Banana, ask …": send the question to the AI; the answer shows on the Ask AI panel.
    if (a.id === 'ask' && a.question) asker.ask(a.question);
    if (a.screen) goTo(a.screen);
  };

  const goTo = React.useCallback((id: string) => {
    if (id === 'settings') { setSettingsOpen(true); return; }
    if (id === 'photos-app') { openPhotosApp(); return; }
    const i = SCREENS.findIndex(s => s.id === id);
    if (i >= 0) setIndex(i);
  }, []);

  return (
    <LiveProvider>
    <VoiceProvider onAction={onAction} paused={settingsOpen} context={voiceContext}>
    {settingsOpen ? (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <StatusBar hidden style="light" />
        <View style={{ width: SCREEN.w, height: SCREEN.h, transform: [{ scale }] }}>
          <SettingsScreen onClose={() => { setSettingsOpen(false); setIndex(0); }} />
        </View>
      </View>
    ) : (
    <Pressable
      style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}
      onPress={() => setIndex(i => (i + 1) % SCREENS.length)}
      onLongPress={() => (index === 0 ? setSettingsOpen(true) : setIndex(0))}
    >
      <StatusBar hidden style="light" />
      <View style={{ width: SCREEN.w, height: SCREEN.h, transform: [{ scale }] }}>
        {screen.render()}
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 40, left: 0, right: screen.panel ? 620 : 0, alignItems: 'center' }}>
          <VoiceBar />
        </View>
        {pipTip ? (
          <View pointerEvents="none" style={{ position: 'absolute', top: 360, left: 360, right: 360, alignItems: 'center' }}>
            <View style={{ borderTopWidth: 2, borderTopColor: C.accent, paddingHorizontal: 40, paddingVertical: 28, backgroundColor: 'rgba(0,0,0,0.85)' }}>
              <HText style={{ fontSize: 34, lineHeight: 46, textAlign: 'center' }}>{pipTip}</HText>
            </View>
          </View>
        ) : null}
        {showLabel && (
          <View style={{ position: 'absolute', top: 120, left: 0, right: 0, alignItems: 'center' }}>
            <HText mono style={{ color: C.muted, fontSize: T.tiny, letterSpacing: 2 }}>
              {screen.title.toUpperCase()}
            </HText>
          </View>
        )}
      </View>
    </Pressable>
    )}
    </VoiceProvider>
    </LiveProvider>
  );
}
