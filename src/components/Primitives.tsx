import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { C, T, family } from '../theme';

/**
 * Text with the HUD defaults. Bright colours only: dim colours vanish on the glasses.
 * `mono` sets IBM Plex Mono (labels, times, numbers); otherwise Barlow in the
 * weight asked for.
 */
export function HText({ style, children, numberOfLines, mono }: { style?: TextStyle | TextStyle[] | any; children: React.ReactNode; numberOfLines?: number; mono?: boolean }) {
  const flat = (StyleSheet.flatten([styles.text, style]) ?? {}) as TextStyle;
  const { fontWeight, ...rest } = flat;
  return <Text numberOfLines={numberOfLines} style={[rest, family(fontWeight, mono)]}>{children}</Text>;
}

/**
 * A section of the HUD. No box: a rule across the top in the section's
 * colour carries the shape, so the street behind stays open.
 */
export function Panel({ color = C.rule, style, children }: { color?: string; style?: ViewStyle | ViewStyle[]; children: React.ReactNode }) {
  return <View style={[styles.panel, { borderTopColor: color }, style as any]}>{children}</View>;
}

/** Small upper-case mono label above a section. */
export function Label({ children, color = C.muted, style }: { children: React.ReactNode; color?: string; style?: TextStyle }) {
  return <HText mono style={[styles.label, { color }, style as any]}>{typeof children === 'string' ? children.toUpperCase() : children}</HText>;
}

/** Spoken-command hint line, always the accent colour so it reads as "you can say this". */
export function SayHint({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  return <HText style={[styles.hint, style as any]}>{children}</HText>;
}

export function Divider() { return <View style={styles.divider} />; }

/** Mockup-only marker for parts the real app cannot draw this way. */
export function DifferentTag({ text, style }: { text: string; style?: ViewStyle }) {
  return (
    <View style={[styles.tag, style as any]}>
      <HText mono style={styles.tagText}>REAL APP: {text}</HText>
    </View>
  );
}

const styles = StyleSheet.create({
  text: { color: C.text, fontSize: T.body },
  panel: { borderTopWidth: 2, backgroundColor: 'transparent', paddingTop: 18 },
  label: { fontSize: T.tiny, fontWeight: '500', letterSpacing: 2 },
  hint: { color: C.accent, fontSize: T.small, fontWeight: '500' },
  divider: { height: 1.5, backgroundColor: C.line, marginVertical: 14 },
  tag: { position: 'absolute', backgroundColor: C.alert, paddingHorizontal: 10, paddingVertical: 4 },
  tagText: { color: '#000', fontSize: 15, fontWeight: '600', letterSpacing: 1 },
});
