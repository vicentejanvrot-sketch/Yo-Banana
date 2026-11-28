/**
 * Turns what you said into an action. Pure functions, no React, so they are
 * easy to test.
 */

export type Action = { screen?: string; doing: string; setWake?: string };

/** Ways the speech engine tends to hear "Yo Banana". */
const YO_BANANA = /\b(?:yo|you|yeah|yow|joe|hey|oh)[\s,.-]*bananas?\b/gi;

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Builds the pattern for a wake phrase, allowing commas or dashes between its words. */
export function wakePattern(phrase: string): RegExp {
  const words = phrase.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || words.join(' ') === 'yo banana') return YO_BANANA;
  // Plain character classes (no lookbehind or \\p{...}) so it runs on every JS engine.
  return new RegExp('(?:^|[^a-z0-9\\u00C0-\\u024F])' + words.map(escape).join('[\\s,.-]*') + '(?![a-z0-9\\u00C0-\\u024F])', 'gi');
}

/**
 * Finds the last wake phrase in a transcript.
 * Returns where it ends (so the command after it can be read), or -1.
 */
export function findWake(text: string, phrase = 'Yo Banana'): number {
  let end = -1;
  for (const m of text.matchAll(wakePattern(phrase))) end = (m.index ?? 0) + m[0].length;
  return end;
}

const SET_WAKE = /\b(?:change|set|make)\s+(?:my\s+|the\s+)?wake\s*(?:up\s*)?(?:word|phrase|sentence|name)\s+(?:to|into|as)\s+(.+)$/i;
const RESET_WAKE = /\breset\s+(?:my\s+|the\s+)?wake\s*(?:up\s*)?(?:word|phrase|sentence|name)\b/i;

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

type Rule = { test: RegExp; screen: string; doing: (said: string) => string };

// Order matters: the first rule that matches wins.
const RULES: Rule[] = [
  { test: /\b(hide|close|clear|home|go back|cancel|never ?mind)\b/, screen: '01-home', doing: () => 'Clearing your view' },
  { test: /\brefresh (all )?(my )?feeds?\b/, screen: '07-my-feeds', doing: () => 'Refreshing all feeds…' },
  { test: /\b(my feeds?|feeds?|news)\b/, screen: '07-my-feeds', doing: () => 'Opening My Feeds' },
  { test: /\b(travel ?one|trip|trips|itinerary|flight|hotel)\b/, screen: '06-travel-one', doing: () => 'Opening Travel One' },
  { test: /\b(instagram|facebook|tik ?tok|linkedin|twitter|threads)\b/, screen: '10-social-warning', doing: () => 'Checking it’s safe first' },
  { test: /\b(youtube|video|videos|watch)\b/, screen: '05-youtube-corner', doing: () => 'Playing in the corner' },
  { test: /\b(music|spotify|playlist|song|songs|play|pause|skip|next song)\b/, screen: '04-music', doing: () => 'Playing in the background' },
  { test: /\b(mail|email|e mail|gmail|inbox|browser|web|website|google|search)\b/, screen: '08-mail-browser', doing: () => 'Opening Mail and Browser' },
  { test: /\b(message|messages|whatsapp|text|texts|call|calls|notifications?)\b/, screen: '03-notifications', doing: () => 'Showing messages' },
  { test: /\b(ask|question|what|who|why|how|when|where|tell me)\b/, screen: '09-ask-ai', doing: () => 'Asking AI…' },
  { test: /\b(apps|app|menu|open)\b/, screen: '02-yo-banana-apps', doing: () => 'Say an app name' },
];

/** Maps a command (the words after "Yo Banana") to an action, or null if not understood. */
export function parseCommand(raw: string): Action | null {
  const set = raw.match(SET_WAKE);
  if (set) {
    const phrase = set[1].replace(/[^a-zA-Z0-9\u00C0-\u024F' ]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (phrase.split(/\s+/).length >= 2) return { setWake: phrase, doing: `Wake phrase is now “${phrase}”` };
    return { doing: 'Pick a phrase of two or three words' };
  }
  if (RESET_WAKE.test(raw)) return { setWake: 'Yo Banana', doing: 'Wake phrase is back to “Yo Banana”' };
  const said = clean(raw);
  if (!said) return null;
  for (const r of RULES) if (r.test.test(said)) return { screen: r.screen, doing: r.doing(said) };
  return null;
}

/** Words that help the speech engine hear our app names correctly. */
export const CONTEXT_WORDS = [
  'Yo Banana', 'Travel One', 'My Feeds', 'refresh all feeds', 'YouTube', 'Spotify',
  'Instagram', 'TikTok', 'LinkedIn', 'WhatsApp', 'Gmail', 'hide apps', 'show apps',
];
