import React from 'react';
import * as Location from 'expo-location';
import { client, useAccounts } from '../accounts/Accounts';
import { useSettings } from '../settings/Settings';

/**
 * Ask AI: sends a spoken question to Yo Banana's AI helper and keeps the answer.
 *
 * The AI runs in your Travel One backend (so no AI key lives in this app), which
 * is why you need to be signed in to Travel One in Settings. It also gets your
 * rough position and local time, so "near me" and "tonight" work, plus your last
 * few questions, so follow-ups like "and on Sunday?" make sense.
 */

export type AskError = 'signin' | 'not-allowed' | 'busy' | 'offline' | 'failed';
export type AskState = {
  status: 'idle' | 'thinking' | 'done' | 'error';
  question?: string;
  answer?: string;
  refused?: boolean;
  sources?: { title: string; url: string }[];
  error?: AskError;
};

type Ctx = { state: AskState; ask: (question: string) => void };
const AskCtx = React.createContext<Ctx>({ state: { status: 'idle' }, ask: () => {} });
export const useAsk = () => React.useContext(AskCtx);

const FOLLOW_UP_MS = 10 * 60 * 1000; // earlier questions count as context for 10 minutes

type Place = { lat: number; lon: number; city?: string; region?: string; country?: string };

/** Where you are, roughly: the last known GPS fix plus the city (looked up once per area). */
async function wherePlace(cache: React.MutableRefObject<Place | null>): Promise<Place | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (perm.status !== 'granted') return null;
    const pos = await Location.getLastKnownPositionAsync();
    if (!pos) return null;
    const { latitude: lat, longitude: lon } = pos.coords;
    const c = cache.current;
    if (c && Math.abs(c.lat - lat) < 0.02 && Math.abs(c.lon - lon) < 0.02) return { ...c, lat, lon };
    let place: Place = { lat, lon };
    try {
      const [g] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
      if (g) place = { lat, lon, city: g.city ?? g.subregion ?? undefined, region: g.region ?? undefined, country: g.isoCountryCode ?? undefined };
    } catch {}
    cache.current = place;
    return place;
  } catch {
    return null;
  }
}

/** Reads the error code the AI helper sends back with a failed call. */
async function errorCode(err: any): Promise<string> {
  try {
    const body = await err?.context?.json?.();
    if (body?.error) return String(body.error);
  } catch {}
  return err?.name === 'FunctionsFetchError' ? 'network' : 'error';
}

export function AskProvider({ children }: { children: React.ReactNode }) {
  const acc = useAccounts();
  const { settings } = useSettings();
  const [state, setState] = React.useState<AskState>({ status: 'idle' });
  const history = React.useRef<{ q: string; a: string; at: number }[]>([]);
  const placeCache = React.useRef<Place | null>(null);
  const seq = React.useRef(0);
  const live = React.useRef({ signedIn: false, lang: settings.lang });
  live.current = { signedIn: !!acc?.email.travel, lang: settings.lang };

  const ask = React.useCallback((question: string) => {
    const q = question.trim();
    if (!q) return;
    const id = ++seq.current;
    if (!live.current.signedIn) { setState({ status: 'error', question: q, error: 'signin' }); return; }
    setState({ status: 'thinking', question: q });
    (async () => {
      const where = await wherePlace(placeCache);
      let timezone: string | undefined;
      try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
      const now = new Date();
      const recent = history.current.filter(h => Date.now() - h.at < FOLLOW_UP_MS).slice(-3);
      // Never stay on "thinking…" forever: after 30 s, say the connection failed.
      const timeout = new Promise<{ data: any; error: any }>(r => setTimeout(() => r({ data: null, error: { name: 'FunctionsFetchError' } }), 30000));
      const { data, error } = await Promise.race([timeout, client('travel').functions.invoke('yo-banana-ask', {
        body: {
          question: q,
          lang: live.current.lang,
          history: recent.map(({ q, a }) => ({ q, a })),
          where: { ...(where ?? {}), timezone },
          localTime: now.toLocaleString('en-CA', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
        },
      })]);
      if (id !== seq.current) return; // a newer question was asked meanwhile
      if (error) {
        const code = await errorCode(error);
        const e: AskError = code === 'signed-out' ? 'signin' : code === 'not-allowed' ? 'not-allowed' : code === 'busy' ? 'busy' : code === 'network' ? 'offline' : 'failed';
        if (id === seq.current) setState({ status: 'error', question: q, error: e });
        return;
      }
      const answer = String(data?.answer ?? '').trim();
      if (data?.refused || !answer) { setState({ status: 'done', question: q, refused: true }); return; }
      history.current = [...recent, { q, a: answer, at: Date.now() }];
      setState({ status: 'done', question: q, answer, sources: Array.isArray(data?.sources) ? data.sources : [] });
    })().catch(() => { if (id === seq.current) setState({ status: 'error', question: q, error: 'failed' }); });
  }, []);

  const value = React.useMemo(() => ({ state, ask }), [state, ask]);
  return <AskCtx.Provider value={value}>{children}</AskCtx.Provider>;
}
