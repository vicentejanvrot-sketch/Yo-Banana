import React from 'react';
import { AppState, Platform } from 'react-native';
import { findWake, parseCommand, contextWords, soundsLikeQuestion, Action, Context } from './commands';
import { useSettings } from '../settings/Settings';
import { speechLocale } from '../i18n';

/**
 * Always-on listening for "Yo Banana, <command>".
 *
 * Uses Apple's speech recogniser (on-device when the phone supports it) in
 * continuous mode. iOS ends a listening session now and then, so we simply
 * start a new one. Music from other apps keeps playing while we listen.
 */

export type VoiceState = {
  status: 'off' | 'starting' | 'ready' | 'awake' | 'denied' | 'unavailable';
  heard?: string; // what you are saying right now, after "Yo Banana"
  last?: { said: string; doing: string; at: number }; // last command handled
  raw?: { text: string; at: number }; // everything the phone heard lately (shown dimmed, so you can see what it understands)
  error?: string; // last recogniser error, if any
};

const VoiceCtx = React.createContext<VoiceState>({ status: 'off' });
export const useVoice = () => React.useContext(VoiceCtx);

// Loaded lazily so an app build without the speech add-on still runs.
let SR: any = null;
try { SR = require('expo-speech-recognition'); } catch { SR = null; }

const AWAKE_MS = 6000; // how long Yo Banana waits for a command after the wake word
const SETTLE_MS = 1100; // pause after you stop talking before acting
const QUESTION_SETTLE_MS = 2200; // a question gets a longer pause, so you can think mid-sentence

/** onAction may return (a promise of) a newer line to show, e.g. "Calling Mom: tap Call" once the contact is found. */
/** context says what is on screen, so "pause" or "next" reach the YouTube video when it's showing. */
export function VoiceProvider({ onAction, paused = false, context, children }: { onAction: (a: Action) => void | string | Promise<string | void>; paused?: boolean; context?: () => Context; children: React.ReactNode }) {
  const [state, setState] = React.useState<VoiceState>({ status: SR ? 'starting' : 'unavailable' });
  const onActionRef = React.useRef(onAction);
  onActionRef.current = onAction;
  const contextRef = React.useRef(context);
  contextRef.current = context;
  // Latest settings and pause flag, read by the long-lived listener below.
  const { settings, t, loaded, update } = useSettings();
  const updateRef = React.useRef(update);
  updateRef.current = update;
  const cfg = React.useRef({ settings, t, paused });
  cfg.current = { settings, t, paused };
  const restartRef = React.useRef<() => void>(() => {});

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
      if (!alive || running || cfg.current.paused || AppState.currentState !== 'active') return;
      const { lang, wake } = cfg.current.settings;
      try {
        const onDevice = lang === 'en' && Platform.OS === 'ios' && typeof M.supportsOnDeviceRecognition === 'function' && M.supportsOnDeviceRecognition();
        M.start({
          lang: speechLocale(lang),
          interimResults: true,
          continuous: true,
          requiresOnDeviceRecognition: !!onDevice,
          addsPunctuation: false,
          contextualStrings: contextWords(wake, lang),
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
      const { settings: s, t: tr } = cfg.current;
      const action = parseCommand(said, s.lang, tr, s.aliases, contextRef.current?.() ?? {});
      const doing = action ? action.doing : tr.notUnderstood;
      set({ last: { said, doing, at: Date.now() } });
      if (action?.setWake) {
        // New wake phrase by voice: forget what training learned for the old one.
        updateRef.current({ wake: action.setWake, aliases: { ...s.aliases, wake: [] } });
      }
      if (action?.screen || action?.url || action?.comms) {
        const shown = { said, at: Date.now() };
        Promise.resolve(onActionRef.current(action)).then(next => {
          if (typeof next === 'string' && next) set({ last: { ...shown, doing: next, at: Date.now() } });
        }).catch(() => {});
      }
      sleep();
      try { M.abort(); } catch {}
    };

    const subs = [
      // While paused (settings/training screen) another part of the app owns the recogniser: ignore its events.
      M.addListener('start', () => { if (cfg.current.paused) return; failures = 0; transcript = ''; cmdStart = -1; set({ status: 'ready' }); }),
      M.addListener('end', () => { running = false; transcript = ''; cmdStart = -1; scheduleRestart(); }),
      M.addListener('error', (e: any) => {
        running = false;
        if (cfg.current.paused) return;
        if (e?.error === 'not-allowed') { set({ status: 'denied' }); return; }
        if (e?.error !== 'no-speech' && e?.error !== 'aborted') { failures++; set({ error: `${e?.error ?? 'error'}${e?.message ? ': ' + e.message : ''}` }); }
        scheduleRestart();
      }),
      M.addListener('result', (e: any) => {
        if (cfg.current.paused) return;
        const text: string = e?.results?.[0]?.transcript ?? '';
        transcript = text;
        set({ raw: { text, at: Date.now() }, error: undefined });
        let wake = -1;
        try { wake = findWake(text, cfg.current.settings.wake, cfg.current.settings.aliases); } catch (err: any) { set({ error: 'match: ' + (err?.message ?? err) }); }
        if (wake >= 0 && wake !== cmdStart) {
          // Heard "Yo Banana" (again): listen for a command.
          cmdStart = wake;
          set({ status: 'awake', heard: '' });
          clearTimeout(awakeTimer);
          awakeTimer = setTimeout(() => {
            // No command came: show the app row so you can pick one.
            if (cmdStart >= 0 && !transcript.slice(cmdStart).trim()) {
              onActionRef.current({ screen: '02-yo-banana-apps', doing: cfg.current.t.doApps });
            }
            sleep();
          }, AWAKE_MS);
        }
        if (cmdStart >= 0) {
          set({ heard: text.slice(cmdStart).trim() });
          clearTimeout(settleTimer);
          if (e?.isFinal) act();
          else settleTimer = setTimeout(act, soundsLikeQuestion(text.slice(cmdStart), cfg.current.settings.lang) ? QUESTION_SETTLE_MS : SETTLE_MS);
        }
      }),
    ];

    (async () => {
      const p = await M.requestPermissionsAsync().catch(() => ({ granted: false }));
      if (!alive) return;
      if (!p.granted) { set({ status: 'denied' }); return; }
      start();
    })();

    // Called when the language, wake phrase or pause flag changes: start a fresh session.
    restartRef.current = () => {
      if (running) { try { M.abort(); } catch {} }
      else if (!cfg.current.paused) { failures = 0; scheduleRestart(); }
      if (cfg.current.paused) set({ status: 'off', heard: undefined });
    };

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

  React.useEffect(() => { if (loaded) restartRef.current(); }, [settings.lang, settings.wake, paused, loaded]);

  return <VoiceCtx.Provider value={state}>{children}</VoiceCtx.Provider>;
}
