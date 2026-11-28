import React, { useEffect, useState } from 'react';
import { Pressable, View, useWindowDimensions, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useKeepAwake } from 'expo-keep-awake';
import * as ScreenOrientation from 'expo-screen-orientation';
import { SCREENS } from './src/screens';
import { C, SCREEN } from './src/theme';
import { HText } from './src/components/Primitives';
import { LiveProvider } from './src/live/LiveData';
import { VoiceProvider } from './src/voice/Voice';
import { SettingsProvider } from './src/settings/Settings';
import { VoiceBar } from './src/components/Widgets';

/**
 * Yo Banana. The whole app is one 1920x1080 HUD canvas, scaled to fit the
 * phone. With the glasses plugged in, iOS mirrors the phone screen, so this
 * canvas is exactly what you see through the lenses.
 *
 * Say "Yo Banana, <command>" to switch screens (see src/voice/commands.ts).
 * Tap anywhere for the next screen, long-press to go back to Home.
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
  const goTo = React.useCallback((id: string) => {
    const i = SCREENS.findIndex(s => s.id === id);
    if (i >= 0) setIndex(i);
  }, []);

  return (
    <SettingsProvider>
    <LiveProvider>
    <VoiceProvider onAction={a => a.screen && goTo(a.screen)}>
    <Pressable
      style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}
      onPress={() => setIndex(i => (i + 1) % SCREENS.length)}
      onLongPress={() => setIndex(0)}
    >
      <StatusBar hidden style="light" />
      <View style={{ width: SCREEN.w, height: SCREEN.h, transform: [{ scale }] }}>
        {screen.render()}
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 40, left: 0, right: screen.panel ? 620 : 0, alignItems: 'center' }}>
          <VoiceBar />
        </View>
        {showLabel && (
          <View style={{ position: 'absolute', top: 120, left: 0, right: 0, alignItems: 'center' }}>
            <HText style={{ color: C.cyan, fontSize: 20 }}>
              {screen.title}
            </HText>
          </View>
        )}
      </View>
    </Pressable>
    </VoiceProvider>
    </LiveProvider>
    </SettingsProvider>
  );
}
