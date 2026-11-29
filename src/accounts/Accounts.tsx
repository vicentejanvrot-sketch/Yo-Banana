import 'react-native-url-polyfill/auto';
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

/**
 * Your Travel One and My Feeds accounts.
 *
 * Yo Banana signs in to each app's own database with your email and password
 * (the same ones you use in those apps), then reads your trips and feed posts
 * directly. Each database only returns your own rows, so nobody else's data
 * is ever reachable. Sessions are kept on the phone and renew themselves.
 *
 * Feeds are only *scanned* for new posts when you say "refresh all feeds".
 * Opening the panel just reads what is already saved in My Feeds.
 */

export type AppId = 'travel' | 'feeds';

// My Feeds uses its public anon key (the same one the My Feeds app ships; its newer publishable key is not enabled).
// Publishable keys: meant to ship inside apps, they only allow what each database's row rules allow.
const CONF: Record<AppId, { url: string; key: string }> = {
  travel: { url: 'https://vosccxgxfzqdguhhoczi.supabase.co', key: 'sb_publishable_G8GKAq2SScFKPSAFVEMoag_gP1rLpD6' },
  feeds: { url: 'https://wavkxbkirkyjwtnszmya.supabase.co', key: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Indhdmt4Ymtpcmt5and0bnN6bXlhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjkyMjQxNjcsImV4cCI6MjA4NDgwMDE2N30.kBXxvf6bPTx7DuFD_PRMTmcOzKCv9rJmVonl_rTAPiE' },
};

const clients: Partial<Record<AppId, SupabaseClient>> = {};
/** The signed-in Supabase client for one of your apps (Travel One also runs Yo Banana's Ask AI). */
export function client(app: AppId): SupabaseClient {
  if (!clients[app]) {
    clients[app] = createClient(CONF[app].url, CONF[app].key, {
      auth: { storage: AsyncStorage, storageKey: `yb.${app}.auth`, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    });
  }
  return clients[app]!;
}

// ---------- Travel One ----------

export type TravelRow = { day: string; date: string; title: string; detail: string; kind: 'flight' | 'move' | 'stay' | 'place' };
export type TravelData = {
  trip: { name: string; destination?: string; start?: string; end?: string };
  when: 'now' | 'next' | 'last';
  daysAway: number; // days until the trip starts (next), or since it ended (last)
  rows: TravelRow[];
};

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T12:00:00') - Date.parse(b + 'T12:00:00')) / 86400000);
const timeOf = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
};

async function loadTravel(): Promise<TravelData | null> {
  const sb = client('travel');
  const { data: u } = await sb.auth.getUser();
  const uid = u.user?.id;
  if (!uid) throw new Error('signed-out');

  const cols = 'id, name, destination, start_date, end_date, status';
  const own = await sb.from('trips').select(cols).eq('user_id', uid);
  if (own.error) throw own.error;
  let trips: any[] = own.data ?? [];
  const collab = await sb.from('trip_collaborators').select('trip_id').eq('collaborator_id', uid);
  const ids = (collab.data ?? []).map((r: any) => r.trip_id).filter((id: string) => !trips.some(t => t.id === id));
  if (ids.length) {
    const more = await sb.from('trips').select(cols).in('id', ids);
    trips = trips.concat(more.data ?? []);
  }
  trips = trips.filter(t => t.start_date);
  if (!trips.length) return null;

  const today = isoDay(new Date());
  const now = trips.filter(t => t.start_date <= today && (t.end_date ?? t.start_date) >= today).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const next = trips.filter(t => t.start_date > today).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const last = trips.filter(t => (t.end_date ?? t.start_date) < today).sort((a, b) => (b.end_date ?? b.start_date).localeCompare(a.end_date ?? a.start_date));
  const trip = now[0] ?? next[0] ?? last[0];
  const when: TravelData['when'] = now[0] ? 'now' : next[0] ? 'next' : 'last';
  const daysAway = when === 'next' ? dayDiff(trip.start_date, today) : when === 'last' ? dayDiff(today, trip.end_date ?? trip.start_date) : 0;
  // From today on while travelling; the whole trip otherwise.
  const from = when === 'now' ? today : trip.start_date;

  const [legs, cities, places] = await Promise.all([
    sb.from('trip_transportations').select('transport_type, departure_location, arrival_location, departure_time, carrier_name, flight_number, terminal, gate').eq('trip_id', trip.id),
    sb.from('trip_cities').select('city, country, start_date, accommodation_name, accommodation_checkin').eq('trip_id', trip.id),
    sb.from('places').select('name, category, visit_date, time_of_day, reservation_time, sort_order').eq('trip_id', trip.id).gte('visit_date', from).order('visit_date').order('sort_order').limit(30),
  ]);

  const rows: (TravelRow & { sort: string })[] = [];
  for (const l of legs.data ?? []) {
    if (!l.departure_time) continue;
    const date = isoDay(new Date(l.departure_time));
    if (date < from) continue;
    const flight = l.transport_type === 'flight';
    const detail = [l.flight_number || l.carrier_name, timeOf(l.departure_time), l.terminal && `Terminal ${l.terminal}`, l.gate && `Gate ${l.gate}`].filter(Boolean).join(' · ');
    rows.push({ date, day: '', kind: flight ? 'flight' : 'move', title: `${l.departure_location || '?'} → ${l.arrival_location || '?'}`, detail, sort: date + l.departure_time });
  }
  for (const c of cities.data ?? []) {
    if (!c.start_date || c.start_date < from || !c.accommodation_name) continue;
    rows.push({ date: c.start_date, day: '', kind: 'stay', title: `Check in · ${c.accommodation_name}`, detail: [c.city, c.accommodation_checkin && `from ${c.accommodation_checkin}`].filter(Boolean).join(' · '), sort: c.start_date + 'T15' });
  }
  for (const p of places.data ?? []) {
    if (!p.visit_date) continue;
    const at = p.reservation_time ? timeOf(p.reservation_time) : p.time_of_day || '';
    rows.push({ date: p.visit_date, day: '', kind: 'place', title: p.name, detail: [p.category, at].filter(Boolean).join(' · '), sort: p.visit_date + (p.reservation_time ?? 'T12') + String(p.sort_order ?? 0).padStart(4, '0') });
  }
  rows.sort((a, b) => a.sort.localeCompare(b.sort));
  return {
    trip: { name: trip.name, destination: trip.destination ?? undefined, start: trip.start_date, end: trip.end_date ?? undefined },
    when, daysAway,
    rows: rows.slice(0, 6).map(({ sort, ...r }) => r),
  };
}

// ---------- My Feeds ----------

/** The statuses the My Feeds app uses for each post (shown there as New, Seen, Liked, Watch later). */
export type FeedStatus = 'not_watched' | 'watched' | 'liked' | 'watch_later';
export const PAGE = 5; // cards shown at once in the panel
const MAX_POSTS = 30;

export type FeedPost = {
  id: string; platform: string; who: string; title: string; summary?: string; publishedAt?: string; fresh: boolean; video: boolean; url?: string;
  status: FeedStatus;
  videoId?: string; body?: string; videoUrl?: string; image?: string; // what the in-panel player needs
};
export type FeedsData = { posts: FeedPost[]; newCount: number; lastRun?: string };

/** First non-empty value from the post's own media (embedded quotes are skipped). */
function firstMedia(media: any, pick: (m: any) => string | undefined): string | undefined {
  if (!Array.isArray(media)) return undefined;
  for (const m of media) {
    if (!m || m.isEmbed || m.is_embed) continue;
    const v = pick(m);
    if (typeof v === 'string' && v.startsWith('http')) return v;
  }
  return undefined;
}

/**
 * The post's own video, like the My Feeds app plays it: HLS first (it has the
 * sound), MP4 otherwise. Instagram videos saved behind My Feeds' media proxy
 * are played straight from Instagram's servers, which is smoother.
 */
function playableVideo(media: any): string | undefined {
  const raw = firstMedia(media, m => m.hlsUrl || m.hls_url) ?? firstMedia(media, m => m.videoUrl || m.video_url);
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    if (u.pathname.endsWith('/functions/v1/media-proxy')) {
      const inner = u.searchParams.get('u');
      if (inner) {
        const host = new URL(inner).hostname.toLowerCase();
        if (host.endsWith('.cdninstagram.com') || host.endsWith('.fbcdn.net')) return inner;
      }
    }
  } catch {}
  return raw;
}

