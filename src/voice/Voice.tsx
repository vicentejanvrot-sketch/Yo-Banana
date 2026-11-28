import React from 'react';
import { AppState, Platform } from 'react-native';
import { findWake, parseCommand, CONTEXT_WORDS, Action } from './commands';
import { useSettings } from '../settings/Settings';

/**
 * Always-on listening for "<wake phrase>, <command>" ("Yo Banana" unless changed).
 *
 * Uses Apple's speech recogniser (on-device when the phone supports it) in
 * continuous mode. iOS ends a listening session now and then, so we simply
 * start a new one. Music from other apps keeps playing while we listen.
 */

export type VoiceState = {
  status: 'off' | 'starting' | 'ready' | 'awake' | 'denied' | 'unavailable';
  heard?: string; // what you are saying right now, after "Yo Banana"
  last?: { wake: string; said: string; doing: string; at: number }; // last command handled
};

const VoiceCtx = React.createContext<VoiceState>({ status: 'off' });
export const useVoice = () => React.useContext(VoiceCtx);

// Loaded lazily so an app build without the speech add-on still runs.
let SR: any = null;
try { SR = require('expo-speech-recognition'); } catch { SR = null; }

const AWAKE_MS = 6000; // how long Yo Banana waits for a command after the wake word
const SETTLE_MS = 1100; // pause after you stop talking before acting

export function VoiceProvider({ onAction, children }: { onAction: (a: Action) => void; children: React.ReactNode }) {
  const [state, setState] = React.useState<VoiceState>({ status: SR ? 'starting' : 'unavailable' });
  const { wakePhrase, setWakePhrase } = useSettings();
  const onActionRef = React.useRef(onAction);
  onActionRef.current = (a: Action) => { if (a.setWake) setWakePhrase(a.setWake); onAction(a); };
  const phraseRef = React.useRef(wakePhrase);
  const restartRef = React.useRef<() => void>(() => {});
  React.useEffect(() => {
    if (phraseRef.current === wakePhrase) return;
    phraseRef.current = wakePhrase;
    restartRef.current(); // new phrase: start a fresh session that listens for it
  }, [wakePhrase]);

  React.useEffect(() => {
    if (!SR) return;
    const M = SR.ExpoSpeechRecognitionModule;
    let alive = true;
    let running = false;
    let restartTimer: any = null;
    let settleTimer: any = null;
    let awakeTimer: any = null;
    let failures = 0;
    // Where the current command starts in this session's transcript (-1 = not awake).
    let cmdStart = -1;
    let transcript = '';

    const set = (patch: Partial<VoiceState>) => alive && setState(s => ({ ...s, ...patch }));

    const start = () => {
      if (!alive || running || AppState.currentState !== 'active') return;
      try {
        const onDevice = Platform.OS === 'ios' && typeof M.supportsOnDeviceRecognition === 'function' && M.supportsOnDeviceRecognition();
        M.start({
          lang: 'en-US',
          interimResults: true,
          continuous: true,
          requiresOnDeviceRecognition: !!onDevice,
          addsPunctuation: false,
          contextualStrings: [phraseRef.current, ...CONTEXT_WORDS],
          iosTaskHint: 'confirmation',
          iosCategory: {
            category: 'playAndRecord',
            categoryOptions: ['mixWithOthers', 'defaultToSpeaker', 'allowBluetooth', 'allowBluetoothA2DP'],
          },
        });
        running = true;
      } catch {
        scheduleRestart();
      }
    };

    const scheduleRestart = () => {
      clearTimeout(restartTimer);
      const wait = Math.min(15000, 300 * 2 ** Math.min(failures, 6));
      restartTimer = setTimeout(start, wait);
    };

    const sleep = () => {
      cmdStart = -1;
      clearTimeout(awakeTimer);
      set({ status: 'ready', heard: undefined });
    };

    /** Act on the words after "Yo Banana", then start a fresh session so old words are forgotten. */
    const act = () => {
      if (cmdStart < 0) return;
      const said = transcript.slice(cmdStart).trim();
      if (!said) return; // still waiting for a command
      const action = parseCommand(said);
      const doing = action ? action.doing : 'Sorry, I didn’t catch that';
      set({ last: { wake: phraseRef.current, said, doing, at: Date.now() } });
      if (action && (action.screen || action.setWake)) onActionRef.current(action);
      sleep();
      try { M.abort(); } catch {}
    };

    restartRef.current = () => { try { M.abort(); } catch {} };

    const subs = [
      M.addListener('start', () => { failures = 0; transcript = ''; cmdStart = -1; set({ status: 'ready' }); }),
      M.addListener('end', () => { running = false; transcript = ''; cmdStart = -1; scheduleRestart(); }),
      M.addListener('error', (e: any) => {
        running = false;
        if (e?.error === 'not-allowed') { set({ status: 'denied' }); return; }
        if (e?.error !== 'no-speech' && e?.error !== 'aborted') failures++;
        scheduleRestart();
      }),
      M.addListener('result', (e: any) => {
        const text: string = e?.results?.[0]?.transcript ?? '';
        transcript = text;
        const wake = findWake(text, phraseRef.current);
        if (wake >= 0 && wake !== cmdStart) {
          // Heard "Yo Banana" (again): listen for a command.
          cmdStart = wake;
          set({ status: 'awake', heard: '' });
          clearTimeout(awakeTimer);
          awakeTimer = setTimeout(() => {
            // No command came: show the app row so you can pick one.
            if (cmdStart >= 0 && !transcript.slice(cmdStart).trim()) {
              onActionRef.current({ screen: '02-yo-banana-apps', doing: 'Say an app name' });
            }
            sleep();
          }, AWAKE_MS);
        }
        if (cmdStart >= 0) {
          set({ heard: text.slice(cmdStart).trim() });
          clearTimeout(settleTimer);
          if (e?.isFinal) act();
          else settleTimer = setTimeout(act, SETTLE_MS);
        }
      }),
    ];

    (async () => {
      const p = await M.requestPermissionsAsync().catch(() => ({ granted: false }));
      if (!alive) return;
      if (!p.granted) { set({ status: 'denied' }); return; }
      start();
    })();

    const appSub = AppState.addEventListener('change', s => {
      if (s === 'active') start();
      else { try { M.abort(); } catch {} running = false; }
    });

    return () => {
      alive = false;
      clearTimeout(restartTimer); clearTimeout(settleTimer); clearTimeout(awakeTimer);
      subs.forEach(s => s?.remove?.());
      appSub.remove();
      try { M.abort(); } catch {}
    };
  }, []);

  return <VoiceCtx.Provider value={state}>{children}</VoiceCtx.Provider>;
}
