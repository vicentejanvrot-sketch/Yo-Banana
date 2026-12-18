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
import type { Action, Corner, Pane } from './src/voice/commands';
import { useCanvas, nudgeCanvas, scaleCanvas, resetCanvas } from './src/components/Canvas';
import { ScreenIdCtx, moveMain, resizeMain, resetWindows, type Spot } from './src/components/Movable';
import { setMapBig, zoomMap, setMapSatellite, setMapTraffic } from './src/components/mapView';
import { spotifyNext, spotifyPrevious, spotifyPause, spotifyPlay, connectSpotify } from './src/spotify/spotify';
import { setCompassShown } from './src/components/compassShown';
import { CameraProvider, CameraLayer, useCamera, type CamSlot } from './src/camera/Camera';
import { PhoneRemote, type RemoteKey } from './src/components/PhoneRemote';
import { SplitView, type SplitPanes } from './src/screens/Split';
import { GlassesHost, glassesSupported, useGlasses } from './modules/glasses-display';

/**
 * Yo Banana. The whole app is one 1920x1080 HUD canvas. With the glasses
 * plugged in (new builds), the canvas goes onto the glasses as their own
 * screen and the phone stays upright as a remote. Without them, or on older
 * builds where iOS mirrors the phone, the canvas is scaled to fit the phone.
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
            <CameraProvider>
              <Hud />
            </CameraProvider>
          </YouTubeProvider>
        </AskProvider>
      </AccountsProvider>
    </SettingsProvider>
  );
}

function Hud() {
  useKeepAwake();
  const glasses = useGlasses();
  // Glasses plugged in and the app knows how to give them their own screen.
  const onGlasses = glassesSupported && glasses.connected;

  const { width, height } = useWindowDimensions();
  const canvas = useCanvas();
  const scale = Math.min(width / SCREEN.w, height / SCREEN.h);
  const [index, setIndex] = useState(0);
  const [showLabel, setShowLabel] = useState(true);
  // "side view": the whole HUD shrinks into a corner of the glasses.
  const [side, setSide] = useState<Corner | null>(null);
  // "split screen": two things side by side.
  const [split, setSplit] = useState<SplitPanes>({ left: 'youtube', right: 'feeds' });
  // "full camera": the camera fills the whole view, everything else on top.
  const [camFull, setCamFull] = useState(false);
  // The camera also fills the view by itself while a photo is being taken.
  const [snapping, setSnapping] = useState(false);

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

  // With the glasses on their own screen, the phone stays upright as a remote.
  // Without them (or in Settings), the phone shows the HUD sideways as before.
  const remote = onGlasses && !settingsOpen;
  useEffect(() => {
    if (Platform.OS === 'web') return;
    // With the glasses on their own screen, the phone's layout stays upright: turning
    // the whole app with the phone froze the glasses picture. Only the copy of the
    // glasses on the phone turns with it (see PhoneRemote).
    const lock = remote ? ScreenOrientation.OrientationLock.PORTRAIT_UP : ScreenOrientation.OrientationLock.LANDSCAPE;
    ScreenOrientation.lockAsync(lock).catch(() => {});
  }, [remote]);

  const accounts = useAccounts();
  const asker = useAsk();
  const cam = useCamera();
  const camRef = React.useRef(cam);
  camRef.current = cam;
  // Tip shown before a video app opens: how to keep it floating over Yo Banana (Picture in Picture).
  const [pipTip, setPipTip] = useState<string | undefined>();
  const pipTimer = React.useRef<any>(null);
  const yt = useYouTube();
  const YT_SCREEN = '05-youtube-corner';
  const CAM_SCREEN = '12-camera';
  const SPLIT_SCREEN = '13-split';
  const indexRef = React.useRef(index);
  indexRef.current = index;
  const voiceContext = React.useCallback(() => ({
    youtube: (SCREENS[indexRef.current]?.id === YT_SCREEN || SCREENS[indexRef.current]?.id === SPLIT_SCREEN) && yt?.state.mode !== 'idle',
    recording: !!camRef.current?.state.recording,
    music: SCREENS[indexRef.current]?.id === '04-music',
  }), [yt]);
  const onAction = (a: Action): void | string | Promise<string | void> => {
    // The phone's camera: photos and videos go to the phone's Photos.
    if (a.id === 'camPhoto' && cam) { goTo(CAM_SCREEN); return snap(); }
    if (a.id === 'camRecord' && cam) { goTo(CAM_SCREEN); return cam.startVideo(); }
    if (a.id === 'camStop' && cam) return cam.stopVideo();
    if (a.id === 'camFull') { setCamFull(true); goTo(CAM_SCREEN); return; }
    if (a.id === 'camSmall') { setCamFull(false); goTo(CAM_SCREEN); return; }
    if (a.id === 'camZoomIn' && cam) { cam.zoomBy(0.1); goTo(CAM_SCREEN); return; }
    if (a.id === 'camZoomOut' && cam) { cam.zoomBy(-0.1); goTo(CAM_SCREEN); return; }
    // The compass strip at the top is hidden until asked for.
    // Windows: "move window to the top left", "window bigger", "reset windows".
    if (a.id === 'winMove') { moveMain((a.spot ?? 'center') as Spot); return; }
    if (a.id === 'winBigger') { resizeMain(1.2); return; }
    if (a.id === 'winSmaller') { resizeMain(1 / 1.2); return; }
    if (a.id === 'winReset') { resetWindows(); return; }
    // The whole picture: "move screen up", "screen smaller", "reset screen".
    if (a.id === 'canvasMove' && a.nudge) { nudgeCanvas(a.nudge, 2); return; }
    if (a.id === 'canvasBigger') { scaleCanvas(1.05); return; }
    if (a.id === 'canvasSmaller') { scaleCanvas(1 / 1.05); return; }
    if (a.id === 'canvasReset') { resetCanvas(); return; }
    if (a.id === 'compassOn') { setCompassShown(true); return; }
    if (a.id === 'compassOff') { setCompassShown(false); return; }
    // The map window.
    if (a.id === 'mapBig') { setMapBig(true); return; }
    if (a.id === 'mapSmall') { setMapBig(false); return; }
    if (a.id === 'mapZoomIn') { zoomMap(1); return; }
    if (a.id === 'mapZoomOut') { zoomMap(-1); return; }
    if (a.id === 'spNext') { goTo('04-music'); spotifyNext(); return; }
    if (a.id === 'spPrev') { goTo('04-music'); spotifyPrevious(); return; }
    if (a.id === 'spPause') { goTo('04-music'); spotifyPause(); return; }
    if (a.id === 'spPlay') { goTo('04-music'); spotifyPlay(); return; }
    if (a.id === 'spConnect') { goTo('04-music'); connectSpotify(); return; }
    if (a.id === 'mapSat') { setMapSatellite(true); return; }
    if (a.id === 'mapStd') { setMapSatellite(false); return; }
    if (a.id === 'trafficOn') { setMapTraffic(true); return; }
    if (a.id === 'trafficOff') { setMapTraffic(false); return; }
    // Side view / full view: the whole HUD shrinks into a corner, or fills the glasses again.
    if (a.id === 'sideView') { setSide(a.corner ?? 'bottom-right'); return; }
    if (a.id === 'fullView') { setSide(null); return; }
    // "YouTube on the left": fills one half of the split screen.
    if (a.id === 'splitSet' && a.pane && a.side) {
      const pane = a.pane, half = a.side;
      setSplit(sp => {
        const other = half === 'left' ? 'right' : 'left';
        // Asking for what's already on the other side swaps the two.
        return sp[other] === pane ? { ...sp, [half]: pane, [other]: sp[half] } : { ...sp, [half]: pane };
      });
    }
    // YouTube plays inside Yo Banana, in a box on the HUD (never the YouTube app).
    if (a.id === 'ytPlay' && a.query && yt) {
      const onSplit = SCREENS[indexRef.current]?.id === SPLIT_SCREEN && (split.left === 'youtube' || split.right === 'youtube');
      if (!onSplit) goTo(YT_SCREEN);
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
    if (a.screen) {
      // Already on the split screen with that thing in one half: stay there.
      const here = SCREENS[indexRef.current]?.id;
      const pane = PANE_OF_SCREEN[a.screen];
      if (here === SPLIT_SCREEN && pane && (split.left === pane || split.right === pane) && a.id !== 'split') return;
      goTo(a.screen);
    }
  };

  const goTo = React.useCallback((id: string) => {
    if (id === 'settings') { setSettingsOpen(true); return; }
    if (id === 'photos-app') { openPhotosApp(); return; }
    const i = SCREENS.findIndex(s => s.id === id);
    if (i >= 0) setIndex(i);
  }, []);

  // A photo fills the view while it's taken, then the camera goes back to its box.
  const snap = async () => {
    const c = camRef.current;
    if (!c) return;
    setSnapping(true);
    try {
      // Let the box finish growing before the picture is taken.
      await new Promise(r => setTimeout(r, 400));
      return await c.takePhoto();
    } finally {
      setTimeout(() => setSnapping(false), 1500);
    }
  };

  const onKey = (k: RemoteKey) => {
    const c = camRef.current;
    if (k === 'photo' && c) { goTo(CAM_SCREEN); snap(); }
    if (k === 'video' && c) { goTo(CAM_SCREEN); c.startVideo(); }
    if (k === 'stop' && c) c.stopVideo();
    if (k === 'camera') goTo(CAM_SCREEN);
    if (k === 'next') setIndex(i => (i + 1) % SCREENS.length);
    if (k === 'home') setIndex(0);
    if (k === 'side') setSide('bottom-right');
    if (k === 'full') setSide(null);
    if (k === 'settings') setSettingsOpen(true);
  };

  // Which part of the HUD the camera fills: big on the camera screen, a half of
  // the split screen, or the corner while a video keeps recording elsewhere.
  // Full while you said "full camera", while a photo is taken, and while a video records.
  const camWhole = camFull || snapping || !!cam?.state.recording;
  const camSlot: CamSlot =
    screen.id === CAM_SCREEN ? (camWhole ? 'full' : 'big') :
    screen.id === SPLIT_SCREEN && split.left === 'camera' ? 'left' :
    screen.id === SPLIT_SCREEN && split.right === 'camera' ? 'right' :
    'corner';

  // Side view: the HUD at half size, in the corner you asked for, with a thin frame.
  const sideScale = 0.5;
  const sideStyle = side ? (() => {
    const m = 40;
    const cx = side.endsWith('left') ? m + (SCREEN.w * sideScale) / 2 : SCREEN.w - m - (SCREEN.w * sideScale) / 2;
    const cy = side.startsWith('top') ? m + (SCREEN.h * sideScale) / 2 : SCREEN.h - m - (SCREEN.h * sideScale) / 2;
    return { transform: [{ translateX: cx - SCREEN.w / 2 }, { translateY: cy - SCREEN.h / 2 }, { scale: sideScale }], borderWidth: 3 / sideScale, borderColor: C.line };
  })() : null;

  const hud = (
    <View style={{ width: SCREEN.w, height: SCREEN.h, backgroundColor: C.bg, overflow: 'hidden' }}>
      {/* "move screen up" / "screen smaller": the whole picture, nudged to the part of the glasses you see best. */}
      <View style={{ width: SCREEN.w, height: SCREEN.h, transform: [{ translateX: canvas.dx }, { translateY: canvas.dy }, { scale: canvas.scale }] }}>
      <View style={[{ width: SCREEN.w, height: SCREEN.h, backgroundColor: C.bg, overflow: 'hidden' }, sideStyle as any]}>
        {/* Full camera: drawn first, so the clock, map and the rest sit on top of the picture. */}
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: camSlot === 'full' ? 0 : 2 }}>
          <CameraLayer slot={camSlot} />
        </View>
        <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, zIndex: 1 }}>
          <ScreenIdCtx.Provider value={screen.id}>{screen.id === SPLIT_SCREEN ? <SplitView panes={split} /> : screen.render()}</ScreenIdCtx.Provider>
        </View>
        <View pointerEvents="none" style={{ zIndex: 3, position: 'absolute', bottom: 40, left: 0, right: screen.panel ? 620 : 0, alignItems: 'center' }}>
          <VoiceBar />
        </View>
        {pipTip ? (
          <View pointerEvents="none" style={{ zIndex: 3, position: 'absolute', top: 360, left: 360, right: 360, alignItems: 'center' }}>
            <View style={{ borderTopWidth: 2, borderTopColor: C.accent, paddingHorizontal: 40, paddingVertical: 28, backgroundColor: 'rgba(0,0,0,0.85)' }}>
              <HText style={{ fontSize: 34, lineHeight: 46, textAlign: 'center' }}>{pipTip}</HText>
            </View>
          </View>
        ) : null}
        {showLabel && (
          <View style={{ zIndex: 3, position: 'absolute', top: 120, left: 0, right: 0, alignItems: 'center' }}>
            <HText mono style={{ color: C.muted, fontSize: T.tiny, letterSpacing: 2 }}>
              {screen.title.toUpperCase()}
            </HText>
          </View>
        )}
      </View>
      </View>
    </View>
  );

  return (
    <LiveProvider>
    <VoiceProvider onAction={onAction} paused={settingsOpen} context={voiceContext}>
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <StatusBar hidden style="light" />
        <Pressable
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
          disabled={remote || settingsOpen}
          onPress={() => setIndex(i => (i + 1) % SCREENS.length)}
          onLongPress={() => (index === 0 ? setSettingsOpen(true) : setIndex(0))}
        >
          {/* The HUD. While the glasses have their own screen it is moved onto them, full size. */}
          {/* On the glasses its place on the phone mustn't change when the phone turns, or the picture there jumps or freezes. */}
          <View collapsable={false} style={onGlasses ? { position: 'absolute', left: 0, top: 0, width: SCREEN.w, height: SCREEN.h } : { width: SCREEN.w, height: SCREEN.h, transform: [{ scale }] }}>
            <GlassesHost active={onGlasses} canvasWidth={SCREEN.w} canvasHeight={SCREEN.h} style={{ width: SCREEN.w, height: SCREEN.h }}>
              {hud}
            </GlassesHost>
          </View>
        </Pressable>
        {remote ? <PhoneRemote screenTitle={screen.title} side={!!side} onKey={onKey} /> : null}
        {settingsOpen ? (
          <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: SCREEN.w, height: SCREEN.h, transform: [{ scale }] }}>
              <SettingsScreen onClose={() => { setSettingsOpen(false); setIndex(0); }} />
            </View>
          </View>
        ) : null}
      </View>
    </VoiceProvider>
    </LiveProvider>
  );
}

/** Screens that are also a half of the split screen. */
const PANE_OF_SCREEN: Record<string, Pane> = {
  '05-youtube-corner': 'youtube', '07-my-feeds': 'feeds', '09-ask-ai': 'ask',
  '06-travel-one': 'travel', '11-photos': 'photos', '08-mail-browser': 'mail', '12-camera': 'camera',
};
