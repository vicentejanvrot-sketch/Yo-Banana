import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { C } from '../theme';
import { HText } from './Primitives';
import { VoiceBar } from './Widgets';
import { useSettings } from '../settings/Settings';
import { useCamera } from '../camera/Camera';
import { GlassesMirror, mirrorSupported } from '../../modules/glasses-display';

/**
 * What the phone shows while the glasses have their own screen: the phone
 * stays upright and works as a remote. The HUD itself is on the glasses.
 */
export type RemoteKey = 'photo' | 'video' | 'stop' | 'camera' | 'next' | 'home' | 'side' | 'full' | 'settings';

function Key({ label, onPress, primary, alert }: { label: string; onPress: () => void; primary?: boolean; alert?: boolean }) {
  const color = alert ? C.alert : primary ? C.accent : C.rule;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({
      flexBasis: '47%', flexGrow: 1, margin: 6, paddingVertical: 22, alignItems: 'center',
      borderWidth: 1.5, borderColor: color, backgroundColor: pressed ? 'rgba(242,238,227,0.12)' : 'transparent',
    })}>
      <HText style={{ fontSize: 19, fontWeight: '600', color: alert ? C.alert : primary ? C.accent : C.text }}>{label}</HText>
    </Pressable>
  );
}

export function PhoneRemote({ screenTitle, side, onKey }: { screenTitle: string; side: boolean; onKey: (k: RemoteKey) => void }) {
  const { t } = useSettings();
  const cam = useCamera();
  const rec = !!cam?.state.recording;
  // A live copy of the glasses on the phone; the buttons stay a tap away.
  const [keys, setKeys] = React.useState(!mirrorSupported);
  const buttons = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
      <Key label={t.remotePhoto} primary onPress={() => onKey('photo')} />
      {rec
        ? <Key label={t.remoteStop} alert onPress={() => onKey('stop')} />
        : <Key label={t.remoteVideo} primary onPress={() => onKey('video')} />}
      <Key label={t.remoteCamera} onPress={() => onKey('camera')} />
      <Key label={t.remoteNext} onPress={() => onKey('next')} />
      <Key label={t.remoteHome} onPress={() => onKey('home')} />
      <Key label={side ? t.remoteFull : t.remoteSide} onPress={() => onKey(side ? 'full' : 'side')} />
      <Key label={t.remoteSettings} onPress={() => onKey('settings')} />
    </View>
  );
  if (mirrorSupported) {
    return (
      <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: C.bg }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: keys ? 'flex-start' : 'center', paddingTop: keys ? 60 : 0, paddingBottom: 40 }}>
          <View style={{ width: '100%', aspectRatio: 16 / 9, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.rule }}>
            <GlassesMirror style={{ flex: 1 }} />
          </View>
          <View style={{ minHeight: 60, justifyContent: 'center', marginHorizontal: 24, marginTop: 10 }}>
            <VoiceBar />
          </View>
          <Pressable onPress={() => setKeys(k => !k)} style={{ alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 20 }}>
            <HText mono style={{ color: C.muted, fontSize: 14, letterSpacing: 2 }}>{(keys ? t.remoteHideKeys : t.remoteShowKeys).toUpperCase()}</HText>
          </Pressable>
          {keys ? <View style={{ paddingHorizontal: 18 }}>{buttons}</View> : null}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 70, paddingBottom: 40 }}>
        <View style={{ borderTopWidth: 2, borderTopColor: C.accent, paddingTop: 14, marginHorizontal: 6 }}>
          <HText mono style={{ color: C.accent, fontSize: 13, letterSpacing: 2 }}>{t.remoteTitle.toUpperCase()}</HText>
          <HText style={{ fontSize: 30, fontWeight: '600', marginTop: 6 }}>{screenTitle}</HText>
          <HText style={{ color: C.muted, fontSize: 16, marginTop: 6 }}>{t.remoteHint}</HText>
        </View>
        <View style={{ minHeight: 70, justifyContent: 'center', marginHorizontal: 6, marginVertical: 14 }}>
          <VoiceBar />
        </View>
        {buttons}
      </ScrollView>
    </View>
  );
}
