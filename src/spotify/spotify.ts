import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Spotify in a window: shows what's playing on your Spotify (on any device) and
 * controls it, through Spotify's Web API. Spotify itself keeps playing the music;
 * Yo Banana never opens the Spotify app. Signing in needs the browser sign-in tools
 * that came with the app build after 0.5.0 (build 15+); older builds say so.
 * Controls (play, pause, next) need Spotify Premium, as Spotify only allows those for Premium.
 */

/** From Vicente's app at developer.spotify.com (a public id, not a secret). */
export const SPOTIFY_CLIENT_ID = 'a07690771e894c24af6e2c4cc06a4d48';
const REDIRECT = 'yobanana://spotify-login';
const SCOPES = ['user-read-playback-state', 'user-modify-playback-state', 'user-read-currently-playing'];
const DISCOVERY = { authorizationEndpoint: 'https://accounts.spotify.com/authorize', tokenEndpoint: 'https://accounts.spotify.com/api/token' };
const KEY = 'yb.spotify.v1';
const API = 'https://api.spotify.com/v1';

type Tokens = { access: string; refresh?: string; exp: number };
export type Track = { title: string; artist: string; album: string; art?: string; duration: number };
export type SpotifyState = {
  status: 'setup' | 'needsBuild' | 'signedOut' | 'connecting' | 'ready' | 'error';
  playing: boolean;
  track?: Track;
  progress: number; // ms
  at: number; // when progress was read
  device?: string;
  note?: 'noDevice' | 'premium' | 'failed';
};

let tokens: Tokens | null = null;
let state: SpotifyState = { status: SPOTIFY_CLIENT_ID ? 'signedOut' : 'setup', playing: false, progress: 0, at: 0 };
const listeners = new Set<() => void>();
const set = (p: Partial<SpotifyState>) => { state = { ...state, ...p }; listeners.forEach(l => l()); };
export const getSpotify = () => state;
export function useSpotify() {
  return React.useSyncExternalStore(l => { listeners.add(l); return () => { listeners.delete(l); }; }, () => state, () => state);
}

const loaded = AsyncStorage.getItem(KEY).then(v => {
  if (!v) return;
  try { tokens = JSON.parse(v); if (tokens && SPOTIFY_CLIENT_ID) set({ status: 'ready' }); } catch {}
}).catch(() => {});
const saveTokens = (t: Tokens | null) => { tokens = t; (t ? AsyncStorage.setItem(KEY, JSON.stringify(t)) : AsyncStorage.removeItem(KEY)).catch(() => {}); };

function authModules(): { AS: any; WB: any } | null {
  try {
    const AS = require('expo-auth-session');
    const WB = require('expo-web-browser');
    // Builds without the native parts throw here or have no browser module.
    if (!WB?.openAuthSessionAsync) return null;
    return { AS, WB };
  } catch { return null; }
}

/** Opens Spotify's sign-in page; you come back to Yo Banana signed in. */
export async function connectSpotify() {
  if (!SPOTIFY_CLIENT_ID) { set({ status: 'setup' }); return; }
  const m = authModules();
  if (!m) { set({ status: 'needsBuild' }); return; }
  set({ status: 'connecting', note: undefined });
  try {
    const req = new m.AS.AuthRequest({ clientId: SPOTIFY_CLIENT_ID, scopes: SCOPES, redirectUri: REDIRECT, usePKCE: true, responseType: m.AS.ResponseType.Code });
    await req.makeAuthUrlAsync(DISCOVERY);
    const res = await req.promptAsync(DISCOVERY);
    if (res.type !== 'success' || !res.params?.code) { set({ status: tokens ? 'ready' : 'signedOut' }); return; }
    const body = new URLSearchParams({ grant_type: 'authorization_code', code: res.params.code, redirect_uri: REDIRECT, client_id: SPOTIFY_CLIENT_ID, code_verifier: req.codeVerifier ?? '' });
    const r = await fetch(DISCOVERY.tokenEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
    const j = await r.json();
    if (!r.ok || !j.access_token) throw new Error(j.error_description || 'token');
    saveTokens({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 });
    set({ status: 'ready' });
    refreshPlayer();
  } catch {
    set({ status: tokens ? 'ready' : 'signedOut', note: 'failed' });
  }
}

export function disconnectSpotify() { saveTokens(null); set({ status: SPOTIFY_CLIENT_ID ? 'signedOut' : 'setup', track: undefined, playing: false }); }

async function accessToken(): Promise<string | null> {
  await loaded;
  if (!tokens) return null;
  if (Date.now() < tokens.exp - 60_000) return tokens.access;
  if (!tokens.refresh) return null;
  try {
    const body = new URLSearchParams({ grant_type: 'refresh_token', refresh_token: tokens.refresh, client_id: SPOTIFY_CLIENT_ID });
    const r = await fetch(DISCOVERY.tokenEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
    const j = await r.json();
    if (!r.ok || !j.access_token) { if (r.status === 400) disconnectSpotify(); return null; }
    saveTokens({ access: j.access_token, refresh: j.refresh_token ?? tokens.refresh, exp: Date.now() + (j.expires_in ?? 3600) * 1000 });
    return tokens!.access;
  } catch { return null; }
}

async function call(method: string, path: string): Promise<Response | null> {
  const tok = await accessToken();
  if (!tok) return null;
  try { return await fetch(API + path, { method, headers: { Authorization: `Bearer ${tok}` } }); } catch { return null; }
}

/** Reads what's playing now. */
export async function refreshPlayer() {
  if (state.status !== 'ready') return;
  const r = await call('GET', '/me/player?additional_types=episode');
  if (!r) return;
  if (r.status === 204) { set({ playing: false, track: undefined, device: undefined }); return; }
  if (r.status === 401) { disconnectSpotify(); return; }
  if (!r.ok) return;
  try {
    const j = await r.json();
    const it = j.item;
    const track: Track | undefined = it ? {
      title: it.name ?? '',
      artist: (it.artists ?? []).map((a: any) => a.name).join(', ') || it.show?.name || '',
      album: it.album?.name ?? it.show?.name ?? '',
      art: (it.album?.images ?? it.images ?? [])[0]?.url,
      duration: it.duration_ms ?? 0,
    } : undefined;
    set({ playing: !!j.is_playing, track, progress: j.progress_ms ?? 0, at: Date.now(), device: j.device?.name });
  } catch {}
}

async function control(method: string, path: string, after?: Partial<SpotifyState>) {
  if (state.status !== 'ready') { connectSpotify(); return; }
  const r = await call(method, path);
  if (!r) return;
  if (r.status === 404) { set({ note: 'noDevice' }); return; }
  if (r.status === 403) { set({ note: 'premium' }); return; }
  set({ note: undefined, ...(after ?? {}) });
  setTimeout(refreshPlayer, 600);
}
export const spotifyPlay = () => control('PUT', '/me/player/play', { playing: true });
export const spotifyPause = () => control('PUT', '/me/player/pause', { playing: false });
export const spotifyNext = () => control('POST', '/me/player/next');
export const spotifyPrevious = () => control('POST', '/me/player/previous');
export const spotifyToggle = () => (state.playing ? spotifyPause() : spotifyPlay());
