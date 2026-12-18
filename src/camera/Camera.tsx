import React from 'react';
import { View, Platform } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import { C, T } from '../theme';
import { HText, SayHint } from '../components/Primitives';
import { useSettings } from '../settings/Settings';
import { Movable } from '../components/Movable';

/**
 * The iPhone's camera, by voice: "take a photo", "start video", "stop video".
 * The glasses' own cameras can't be reached from an iPhone app (VITURE's kit
 * only supports Android, Windows, Mac and Linux), so the phone's back camera
 * is used: clip the phone to your chest and it films what you look at.
 * Photos and videos are saved to the phone's Photos.
 */

// Loaded lazily: builds made before the camera add-on still run and say so.
let Cam: typeof import('expo-camera') | null = null;
try { Cam = require('expo-camera'); } catch { Cam = null; }
let ML: typeof import('expo-media-library/legacy') | null = null;
try { ML = require('expo-media-library/legacy'); } catch { ML = null; }

type CamState = {
  recording: boolean;
  /** Seconds recorded so far. */
  seconds: number;
  mode: 'picture' | 'video';
  /** Changes on every photo, for the white flash. */
  flash: number;
  /** 0 = no zoom, 1 = as far as the phone's camera goes. */
  zoom: number;
};

type Ctx = {
  state: CamState;
  takePhoto: () => Promise<string>;
  startVideo: () => Promise<string>;
  stopVideo: () => Promise<string>;
  zoomBy: (step: number) => void;
  /** Sets the zoom directly (0 = none, up to 0.6), for pinching on the phone. */
  setZoom: (z: number) => void;
  /** Used by the camera box. */
  viewRef: React.RefObject<any>;
  onReady: () => void;
  onUnmount: () => void;
};

