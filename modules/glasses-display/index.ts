import React from 'react';
import { Platform, View, type ViewProps } from 'react-native';
import { requireOptionalNativeModule, requireNativeView } from 'expo';

/**
 * Glasses plugged into the iPhone appear as a second screen. When they do,
 * <GlassesHost active> moves the HUD onto them (landscape, full size) and the
 * phone can show something else. Needs the native build; elsewhere it's a plain View.
 */
export type GlassesState = { connected: boolean; width: number; height: number };

const Native: any = Platform.OS === 'ios' ? requireOptionalNativeModule('GlassesDisplay') : null;

let NativeHost: any = null;
if (Native) {
  try { NativeHost = requireNativeView('GlassesDisplay'); } catch { NativeHost = null; }
}

const OFF: GlassesState = { connected: false, width: 0, height: 0 };

export function getGlassesState(): GlassesState {
  try { return Native ? { ...OFF, ...Native.getState() } : OFF; } catch { return OFF; }
}

/** Whether glasses are plugged in as a separate screen right now. */
export function useGlasses(): GlassesState {
  const [state, setState] = React.useState<GlassesState>(getGlassesState);
  React.useEffect(() => {
    if (!Native?.addListener) return;
    const sub = Native.addListener('onChange', (s: GlassesState) => setState({ ...OFF, ...s }));
    setState(getGlassesState());
    return () => sub?.remove?.();
  }, []);
  return state;
}

export const glassesSupported = !!NativeHost;

export function GlassesHost({ active, canvasWidth, canvasHeight, ...rest }: ViewProps & { active: boolean; canvasWidth: number; canvasHeight: number }) {
  if (!NativeHost) return React.createElement(View, rest);
  return React.createElement(NativeHost, { ...rest, active, canvasWidth, canvasHeight });
}

// A live copy of the glasses' screen for the phone (added after build 13; older builds don't have it).
let NativeMirror: any = null;
if (Platform.OS === 'ios' && requireOptionalNativeModule('GlassesMirror')) {
  try { NativeMirror = requireNativeView('GlassesMirror'); } catch { NativeMirror = null; }
}
export const mirrorSupported = !!NativeMirror;

export function GlassesMirror(props: ViewProps) {
  if (!NativeMirror) return null;
  return React.createElement(NativeMirror, props);
}
