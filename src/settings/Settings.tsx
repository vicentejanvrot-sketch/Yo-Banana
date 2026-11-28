import React from 'react';

/**
 * Personal settings, saved on the phone so they survive closing the app.
 * For now just the wake phrase ("Yo Banana" unless you change it).
 */

export const DEFAULT_WAKE = 'Yo Banana';
const KEY = 'yobanana.settings.v1';

type Settings = { wakePhrase: string };
type Ctx = Settings & { setWakePhrase: (p: string) => void };

const SettingsCtx = React.createContext<Ctx>({ wakePhrase: DEFAULT_WAKE, setWakePhrase: () => {} });
export const useSettings = () => React.useContext(SettingsCtx);

// Loaded lazily so a build without the storage add-on still runs (settings then last until the app closes).
let Storage: any = null;
try { Storage = require('@react-native-async-storage/async-storage').default; } catch { Storage = null; }

/** Tidies a spoken phrase: trims, drops punctuation, capitalises each word. */
export function tidyPhrase(p: string) {
  return p.replace(/[^a-zA-Z0-9\u00C0-\u024F' ]+/g, ' ').replace(/\s+/g, ' ').trim()
    .split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
}

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = React.useState<Settings>({ wakePhrase: DEFAULT_WAKE });

  React.useEffect(() => {
    Storage?.getItem(KEY).then((raw: string | null) => {
      if (!raw) return;
      try { const saved = JSON.parse(raw); if (saved?.wakePhrase) setS(x => ({ ...x, ...saved })); } catch {}
    }).catch(() => {});
  }, []);

  const setWakePhrase = React.useCallback((p: string) => {
    const wakePhrase = tidyPhrase(p) || DEFAULT_WAKE;
    setS(x => {
      const next = { ...x, wakePhrase };
      Storage?.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  return <SettingsCtx.Provider value={{ ...s, setWakePhrase }}>{children}</SettingsCtx.Provider>;
}