const CamCtx = React.createContext<Ctx | null>(null);
export const useCamera = () => React.useContext(CamCtx);
export const cameraAvailable = !!Cam;

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export function CameraProvider({ children }: { children: React.ReactNode }) {
  const { t } = useSettings();
  const [state, setState] = React.useState<CamState>({ recording: false, seconds: 0, mode: 'picture', flash: 0, zoom: 0 });
  const stateRef = React.useRef(state);
  stateRef.current = state;
  const viewRef = React.useRef<any>(null);
  const ready = React.useRef(false);
  const waiters = React.useRef<(() => void)[]>([]);
  const recording = React.useRef<Promise<string> | null>(null);
  const tRef = React.useRef(t);
  tRef.current = t;

  const patch = (p: Partial<CamState>) => setState(s => ({ ...s, ...p }));

  const onReady = React.useCallback(() => {
    ready.current = true;
    const w = waiters.current;
    waiters.current = [];
    w.forEach(f => f());
  }, []);
  const onUnmount = React.useCallback(() => { ready.current = false; }, []);

  /** Waits until the camera box is on screen and the camera has started. */
  const whenReady = async () => {
    if (ready.current && viewRef.current) return true;
    await Promise.race([new Promise<void>(r => waiters.current.push(r)), wait(5000)]);
    return ready.current && !!viewRef.current;
  };

  const allowed = async (video: boolean) => {
    if (!Cam) return false;
    try {
      const cam = await Cam.Camera.requestCameraPermissionsAsync();
      if (!cam.granted) return false;
      if (video) {
        const mic = await Cam.Camera.requestMicrophonePermissionsAsync();
        if (!mic.granted) return false;
      }
      if (ML) await ML.requestPermissionsAsync(true).catch(() => null);
      return true;
    } catch {
      return false;
    }
  };

  const save = async (uri: string) => {
    if (!ML) return;
    await ML.saveToLibraryAsync(uri);
  };

  // Counts the seconds while recording, for the REC timer.
  React.useEffect(() => {
    if (!state.recording) return;
    const started = Date.now();
    const id = setInterval(() => patch({ seconds: Math.floor((Date.now() - started) / 1000) }), 500);
    return () => clearInterval(id);
  }, [state.recording]);

  const takePhoto = async () => {
    const t = tRef.current;
    if (!Cam) return t.camNeedsBuild;
    if (stateRef.current.recording) return t.camStopFirst;
    if (!(await allowed(false))) return t.camNoPermission;
    if (stateRef.current.mode !== 'picture') ready.current = false;
    patch({ mode: 'picture' });
    if (!(await whenReady())) return t.camNotReady;
    try {
      const pic = await viewRef.current.takePictureAsync({ quality: 0.9, shutterSound: true });
      patch({ flash: Date.now() });
      if (pic?.uri) await save(pic.uri);
      return t.camPhotoSaved;
    } catch {
      return t.camNotReady;
    }
  };

  const startVideo = async () => {
    const t = tRef.current;
    if (!Cam) return t.camNeedsBuild;
    if (stateRef.current.recording) return t.doCamVideo;
    if (!(await allowed(true))) return t.camNoPermission;
    const switching = stateRef.current.mode !== 'video';
    if (switching) ready.current = false;
    patch({ mode: 'video' });
    if (!(await whenReady())) return t.camNotReady;
    // The camera restarts when it switches to video: give it a moment.
    await wait(switching ? 700 : 200);
    try {
      patch({ recording: true, seconds: 0 });
      recording.current = (async () => {
        try {
          // Stops by itself after 10 minutes, so a forgotten video doesn't fill the phone.
          const res = await viewRef.current.recordAsync({ maxDuration: 600 });
          if (res?.uri) { await save(res.uri); return tRef.current.camVideoSaved; }
          return tRef.current.camNotReady;
        } catch {
          return tRef.current.camNotReady;
        } finally {
          recording.current = null;
          patch({ recording: false, seconds: 0, mode: 'picture' });
        }
      })();
      return t.doCamVideo;
    } catch {
      patch({ recording: false });
      return t.camNotReady;
    }
  };

  const stopVideo = async () => {
    const t = tRef.current;
    const job = recording.current;
    if (!job) return t.camNotRecording;
    try { viewRef.current?.stopRecording(); } catch {}
    return job;
  };

  // Small steps: the zoom range is wide, so 0.1 is already about 2x on most iPhones.
  const zoomBy = (step: number) => setState(s => ({ ...s, zoom: step < 0 && s.zoom + step < 0.02 ? 0 : Math.max(0, Math.min(0.6, Math.round((s.zoom + step) * 100) / 100)) }));

  const setZoom = (z: number) => setState(s => ({ ...s, zoom: Math.max(0, Math.min(0.6, Math.round(z * 100) / 100)) }));

  const value: Ctx = { state, takePhoto, startVideo, stopVideo, zoomBy, setZoom, viewRef, onReady, onUnmount };
  return <CamCtx.Provider value={value}>{children}</CamCtx.Provider>;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Where the camera box goes: the camera screen, a half of the split screen, or the corner. */
export type CamSlot = 'full' | 'big' | 'left' | 'right' | 'corner';

/**
 * What the camera sees, on the HUD. Big on the camera screen, or in its half
 * of the split screen; while a video is recording on another screen it
 * shrinks to the corner so the recording goes on.
 */
export function CameraLayer({ slot }: { slot: CamSlot }) {
  const cam = useCamera();
  const { t } = useSettings();
  const [white, setWhite] = React.useState(false);
  const flash = cam?.state.flash ?? 0;
  React.useEffect(() => {
    if (!flash) return;
    setWhite(true);
    const id = setTimeout(() => setWhite(false), 180);
    return () => clearTimeout(id);
  }, [flash]);
  const shown = !!cam && !!Cam && (slot !== 'corner' || cam.state.recording);
  // The camera stops when its box goes away: the next photo waits for it to start again.
  React.useEffect(() => { if (!shown) cam?.onUnmount(); }, [shown]);

  if (!cam || !Cam) return null;
  const { state } = cam;
  if (!shown) return null;
  // Full: the camera fills the whole view and everything else sits on top of it.
  // Same tree either way, so switching size doesn't restart the camera.
  const full = slot === 'full';
  const big = slot === 'big';
  const w = full ? 1920 : big ? 1120 : slot === 'corner' ? 480 : 820;
  const h = full ? 1080 : Math.round(w * 9 / 16);
  const edge = full ? 0 : 1.5;
  // Each half of the split screen is 900 wide, 40 from the edge, starting 250 down (under the clock).
  const place =
    full ? { left: 0, top: 0 } :
    slot === 'left' ? { left: 40 + (900 - w - 6) / 2, top: 250 } :
    slot === 'right' ? { right: 40 + (900 - w - 6) / 2, top: 250 } :
    { right: 50, top: big ? 150 : 130 };
  // Where the box really sits, so the phone can find it (moving only works when big).
  const anchor = 'left' in place ? { left: (place as any).left as number, top: place.top } : { right: (place as any).right as number, top: place.top };
  const tag = full ? { top: 40, side: 60, font: T.small } : { top: 14, side: 16, font: T.tiny };

  return (
    <View pointerEvents="none" style={{ position: 'absolute', ...place, alignItems: 'flex-end' }}>
      <Movable id="camera" anchor={anchor} fixed={!big}>
      <View style={{ alignItems: 'flex-end' }}>
      <View style={{ width: w + edge * 4, height: h + edge * 4, borderWidth: edge, borderColor: state.recording ? C.alert : C.rule, overflow: 'hidden', backgroundColor: '#000' }}>
        <LiveView width={w} height={h} edge={edge} />
        {white ? <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#fff', opacity: 0.8 }} /> : null}
        {state.recording ? (
          <View style={{ position: 'absolute', top: tag.top, [full ? 'right' : 'left']: tag.side, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: C.alert, marginRight: 10 }} />
            <HText mono style={{ color: C.text, fontSize: tag.font, letterSpacing: 2 }}>{`REC ${mmss(state.seconds)}`}</HText>
          </View>
        ) : null}
        {state.zoom > 0 ? (
          <HText mono style={{ position: 'absolute', top: tag.top + (full ? 40 : 0), right: tag.side, color: C.accent, fontSize: tag.font, letterSpacing: 2 }}>{`ZOOM ${zoomLabel(state.zoom)}`}</HText>
        ) : null}
      </View>
      {slot !== 'corner' && !full ? <SayHint style={{ marginTop: 14, color: C.muted }}>{t.camHint}</SayHint> : null}
      </View>
      </Movable>
    </View>
  );
}

/** Rough "2x"-style label for the zoom level. */
const zoomLabel = (z: number) => `${(1 + z * 10).toFixed(z * 10 % 1 ? 1 : 0)}x`;

/**
 * The live picture. iOS shows only black until Camera is allowed, so this asks
 * as soon as the box appears (not only on the first photo) and starts the
 * camera once it's allowed. If it was refused, it says where to turn it on.
 */
function LiveView({ width, height, edge = 1.5 }: { width: number; height: number; edge?: number }) {
  const cam = useCamera();
  const { t } = useSettings();
  const [perm, request] = Cam!.useCameraPermissions();
  const turn = useUprightTurn();
  React.useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain) request().catch(() => null);
  }, [perm?.status]);
  if (!cam) return null;
  if (!perm?.granted) {
    return (
      <View style={{ width, height, margin: edge, alignItems: 'center', justifyContent: 'center' }}>
        {perm && !perm.canAskAgain ? (
          <HText style={{ color: C.muted, fontSize: T.small, textAlign: 'center', paddingHorizontal: 40 }}>{t.camNoPermission}</HText>
        ) : null}
      </View>
    );
  }
  const CameraView = Cam!.CameraView;
  // Turned with the phone: the picture is rotated so it stays upright whichever
  // way the phone is held. Held upright, the picture is tall, so it shows
  // full height with clear (black) space either side.
  // Only a transform changes when the phone turns: resizing the camera view
  // while it runs can freeze the picture.
  const side = turn === 90 || turn === 270;
  const fitScale = side ? BASE_H / BASE_W : 1;
  // The camera itself always stays 1920 x 1080: the box only shrinks it with a
  // transform. Changing the camera's real size while it runs (a photo making it
  // full screen, or the phone turning) froze it or closed the app.
  const shrink = width / BASE_W;
  return (
    <View style={{ width, height, margin: edge, overflow: 'hidden', backgroundColor: '#000' }}>
      <View style={{ position: 'absolute', left: (width - BASE_W) / 2, top: (height - BASE_H) / 2, width: BASE_W, height: BASE_H, transform: [{ scale: shrink }, { rotate: `${turn}deg` }, { scale: fitScale }] }}>
        <CameraView
          ref={cam.viewRef}
          style={{ width: BASE_W, height: BASE_H }}
          facing="back"
          mode={cam.state.mode}
          ratio="16:9"
          zoom={cam.state.zoom}
          active
          // Photos and videos are saved the right way up, however the phone is held.
          responsiveOrientationWhenOrientationLocked
          onResponsiveOrientationChanged={e => setPhoneTurn(e.orientation)}
          onCameraReady={cam.onReady}
          onMountError={() => {}}
        />
      </View>
    </View>
  );
}