/** Instagram links stop working 2–3 days after saving (the hex "oe" time in the link). */
export function linkExpired(raw?: string): boolean {
  if (!raw) return false;
  try {
    let u = new URL(raw);
    const inner = u.searchParams.get('u');
    if (inner) u = new URL(inner);
    const oe = u.searchParams.get('oe');
    if (!oe) return false;
    return parseInt(oe, 16) * 1000 < Date.now() + 10 * 60_000;
  } catch { return false; }
}

async function loadFeeds(): Promise<FeedsData> {
  const sb = client('feeds');
  const { data: u } = await sb.auth.getUser();
  if (!u.user) throw new Error('signed-out');
  const [items, fresh, runs] = await Promise.all([
    sb.from('items').select('id, platform, title, url, channel_name, author_handle, published_at, user_status, video_id, body, media, thumbnail_url, item_analysis(short_summary)')
      .order('published_at', { ascending: false, nullsFirst: false }).limit(MAX_POSTS),
    sb.from('items').select('id', { count: 'exact', head: true }).or('user_status.is.null,user_status.eq.not_watched'),
    sb.from('runs').select('started_at, finished_at, status').order('started_at', { ascending: false }).limit(1),
  ]);
  if (items.error) throw items.error;
  const posts: FeedPost[] = (items.data ?? []).map((r: any) => {
    const a = Array.isArray(r.item_analysis) ? r.item_analysis[0] : r.item_analysis;
    const platform = (r.platform || 'youtube').toLowerCase();
    return {
      id: r.id,
      platform,
      who: r.channel_name || r.author_handle || '',
      title: r.title || (r.body ? String(r.body).slice(0, 120) : ''),
      summary: a?.short_summary || undefined,
      publishedAt: r.published_at || undefined,
      fresh: !r.user_status || r.user_status === 'not_watched',
      status: (['watched', 'liked', 'watch_later'].includes(r.user_status) ? r.user_status : 'not_watched') as FeedStatus,
      video: platform === 'youtube' || !!r.video_id,
      url: r.url || (platform === 'youtube' && r.video_id ? `https://www.youtube.com/watch?v=${r.video_id}` : undefined),
      videoId: platform === 'youtube' ? r.video_id || undefined : undefined,
      body: r.body || undefined,
      videoUrl: playableVideo(r.media),
      image: firstMedia(r.media, m => m.image || m.preview || m.url_image) || r.thumbnail_url || undefined,
    };
  });
  const run = runs.data?.[0];
  return { posts, newCount: fresh.count ?? 0, lastRun: run?.finished_at || run?.started_at || undefined };
}

