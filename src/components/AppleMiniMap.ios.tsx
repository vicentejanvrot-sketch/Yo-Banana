import React from 'react';
import { View, TurboModuleRegistry } from 'react-native';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';
import { C, family } from '../theme';
import { useLive } from '../live/LiveData';
import { useSettings } from '../settings/Settings';

/**
 * On iPhone the map box shows Apple Maps (fast, free, stored on the phone),
 * dark and dimmed so it doesn't cover the view through the glasses, turned
 * so the way you face is up. Builds made before Apple Maps was added don't
 * have it, and keep the OpenStreetMap street lines.
 */
let Maps: typeof import('react-native-maps') | null = null;
try {
  if (TurboModuleRegistry.get('RNMapsAirModule')) Maps = require('react-native-maps');
} catch { Maps = null; }

export const appleMapsAvailable = !!Maps;

export function AppleMiniMap({ size = 280 }: { size?: number }) {
  const live = useLive();
  const { t } = useSettings();
  const c = size / 2;
  const heading = live.heading ?? 0;
  if (!Maps) return null;
  const MapView = Maps.default;
  const nA = (-heading * Math.PI) / 180;
  const nx = c + Math.sin(nA) * (c - 22), ny = c - Math.cos(nA) * (c - 22);
  return (
    <View style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: 6, top: 6, width: size - 12, height: size - 12, borderRadius: (size - 12) / 2, overflow: 'hidden', backgroundColor: C.bg }}>
        {live.coords ? (
          <MapView
            style={{ flex: 1, opacity: 0.75 }}
            pointerEvents="none"
            mapType="mutedStandard"
            userInterfaceStyle="dark"
            showsPointsOfInterests={false}
            showsBuildings={false}
            showsTraffic={false}
            showsCompass={false}
            showsScale={false}
            toolbarEnabled={false}
            scrollEnabled={false}
            zoomEnabled={false}
            rotateEnabled={false}
            pitchEnabled={false}
            camera={{ center: { latitude: live.coords.lat, longitude: live.coords.lon }, heading, pitch: 0, altitude: 700, zoom: 16 }}
          />
        ) : null}
      </View>
      <Svg width={size} height={size} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
        {!live.coords && (
          <SvgText x={c} y={c + 60} fill={C.muted} fontSize={18} fontFamily={family('500', true).fontFamily} textAnchor="middle">
            {live.status === 'denied' ? t.locationOff : t.mapLoading}
          </SvgText>
        )}
        <Path d={`M${c} ${c - 18} l-15 30 15-8 15 8z`} fill={C.accent} />
        <Circle cx={c} cy={c} r={c - 4} stroke={C.rule} strokeWidth={1.5} fill="none" />
        <Circle cx={nx} cy={ny} r={15} fill={C.bg} />
        <SvgText x={nx} y={ny + 7} fill={C.accent} fontSize={20} fontFamily={family('600', true).fontFamily} fontWeight="600" textAnchor="middle">N</SvgText>
      </Svg>
    </View>
  );
}
