import React from 'react';
import { View, Text, StyleSheet, ViewStyle, TextStyle } from 'react-native';
import { C, T, font } from '../theme';

/** Text with the HUD defaults. Bright colours only: dim colours vanish on the glasses. */
export function HText({ style, children, numberOfLines }: { style?: TextStyle | TextStyle[]; children: React.ReactNode; numberOfLines?: number }) {
  return <Text numberOfLines={numberOfLines} style={[styles.text, style as any]}>{children}</Text>;
}

/** Outlined card. Fill stays black (see-through); the outline carries the shape. */
export function Panel({ color = C.cyan, style, children }: { color?: string; style?: ViewStyle | ViewStyle[]; children: React.ReactNode }) {
  return <View style={[styles.panel, { borderColor: color }, style as any]}>{children}</View>;
}

/** Small upper-case label above a section. */
export function Label({ children, color = C.cyan, style }: { children: React.ReactNode; color?: string; style?: TextStyle }) {
  return <HText style={[styles.label, { color }, style as any]}>{children}</HText>;
}

/** Spoken-command hint line, always yellow so it reads as "you can say this". */
export function SayHint({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  return <HText style={[styles.hint, style as any]}>{children}</HText>;
}

export function Divider() { return <View style={styles.divider} />; }

/** Mockup-only marker for parts the real app cannot draw this way. */
export function DifferentTag({ text, style }: { text: string; style?: ViewStyle }) {
  return (
    <View style={[styles.tag, style as any]}>
      <HText style={styles.tagText}>REAL APP: {text}</HText>
    </View>
  );
}

const styles = StyleSheet.create({
  text: { ...font, color: C.white, fontSize: T.body },
  panel: { borderWidth: 2.5, borderRadius: 22, backgroundColor: 'transparent', padding: 24 },
  label: { fontSize: T.tiny, fontWeight: '700', letterSpacing: 1.2 },
  hint: { color: C.yellow, fontSize: T.small },
  divider: { height: 1.5, backgroundColor: C.dimLine, marginVertical: 12 },
  tag: { position: 'absolute', backgroundColor: '#FF3B6B', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8 },
  tagText: { color: '#fff', fontSize: 15, fontWeight: '800', letterSpacing: 0.5 },
});
