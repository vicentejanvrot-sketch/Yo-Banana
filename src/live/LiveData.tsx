import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import * as ScreenOrientation from 'expo-screen-orientation';

/**
 * Live data for the glance layer: where you are, which way you face, the
 * street you are on, nearby streets for the mini map, and the weather.
 *
 * Sources (all free, no keys):
 * - Location and heading: the phone (expo-location).
 * - Weather: Open-Meteo, refreshed every 15 minutes.
 * - Streets: OpenStreetMap via the Overpass API, refetched after you move ~150 m.
 */

export type Street = { name?: string; kind: string; pts: { x: number; y: number }[] };
export type Weather = { temp: number; label: string; icon: 'sun' | 'moon' | 'cloud' | 'rain' | 'snow' | 'storm' | 'fog' };
export type Live = {
  status: 'starting' | 'denied' | 'ok';
  coords?: { lat: number; lon: number };
  heading?: number; // degrees, 0 = north, direction you face
  street?: string;
  streets: Street[];
  mapCenter?: { lat: number; lon: number };
  weather?: Weather;
};

const LiveCtx = React.createContext<Live>({ status: 'starting', streets: [] });
export const useLive = () => React.useContext(LiveCtx);

const M_PER_DEG_LAT = 111320;
/** Metres east (x) and north (y) of `o`. */
export function toMetres(o: { lat: number; lon: number }, p: { lat: number; lon: number }) {
  return { x: (p.lon - o.lon) * M_PER_DEG_LAT * Math.cos((o.lat * Math.PI) / 180), y: (p.lat - o.lat) * M_PER_DEG_LAT };
}

function weatherFromCode(code: number, isDay: boolean): Pick<Weather, 'label' | 'icon'> {
  if (code === 0) return { label: 'Clear', icon: isDay ? 'sun' : 'moon' };
  if (code <= 2) return { label: 'Partly cloudy', icon: 'cloud' };
  if (code === 3) return { label: 'Cloudy', icon: 'cloud' };
  if (code === 45 || code === 48) return { label: 'Fog', icon: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: 'rain' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return { label: 'Rain', icon: 'rain' };
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: 'Snow', icon: 'snow' };
  if (code >= 95) return { label: 'Storm', icon: 'storm' };
  return { label: 'Cloudy', icon: 'cloud' };
}

