import React from 'react';
import { View } from 'react-native';
import { C, SCREEN } from '../theme';

type Slots = Partial<Record<'topLeft' | 'topCenter' | 'topRight' | 'bottomLeft' | 'bottomRight' | 'bottomCenter' | 'right' | 'overlay', React.ReactNode>>;

/**
 * The one screen the glasses show. Black everywhere (see-through), content in
 * fixed slots around the edges so the middle of your view stays clear.
 */
export function HudFrame(s: Slots) {
  const e = SCREEN.edge;
  return (
    <View style={{ width: SCREEN.w, height: SCREEN.h, backgroundColor: C.bg, overflow: 'hidden' }}>
      {s.topLeft && <View style={{ position: 'absolute', left: e + 14, top: e }}>{s.topLeft}</View>}
      {s.topCenter && <View style={{ position: 'absolute', top: 30, left: 0, right: 0, alignItems: 'center' }}>{s.topCenter}</View>}
      {s.topRight && <View style={{ position: 'absolute', right: e + 4, top: e }}>{s.topRight}</View>}
      {s.bottomLeft && <View style={{ position: 'absolute', left: e, bottom: e }}>{s.bottomLeft}</View>}
      {s.bottomRight && <View style={{ position: 'absolute', right: e + 4, bottom: e + 10 }}>{s.bottomRight}</View>}
      {s.right && <View style={{ position: 'absolute', right: 50, top: 50 }}>{s.right}</View>}
      {s.bottomCenter && <View style={{ position: 'absolute', bottom: 40, left: 0, right: 0, alignItems: 'center' }}>{s.bottomCenter}</View>}
      {s.overlay}
    </View>
  );
}
