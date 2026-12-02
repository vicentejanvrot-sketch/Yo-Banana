import { Platform } from 'react-native';
/**
 * Yo Banana HUD design tokens.
 *
 * The glasses show black as see-through, so every surface is black and only
 * lines and text carry colour. The look is an instrument panel, not an app
 * store: warm off-white text, one accent (banana yellow) for "this is the
 * thing to look at", and a signal red that only ever means "something's wrong".
 * Hierarchy comes from size, weight and the mono labels, not from colour.
 */
export const C = {
  bg: '#000000',
  /** Main text. Warm off-white: pure white glares on birdbath optics. */
  text: '#F2EEE3',
  /** Secondary text and quiet lines. Still bright enough to survive the lenses. */
  muted: '#B4AE9F',
  /** The one accent: selection, the thing that matters right now, things you can say. */
  accent: '#FFD23F',
  /** Errors and warnings only. */
  alert: '#FF6A4D',
  /** Hairlines between rows. */
  line: 'rgba(242,238,227,0.22)',
  /** Stronger rule, e.g. the top edge of a panel. */
  rule: 'rgba(242,238,227,0.55)',
};
// The external display is 1920x1080 points at scale 1, so these are real sizes.
export const SCREEN = { w: 1920, h: 1080, edge: 56 };
export const T = {
  // Minimum 18pt on the glasses: anything smaller blurs on birdbath optics.
  hero: 96, h1: 34, h2: 28, body: 24, small: 20, tiny: 18,
};

/**
 * Typefaces. Barlow is a road-sign style grotesque (made for reading at a
 * glance, which is what a HUD is); IBM Plex Mono sets labels, times and
 * numbers so columns line up like an instrument readout.
 * Custom fonts need one family name per weight, so HText picks the family
 * from fontWeight (see Primitives.tsx).
 */
export const FONTS = {
  Barlow_300Light: require('@expo-google-fonts/barlow/300Light/Barlow_300Light.ttf'),
  Barlow_400Regular: require('@expo-google-fonts/barlow/400Regular/Barlow_400Regular.ttf'),
  Barlow_500Medium: require('@expo-google-fonts/barlow/500Medium/Barlow_500Medium.ttf'),
  Barlow_600SemiBold: require('@expo-google-fonts/barlow/600SemiBold/Barlow_600SemiBold.ttf'),
  Barlow_700Bold: require('@expo-google-fonts/barlow/700Bold/Barlow_700Bold.ttf'),
  IBMPlexMono_500Medium: require('@expo-google-fonts/ibm-plex-mono/500Medium/IBMPlexMono_500Medium.ttf'),
  IBMPlexMono_600SemiBold: require('@expo-google-fonts/ibm-plex-mono/600SemiBold/IBMPlexMono_600SemiBold.ttf'),
};

/** Set once the fonts have loaded; until then (or if they fail) the system font is used. */
export const fontState = { ready: false };

const SANS: Record<string, string> = {
  '100': 'Barlow_300Light', '200': 'Barlow_300Light', '300': 'Barlow_300Light',
  '400': 'Barlow_400Regular', normal: 'Barlow_400Regular',
  '500': 'Barlow_500Medium', '600': 'Barlow_600SemiBold',
  '700': 'Barlow_700Bold', bold: 'Barlow_700Bold', '800': 'Barlow_700Bold', '900': 'Barlow_700Bold',
};

/** Font family for a weight. mono = IBM Plex Mono (labels, times, numbers). */
export function family(weight?: string | number, mono = false): { fontFamily?: string } {
  if (!fontState.ready) return Platform.OS === 'web' ? { fontFamily: mono ? 'ui-monospace, Menlo, monospace' : 'system-ui, sans-serif' } : {};
  if (mono) return { fontFamily: Number(weight) >= 600 || weight === 'bold' ? 'IBMPlexMono_600SemiBold' : 'IBMPlexMono_500Medium' };
  return { fontFamily: SANS[String(weight ?? '400')] ?? 'Barlow_400Regular' };
}

/** For TextInput and other plain styles. */
export const font = { get fontFamily() { return family('400').fontFamily; } } as { fontFamily?: string };
