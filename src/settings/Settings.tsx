import React from 'react';
import { Lang, STRINGS, Strings, langFromDevice } from '../i18n';

/**
 * Per-user settings, saved on the phone: language, wake phrase and the
 * voice training ("aliases": how this phone hears each phrase for this user).
 * Nothing leaves the device.
 */

export const DEFAULT_WAKE = 'Yo Banana';

export type Settings = {
  lang: Lang;
  wake: string;
  /** Command id (or "wake") → normalised phrases the recogniser produced for this user. */
  aliases: Record<string, string[]>;
  /** False until the user has seen the settings screen once. */
  setupDone: boolean;
};

type Ctx = {
  settings: Settings;
  loaded: boolean;
  t: Strings;
  update: (patch: Partial<Settings>) => void;
  addAlias: (key: string, phrase: string) => void;
};

// Loaded lazily so an app build without these add-ons still runs (falls back to memory only).
let Storage: any = null;
try { Storage = require('@react-native-async-storage/async-storage').default; } catch { Storage = null; }
let Localization: any = null;
try { Localization = require('expo-localization'); } catch { Localization = null; }

const KEY = 'yb.settings.v1';

function deviceLang(): Lang {
  try { return langFromDevice(Localization?.getLocales?.()[0]?.languageCode); } catch { return 'en'; }
}

const initial: Settings = { lang: deviceLang(), wake: DEFAULT_WAKE, aliases: {}, setupDone: false };

const SettingsCtx = React.createContext<Ctx>({
  settings: initial, loaded: false, t: STRINGS[initial.lang], update: () => {}, addAlias: () => {},
});
export const useSettings = () => React.useContext(SettingsCtx);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = React.useState<Settings>(initial);
  const [loaded, setLoaded] = React.useState(!Storage);

  React.useEffect(() => {
    if (!Storage) return;
    Storage.getItem(KEY)
      .then(async (raw: string | null) => {
        if (raw) {
          const s = JSON.parse(raw);
          setSettings(prev => ({ ...prev, ...s, aliases: s.aliases ?? {} }));
          return;
        }
        // Earlier versions saved only { wakePhrase } under another key: carry it over.
        const old = await Storage.getItem('yobanana.settings.v1');
        const wake = old && JSON.parse(old)?.wakePhrase;
        if (wake) setSettings(prev => ({ ...prev, wake }));
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const save = (s: Settings) => { Storage?.setItem(KEY, JSON.stringify(s)).catch(() => {}); };

  const update = React.useCallback((patch: Partial<Settings>) => {
    setSettings(prev => { const next = { ...prev, ...patch }; save(next); return next; });
  }, []);

  const addAlias = React.useCallback((key: string, phrase: string) => {
    const p = phrase.trim();
    if (!p) return;
    setSettings(prev => {
      const list = prev.aliases[key] ?? [];
      if (list.includes(p)) return prev;
      const next = { ...prev, aliases: { ...prev.aliases, [key]: [...list, p].slice(-8) } };
      save(next);
      return next;
    });
  }, []);

  const value = React.useMemo(
    () => ({ settings, loaded, t: STRINGS[settings.lang], update, addAlias }),
    [settings, loaded, update, addAlias],
  );
  return <SettingsCtx.Provider value={value}>{children}</SettingsCtx.Provider>;
}