async function fetchWeather(lat: number, lon: number): Promise<Weather | undefined> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=temperature_2m,weather_code,is_day&timezone=auto`;
  const r = await fetch(url);
  if (!r.ok) return undefined;
  const j = await r.json();
  const c = j?.current;
  if (!c) return undefined;
  return { temp: Math.round(c.temperature_2m), ...weatherFromCode(c.weather_code, c.is_day === 1) };
}

const ROADS = 'motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|service|footway|path|cycleway|steps';
/**
 * Public OpenStreetMap street servers. They're shared by everyone and often
 * busy, so all are asked at once and the first good answer wins.
 */
const OVERPASS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

/** The first promise that succeeds; fails only if all fail. */
const firstOk = <T,>(ps: Promise<T>[]) => new Promise<T>((resolve, reject) => {
  let left = ps.length;
  ps.forEach(p => p.then(resolve, e => { if (--left === 0) reject(e); }));
});

async function fetchStreets(lat: number, lon: number): Promise<Street[]> {
  const q = `[out:json][timeout:12];way(around:350,${lat},${lon})[highway~"^(${ROADS})$"];out geom;`;
  const stop = new AbortController();
  const ask = async (url: string) => {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(q),
      signal: stop.signal,
    });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    if (!Array.isArray(j.elements)) throw new Error('bad');
    return j.elements as any[];
  };
  const timer = setTimeout(() => stop.abort(), 15000);
  let elements: any[];
  try {
    elements = await firstOk(OVERPASS.map(ask));
  } finally {
    clearTimeout(timer);
    stop.abort(); // drop the slower servers
  }
  const o = { lat, lon };
  return elements
    .filter((e: any) => e.type === 'way' && Array.isArray(e.geometry))
    .map((e: any) => ({ name: e.tags?.name, kind: e.tags?.highway, pts: e.geometry.map((g: any) => toMetres(o, g)) }));
}

/** The last streets, kept on the phone so the map shows at once on the next start. */
const STREETS_KEY = 'yb.streets.v1';
type SavedStreets = { lat: number; lon: number; streets: Street[] };
const loadSavedStreets = async (): Promise<SavedStreets | null> => {
  try { const v = await AsyncStorage.getItem(STREETS_KEY); return v ? JSON.parse(v) : null; } catch { return null; }
};
const saveStreets = (v: SavedStreets) => { AsyncStorage.setItem(STREETS_KEY, JSON.stringify(v)).catch(() => {}); };

/** Distance in metres from point p to segment a-b. */
function distToSeg(p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = dx || dy ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function nearestStreetName(streets: Street[], here: { x: number; y: number }) {
  let best: string | undefined, bestD = 60; // only within 60 m
  for (const s of streets) {
    if (!s.name) continue;
    for (let i = 1; i < s.pts.length; i++) {
      const d = distToSeg(here, s.pts[i - 1], s.pts[i]);
      if (d < bestD) { bestD = d; best = s.name; }
    }
  }
  return best;
}

/** Turn the phone's heading into the direction you face, given landscape. */
function useOrientationOffset() {
  const [offset, setOffset] = React.useState(0);
  React.useEffect(() => {
    if (Platform.OS === 'web') return;
    const apply = (o: ScreenOrientation.Orientation) => {
      if (o === ScreenOrientation.Orientation.LANDSCAPE_LEFT) setOffset(-90);
      else if (o === ScreenOrientation.Orientation.LANDSCAPE_RIGHT) setOffset(90);
      else setOffset(0);
    };
    ScreenOrientation.getOrientationAsync().then(apply).catch(() => {});
    const sub = ScreenOrientation.addOrientationChangeListener(e => apply(e.orientationInfo.orientation));
    return () => ScreenOrientation.removeOrientationChangeListener(sub);
  }, []);
  return offset;
}

export function LiveProvider({ children }: { children: React.ReactNode }) {
  const [live, setLive] = React.useState<Live>({ status: 'starting', streets: [] });
  const offset = useOrientationOffset();
  const offsetRef = React.useRef(offset);
  offsetRef.current = offset;
  const lastWeather = React.useRef<{ t: number; lat: number; lon: number } | null>(null);
  const lastStreets = React.useRef<{ lat: number; lon: number } | null>(null);
  const loadingStreets = React.useRef(false);
  const lastGeo = React.useRef<{ t: number; lat: number; lon: number } | null>(null);
  const geoStreet = React.useRef<string | undefined>(undefined);

  React.useEffect(() => {
    let posSub: Location.LocationSubscription | undefined;
    let headSub: Location.LocationSubscription | undefined;
    let cancelled = false;

    const onPosition = async (lat: number, lon: number) => {
      setLive(l => {
        const here = l.mapCenter ? toMetres(l.mapCenter, { lat, lon }) : { x: 0, y: 0 };
        const street = nearestStreetName(l.streets, here) ?? geoStreet.current ?? l.street;
        return { ...l, status: 'ok', coords: { lat, lon }, street };
      });

      // The phone's own map service names the street quickly (Apple Maps on iPhone),
      // while the street lines are still loading or if they don't name it.
      const g = lastGeo.current;
      const now0 = Date.now();
      if (Platform.OS !== 'web' && (!g || (now0 - g.t > 20_000 && Math.hypot(toMetres(g, { lat, lon }).x, toMetres(g, { lat, lon }).y) > 40))) {
        lastGeo.current = { t: now0, lat, lon };
        Location.reverseGeocodeAsync({ latitude: lat, longitude: lon })
          .then(r => {
            const name = r?.[0]?.street;
            if (!name || cancelled) return;
            geoStreet.current = name;
            setLive(l => {
              const here = l.mapCenter && l.coords ? toMetres(l.mapCenter, l.coords) : null;
              return here && nearestStreetName(l.streets, here) ? l : { ...l, street: name };
            });
          })
          .catch(() => {});
      }

      const now = Date.now();
      const w = lastWeather.current;
      if (!w || now - w.t > 15 * 60_000 || Math.hypot(toMetres(w, { lat, lon }).x, toMetres(w, { lat, lon }).y) > 5000) {
        lastWeather.current = { t: now, lat, lon };
        fetchWeather(lat, lon).then(weather => { if (!cancelled && weather) setLive(l => ({ ...l, weather })); }).catch(() => { lastWeather.current = null; });
      }

      const s = lastStreets.current;
      const moved = s ? Math.hypot(toMetres(s, { lat, lon }).x, toMetres(s, { lat, lon }).y) : Infinity;
      if (moved > 150 && !loadingStreets.current) {
        loadingStreets.current = true;
        fetchStreets(lat, lon)
          .then(streets => {
            if (cancelled) return;
            lastStreets.current = { lat, lon };
            if (streets.length) saveStreets({ lat, lon, streets });
            setLive(l => ({ ...l, streets, mapCenter: { lat, lon }, street: nearestStreetName(streets, toMetres({ lat, lon }, l.coords ?? { lat, lon })) ?? l.street }));
          })
          .catch(() => {})
          .finally(() => { loadingStreets.current = false; });
      }
    };

    // Show the streets from last time right away; fresh ones replace them once they arrive.
    loadSavedStreets().then(saved => {
      if (!saved || cancelled) return;
      setLive(l => l.streets.length ? l : { ...l, streets: saved.streets, mapCenter: { lat: saved.lat, lon: saved.lon } });
    });

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync().catch(() => ({ status: 'denied' as const }));
      if (cancelled) return;
      if (status !== 'granted') { setLive(l => ({ ...l, status: 'denied' })); return; }

      const first = await Location.getLastKnownPositionAsync().catch(() => null);
      if (first && !cancelled) onPosition(first.coords.latitude, first.coords.longitude);

      posSub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 10, timeInterval: 3000 },
        p => onPosition(p.coords.latitude, p.coords.longitude),
      );

      if (Platform.OS !== 'web') {
        let last = -999;
        headSub = await Location.watchHeadingAsync(h => {
          const raw = h.trueHeading >= 0 ? h.trueHeading : h.magHeading;
          const facing = (((raw + offsetRef.current) % 360) + 360) % 360;
          const diff = Math.abs(((facing - last + 540) % 360) - 180);
          if (diff >= 2) { last = facing; setLive(l => ({ ...l, heading: Math.round(facing) })); }
        });
      }
    })().catch(() => setLive(l => ({ ...l, status: 'denied' })));

    return () => { cancelled = true; posSub?.remove(); headSub?.remove(); };
  }, []);

  return <LiveCtx.Provider value={live}>{children}</LiveCtx.Provider>;
}

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compassPoint = (deg: number) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