/** "refresh all feeds": scans every feed for new posts, one after another, like the My Feeds app does. */
async function scanFeeds(onProgress: (done: number, total: number) => void) {
  const sb = client('feeds');
  const { data: agents, error } = await sb.from('agents').select('id').order('created_at');
  if (error) throw error;
  const list = agents ?? [];
  onProgress(0, list.length);
  for (let i = 0; i < list.length; i++) {
    const now = new Date().toISOString();
    const run = await sb.from('runs').insert({ agent_id: list[i].id, status: 'running', started_at: now }).select('id').single();
    if (!run.error && run.data) {
      // The scan replies when it is done (up to ~2.5 minutes); a timeout still lets it finish in the background.
      await sb.functions.invoke('run-agent', { body: { agentId: list[i].id, runId: run.data.id } }).catch(() => {});
    }
    onProgress(i + 1, list.length);
  }
}

// ---------- Context ----------

type Load<T> = { data?: T | null; loading: boolean; error?: string; at?: number };
export type Accounts = {
  email: Record<AppId, string | undefined>; // signed-in email per app
  ready: boolean;
  signIn: (app: AppId, email: string, password: string) => Promise<string | null>;
  signOut: (app: AppId) => Promise<void>;
  travel: Load<TravelData>;
  feeds: Load<FeedsData> & { scanning?: { done: number; total: number } };
  feedSel: number; // which post card is highlighted (0 = first)
  moveFeed: (delta: number) => void;
  /** Shows the next (1) or previous (-1) five cards. */
  pageFeed: (delta: number) => void;
  /** Marks a post (the highlighted one by default) the way the My Feeds app does. Saved to your My Feeds account. */
  setFeedStatus: (status: FeedStatus, index?: number) => Promise<boolean>;
  selectFeed: (index: number) => void;
  /** Plays a post inside the My Feeds panel (never in another app). */
  openFeed: (index?: number) => boolean;
  playing: boolean; // the selected post is open in the panel's player
  closeFeed: () => void;
  /** Asks My Feeds for new Instagram video links when the saved ones expired. */
  freshVideo: (postId: string) => Promise<string | undefined>;
  loadTravel: (force?: boolean) => void;
  loadFeeds: (force?: boolean) => void;
  refreshAllFeeds: () => void;
};