/** The camera's real size; boxes show it smaller with a transform. */
const BASE_W = 1920, BASE_H = 1080;

/** How far the phone is turned clockwise from upright, in degrees. */
const PHONE_TURN: Record<string, number> = { portrait: 0, landscapeRight: 90, portraitUpsideDown: 180, landscapeLeft: 270 };
/** How far the screen layout is turned clockwise from upright, in degrees. */
const SCREEN_TURN: Record<number, number> = {
  [ScreenOrientation.Orientation.PORTRAIT_UP]: 0,
  [ScreenOrientation.Orientation.LANDSCAPE_LEFT]: 90,
  [ScreenOrientation.Orientation.PORTRAIT_DOWN]: 180,
  [ScreenOrientation.Orientation.LANDSCAPE_RIGHT]: 270,
};

let phoneTurn: number | null = null;
const turnListeners = new Set<() => void>();
function setPhoneTurn(o: string) {
  const v = PHONE_TURN[o];
  if (v === undefined || v === phoneTurn) return; // face up / face down: keep the last one
  phoneTurn = v;
  turnListeners.forEach(l => l());
}

/** Degrees to turn the picture so it's upright: how far the phone is turned past the screen layout. */
function useUprightTurn() {
  const phone = React.useSyncExternalStore(
    l => { turnListeners.add(l); return () => { turnListeners.delete(l); }; },
    () => phoneTurn,
    () => phoneTurn,
  );
  const [screen, setScreen] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let live = true;
    const read = () => ScreenOrientation.getOrientationAsync().then(o => { if (live && SCREEN_TURN[o] !== undefined) setScreen(SCREEN_TURN[o]); }).catch(() => {});
    read();
    const sub = ScreenOrientation.addOrientationChangeListener(e => {
      const v = SCREEN_TURN[e.orientationInfo.orientation];
      if (v !== undefined) setScreen(v);
    });
    return () => { live = false; ScreenOrientation.removeOrientationChangeListener(sub); };
  }, []);
  if (phone === null || screen === null) return 0;
  return (((phone - screen) % 360) + 360) % 360;
}
