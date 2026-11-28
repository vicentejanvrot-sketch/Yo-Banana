import { Platform } from 'react-native';
// Yo Banana HUD design tokens. The glasses show black as see-through,
// so every surface is black and only lines and text carry colour.
export const C = {
  bg: '#000000',
  cyan: '#5CE1FF',
  yellow: '#FFD23F',
  green: '#7CFF9B',
  white: '#F2F6FF',
  whatsapp: '#3DF58A',
  red: '#FF6B6B',
  purple: '#C59BFF',
  dimLine: 'rgba(92,225,255,0.35)',
};
// The external display is 1920x1080 points at scale 1, so these are real sizes.
export const SCREEN = { w: 1920, h: 1080, edge: 56 };
export const T = {
  // Minimum 18pt on the glasses: anything smaller blurs on birdbath optics.
  hero: 88, h1: 34, h2: 28, body: 24, small: 20, tiny: 18,
};
// Native uses the system font (SF Pro on iPhone, Roboto on Android).
export const font = Platform.OS === 'web' ? { fontFamily: 'Inter, -apple-system, system-ui, sans-serif' } : {};