const Ctx = React.createContext<Accounts | null>(null);
export const useAccounts = () => React.useContext(Ctx);

const CACHE = { travel: 'yb.cache.travel', feeds: 'yb.cache.feeds' };
const STALE_MS = 60_000;

export function AccountsProvider({ children }: { children: React.ReactNode }) {
  const [email, setEmail] = React.useState<Record<AppId, string | undefined>>({ travel: undefined, feeds: undefined });
  const [ready, setReady] = React.useState(false);
  const [travel, setTravel] = React.useState<Load<TravelData>>({ loading: false });
  const [feeds, setFeeds] = React.useState<Accounts['feeds']>({ loading: false });
  const busy = React.useRef({ travel: false, feeds: false, scan: false });
  const [feedSel, setFeedSel] = React.useState(0);
  const feedsRef = React.useRef(feeds);
  feedsRef.current = feeds;
  const selRef = React.useRef(0);
  selRef.current = feedSel;
  const shown = () => feedsRef.current.data?.posts.length ?? 0;
  const moveFeed = React.useCallback((d: number) => { const n = shown(); if (n) setFeedSel(i => (i + d + n) % n); }, []);
  const pageFeed = React.useCallback((d: number) => {
    const n = shown();
    if (!n) return;
    const pages = Math.ceil(n / PAGE);
    setFeedSel(i => ((Math.floor(i / PAGE) + d + pages) % pages) * PAGE);
  }, []);
  const setFeedStatus = React.useCallback(async (status: FeedStatus, i?: number) => {
    const posts = feedsRef.current.data?.posts ?? [];
    const post = posts[i ?? selRef.current];
    if (!post) return false;
    const before = post.status;
    const patch = (st: FeedStatus) => setFeeds(f => {
      if (!f.data) return f;
      const was = f.data.posts.find(p => p.id === post.id);
      const delta = was ? (was.fresh ? 1 : 0) - (st === 'not_watched' ? 1 : 0) : 0;
      const data = { ...f.data, newCount: Math.max(0, f.data.newCount - delta), posts: f.data.posts.map(p => p.id === post.id ? { ...p, status: st, fresh: st === 'not_watched' } : p) };
      AsyncStorage.setItem(CACHE.feeds, JSON.stringify(data)).catch(() => {});
      return { ...f, data };
    });
    patch(status); // shows right away; put back if My Feeds refuses
    try {
      const { error } = await client('feeds').from('items').update({ user_status: status }).eq('id', post.id);
      if (error) throw error;
      return true;
    } catch { patch(before); return false; }
  }, []);
  const selectFeed = React.useCallback((i: number) => { const n = shown(); if (n) setFeedSel(Math.max(0, Math.min(n - 1, i))); }, []);
  const openFeed = React.useCallback((i?: number) => {
    const posts = feedsRef.current.data?.posts ?? [];
    const idx = i ?? selRef.current;
    const post = posts[idx];
    if (!post) return false;
    setFeedSel(idx);
    setPlaying(true);
    return true;
  }, []);
  const [playing, setPlaying] = React.useState(false);
  const closeFeed = React.useCallback(() => setPlaying(false), []);
  const freshVideo = React.useCallback(async (postId: string) => {
    try {
      const { data } = await client('feeds').functions.invoke('refresh-media', { body: { itemId: postId } });
      const url = data?.refreshed ? playableVideo(data.media) : undefined;
      if (url) {
        setFeeds(f => f.data ? { ...f, data: { ...f.data, posts: f.data.posts.map(p => p.id === postId ? { ...p, videoUrl: url } : p) } } : f);
      }
      return url;
    } catch { return undefined; }
  }, []);
  const at = React.useRef({ travel: 0, feeds: 0 });

  React.useEffect(() => {
    let alive = true;
    (async () => {
      const out: Record<AppId, string | undefined> = { travel: undefined, feeds: undefined };
      for (const app of ['travel', 'feeds'] as AppId[]) {
        try { const { data } = await client(app).auth.getSession(); out[app] = data.session?.user?.email ?? undefined; } catch {}
      }
      // Last data shown, so the panel isn't empty while the new copy loads.
      try {
        const [t, f] = await Promise.all([AsyncStorage.getItem(CACHE.travel), AsyncStorage.getItem(CACHE.feeds)]);
        if (alive && t && out.travel) setTravel({ loading: false, data: JSON.parse(t) });
        if (alive && f && out.feeds) setFeeds({ loading: false, data: JSON.parse(f) });
      } catch {}
      if (alive) { setEmail(out); setReady(true); }
    })();
    return () => { alive = false; };
  }, []);

  const doLoadTravel = React.useCallback((force = false) => {
    if (busy.current.travel || (!force && Date.now() - at.current.travel < STALE_MS)) return;
    busy.current.travel = true;
    setTravel(s => ({ ...s, loading: true, error: undefined }));
    loadTravel()
      .then(data => { at.current.travel = Date.now(); setTravel({ loading: false, data, at: Date.now() }); AsyncStorage.setItem(CACHE.travel, JSON.stringify(data)).catch(() => {}); })
      .catch(e => setTravel(s => ({ ...s, loading: false, error: e?.message === 'signed-out' ? 'signed-out' : 'offline' })))
      .finally(() => { busy.current.travel = false; });
  }, []);

  const doLoadFeeds = React.useCallback((force = false) => {
    if (busy.current.feeds || (!force && Date.now() - at.current.feeds < STALE_MS)) return;
    busy.current.feeds = true;
    setFeeds(s => ({ ...s, loading: true, error: undefined }));
    loadFeeds()
      .then(data => { at.current.feeds = Date.now(); setFeeds(s => ({ ...s, loading: false, data, at: Date.now() })); AsyncStorage.setItem(CACHE.feeds, JSON.stringify(data)).catch(() => {}); })
      .catch(e => setFeeds(s => ({ ...s, loading: false, error: e?.message === 'signed-out' ? 'signed-out' : 'offline' })))
      .finally(() => { busy.current.feeds = false; });
  }, []);

  const refreshAllFeeds = React.useCallback(() => {
    if (busy.current.scan) return;
    busy.current.scan = true;
    scanFeeds((done, total) => setFeeds(s => ({ ...s, scanning: { done, total } })))
      .catch(() => {})
      .finally(() => {
        busy.current.scan = false;
        setFeeds(s => ({ ...s, scanning: undefined }));
        doLoadFeeds(true);
      });
  }, [doLoadFeeds]);

  const signIn = React.useCallback(async (app: AppId, mail: string, password: string) => {
    try {
      const { data, error } = await client(app).auth.signInWithPassword({ email: mail.trim(), password });
      if (error || !data.session) return error?.message || 'Sign-in failed';
      setEmail(e => ({ ...e, [app]: data.session!.user.email ?? mail.trim() }));
      at.current[app] = 0;
      if (app === 'travel') doLoadTravel(true); else doLoadFeeds(true);
      return null;
    } catch (e: any) {
      return e?.message || 'No connection';
    }
  }, [doLoadTravel, doLoadFeeds]);

  const signOut = React.useCallback(async (app: AppId) => {
    try { await client(app).auth.signOut(); } catch {}
    setEmail(e => ({ ...e, [app]: undefined }));
    AsyncStorage.removeItem(CACHE[app]).catch(() => {});
    if (app === 'travel') setTravel({ loading: false }); else setFeeds({ loading: false });
  }, []);

  const value: Accounts = { email, ready, signIn, signOut, travel, feeds, loadTravel: doLoadTravel, loadFeeds: doLoadFeeds, refreshAllFeeds, feedSel, moveFeed, pageFeed, setFeedStatus, selectFeed, openFeed, playing, closeFeed, freshVideo };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
