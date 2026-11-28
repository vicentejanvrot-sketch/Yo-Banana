import React, { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import { SCREENS } from './src/screens';
import { C, SCREEN } from './src/theme';
import { HText } from './src/components/Primitives';
import { LiveProvider } from './src/live/LiveData';

/**
 * Yo Banana. The whole app is one 1920x1080 HUD canvas, scaled to fit the
 * phone. With the glasses plugged in, iOS mirrors the phone screen, so this
 * canvas is exactly what you see through the lenses.
 *
 * Demo mode (for now): tap anywhere for the next screen, long-press to go
 * back to Home. Voice commands replace this later.
 */
export default function App() {
  useKeepAwake();
  useEffect(() => {
    if (Platform.OS !== 'web') ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
  }, []);

  const { width, height } = useWindowDimensions();
  const scale = Math.min(width / SCREEN.w, height / SCREEN.h);
  const [index, setIndex] = useState(0);
  const [showLabel, setShowLabel] = useState(true);

  useEffect(() => {
    setShowLabel(true);
    const t = setTimeout(() => setShowLabel(false), 2500);
    return () => clearTimeout(t);
  }, [index]);

  const screen = SCREENS[index];

  return (
    <LiveProvider>
    <Pressable
      style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}
      onPress={() => setIndex(i => (i + 1) % SCREENS.length)}
      onLongPress={() => setIndex(0)}
    >
      <StatusBar hidden style="light" />
      <View style={{ width: SCREEN.w, height: SCREEN.h, transform: [{ scale }] }}>
        {screen.render()}
        {showLabel && (
          <View style={{ position: 'absolute', top: 120, left: 0, right: 0, alignItems: 'center' }}>
            <HText style={{ color: C.cyan, fontSize: 20 }}>
              Demo {index + 1}/{SCREENS.length} · {screen.title} · tap for next
            </HText>
          </View>
        )}
      </View>
    </Pressable>
    </LiveProvider>
  );
}
