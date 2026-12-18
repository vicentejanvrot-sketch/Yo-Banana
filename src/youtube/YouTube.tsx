import React from 'react';
import { Platform } from 'react-native';
import { parseResults, YtResult } from './parse';
export type { YtResult } from './parse';

/**
 * YouTube inside Yo Banana: videos play in a box on the HUD instead of the
 * YouTube app, which would take over the whole glasses view.
 *
 * "play <something> on YouTube" looks the words up on YouTube's own search
 * page (from the phone, no key needed) and plays the first video. "next" and
 * "previous" move through the other results. If the search page can't be read,
 * YouTube's results open in the box and the first video is picked there.
 */

export type YtState = {
  /** What the box shows: nothing yet, YouTube's own pages, or one video. */
  mode: 'idle' | 'browse' | 'video';
  /** Page to load (browse mode), or the video's fallback page. */
  url?: string;
  query?: string;
  results: YtResult[];
  index: number;
  /** Big box in the middle (true) or small box in the corner (false). */
  big: boolean;
  /** Search results page loaded in the box: open its first video by itself. */
  pickFirst?: boolean;
  /** Changes on every new video or page, so the player reloads. */
  nonce: number;
  /** Title of what's playing, when known. */
  title?: string;
};

/** The box registers these so voice commands can reach the video inside it. */
type Player = { run: (js: string) => void };

type Ctx = {
  state: YtState;
  /** Returns the title of the video that starts, or undefined (results shown instead). */
  play: (query: string) => Promise<string | undefined>;
  openHome: () => void;
  move: (delta: number) => string | undefined;
  setBig: (big: boolean) => void;
  pause: () => void;
  resume: () => void;
  close: () => void;
  setTitle: (title?: string) => void;
  /** The embed player refused this video: show it on YouTube's mobile page instead. */
  embedFailed: () => void;
  register: (p: Player | null) => void;
  /** A tap on the phone's copy of the glasses, passed into the video box (0–1 across and down). */
  tap: (fx: number, fy: number) => void;
  /** Scrolls the page in the box, by a share of its height (positive = further down). */
  scroll: (fy: number) => void;
};

const IDLE: YtState = { mode: 'idle', results: [], index: 0, big: false, nonce: 0 };
const YtCtx = React.createContext<Ctx | null>(null);
export const useYouTube = () => React.useContext(YtCtx);

export const ytWatchUrl = (id: string) => `https://m.youtube.com/watch?v=${id}`;
export const ytSearchUrl = (q: string) => `https://m.youtube.com/results?search_query=${encodeURIComponent(q)}`;
export const YT_HOME = 'https://m.youtube.com/';

/** Looks the words up on YouTube's search page. Empty when it can't (offline, or the web version of the app). */
async function search(query: string): Promise<YtResult[]> {
  if (Platform.OS === 'web') return []; // browsers block reading another site's page
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en`, {
      signal: ctl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        'Accept-Language': 'en-US,en;q=0.9',
        Cookie: 'CONSENT=YES+1; SOCS=CAI',
      },
    });
    if (!res.ok) return [];
    return parseResults(await res.text());
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function YouTubeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<YtState>(IDLE);
  const stateRef = React.useRef(state);
  stateRef.current = state;
  const player = React.useRef<Player | null>(null);
  const searchId = React.useRef(0);

  const value = React.useMemo<Omit<Ctx, 'state'>>(() => {
    const show = (patch: Partial<YtState>) => setState(s => ({ ...s, ...patch, nonce: s.nonce + 1 }));
    return {
      async play(query) {
        const mine = ++searchId.current;
        const results = await search(query);
        if (mine !== searchId.current) return undefined; // a newer request came in meanwhile
        if (results.length) {
          show({ mode: 'video', query, results, index: 0, url: undefined, pickFirst: false, title: results[0].title });
          return results[0].title || query;
        }
        // Couldn't read the results: open them in the box and let the page pick the first video.
        show({ mode: 'browse', query, results: [], index: 0, url: ytSearchUrl(query), pickFirst: true, title: undefined });
        return undefined;
      },
      openHome() {
        const s = stateRef.current;
        if (s.mode !== 'idle') return; // already showing something: just bring it back
        show({ mode: 'browse', url: YT_HOME, pickFirst: false, big: true, title: undefined });
      },
      move(delta) {
        const s = stateRef.current;
        if (s.mode !== 'video' || !s.results.length) return undefined;
        const index = Math.max(0, Math.min(s.results.length - 1, s.index + delta));
        if (index === s.index) return s.results[index].title;
        show({ index, url: undefined, title: s.results[index].title });
        return s.results[index].title;
      },
      setBig(big) { setState(s => ({ ...s, big })); },
      pause() { player.current?.run(`document.querySelectorAll('video').forEach(function(v){v.pause()});true;`); },
      resume() { player.current?.run(`document.querySelectorAll('video').forEach(function(v){var p=v.play();if(p&&p.catch)p.catch(function(){})});true;`); },
      close() { searchId.current++; setState(s => ({ ...IDLE, big: false, nonce: s.nonce + 1 })); },
      setTitle(title) { if (title && title !== stateRef.current.title) setState(s => ({ ...s, title })); },
      embedFailed() {
        const s = stateRef.current;
        const r = s.results[s.index];
        if (s.mode === 'video' && r && !s.url) show({ url: ytWatchUrl(r.id) });
      },
      register(p) { player.current = p; },
      scroll(fy) {
        player.current?.run(`window.scrollBy(0, ${Math.round(fy * 1000) / 1000}*innerHeight);true;`);
      },
      tap(fx, fy) {
        const x = Math.max(0, Math.min(1, fx)), y = Math.max(0, Math.min(1, fy));
        player.current?.run(`(function(){var e=document.elementFromPoint(${x}*innerWidth,${y}*innerHeight);if(!e)return;var a=e.closest('a,button,[role=button]')||e;a.click();var v=document.querySelector('video');if(v&&e.closest('video,.html5-video-player,#player')){if(v.paused){var p=v.play();if(p&&p.catch)p.catch(function(){})}else v.pause();}})();true;`);
      },
    };
  }, []);

  return <YtCtx.Provider value={{ ...value, state }}>{children}</YtCtx.Provider>;
}
