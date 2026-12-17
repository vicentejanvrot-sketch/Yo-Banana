import React from 'react';
import { View } from 'react-native';
import { C, T } from '../theme';
import { HText, SayHint } from '../components/Primitives';
import { useSettings } from '../settings/Settings';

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
};

type Ctx = {
  state: CamState;
  takePhoto: () => Promise<string>;
  startVideo: () => Promise<string>;
  stopVideo: () => Promise<string>;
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
  const [state, setState] = React.useState<CamState>({ recording: false, seconds: 0, mode: 'picture', flash: 0 });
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

  const value: Ctx = { state, takePhoto, startVideo, stopVideo, viewRef, onReady, onUnmount };
  return <CamCtx.Provider value={value}>{children}</CamCtx.Provider>;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Where the camera box goes: the camera screen, a half of the split screen, or the corner. */
export type CamSlot = 'big' | 'left' | 'right' | 'corner';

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
  const big = slot === 'big';
  const w = big ? 1120 : slot === 'corner' ? 480 : 820;
  const h = Math.round(w * 9 / 16);
  // Each half of the split screen is 900 wide, 40 from the edge, starting 250 down (under the clock).
  const place =
    slot === 'left' ? { left: 40 + (900 - w - 6) / 2, top: 250 } :
    slot === 'right' ? { right: 40 + (900 - w - 6) / 2, top: 250 } :
    { right: 50, top: big ? 150 : 130 };

  return (
    <View pointerEvents="none" style={{ position: 'absolute', ...place, alignItems: 'flex-end' }}>
      <View style={{ width: w + 6, height: h + 6, borderWidth: 1.5, borderColor: state.recording ? C.alert : C.rule, overflow: 'hidden', backgroundColor: '#000' }}>
        <LiveView width={w} height={h} />
        {white ? <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: '#fff', opacity: 0.8 }} /> : null}
        {state.recording ? (
          <View style={{ position: 'absolute', top: 14, left: 16, flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: C.alert, marginRight: 10 }} />
            <HText mono style={{ color: C.text, fontSize: T.tiny, letterSpacing: 2 }}>{`REC ${mmss(state.seconds)}`}</HText>
          </View>
        ) : null}
      </View>
      {slot !== 'corner' ? <SayHint style={{ marginTop: 14, color: C.muted }}>{t.camHint}</SayHint> : null}
    </View>
  );
}

/**
 * The live picture. iOS shows only black until Camera is allowed, so this asks
 * as soon as the box appears (not only on the first photo) and starts the
 * camera once it's allowed. If it was refused, it says where to turn it on.
 */
function LiveView({ width, height }: { width: number; height: number }) {
  const cam = useCamera();
  const { t } = useSettings();
  const [perm, request] = Cam!.useCameraPermissions();
  React.useEffect(() => {
    if (perm && !perm.granted && perm.canAskAgain) request().catch(() => null);
  }, [perm?.status]);
  if (!cam) return null;
  if (!perm?.granted) {
    return (
      <View style={{ width, height, margin: 1.5, alignItems: 'center', justifyContent: 'center' }}>
        {perm && !perm.canAskAgain ? (
          <HText style={{ color: C.muted, fontSize: T.small, textAlign: 'center', paddingHorizontal: 40 }}>{t.camNoPermission}</HText>
        ) : null}
      </View>
    );
  }
  const CameraView = Cam!.CameraView;
  return (
    <CameraView
      ref={cam.viewRef}
      style={{ width, height, margin: 1.5 }}
      facing="back"
      mode={cam.state.mode}
      ratio="16:9"
      active
      onCameraReady={cam.onReady}
      onMountError={() => {}}
    />
  );
}
