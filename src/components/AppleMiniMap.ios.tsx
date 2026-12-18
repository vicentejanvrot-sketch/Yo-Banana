import React from 'react';
import { View, TurboModuleRegistry } from 'react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';
import { C, family } from '../theme';
import { useLive } from '../live/LiveData';
import { useSettings } from '../settings/Settings';
import { useMapView } from './mapView';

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

export function AppleMiniMap({ size = 280, width, height, altitude = 700 }: { size?: number; width?: number; height?: number; altitude?: number }) {
  const live = useLive();
  const { t } = useSettings();
  const w = width ?? size, h = height ?? size;
  const round = width === undefined;
  const cx = w / 2, cy = h / 2;
  const heading = live.heading ?? 0;
  const view = useMapView();
  if (!Maps) return null;
  // Dragged away from you on the phone: the centre moves, you stay where you are.
  const lat = live.coords ? live.coords.lat + view.panN / 111320 : 0;
  const lon = live.coords ? live.coords.lon + view.panE / (111320 * Math.max(0.1, Math.cos((live.coords.lat * Math.PI) / 180))) : 0;
  const panned = Math.hypot(view.panE, view.panN) > 1;
  const MapView = Maps.default;
  // North marker on the edge, moving as you turn.
  const nA = (-heading * Math.PI) / 180;
  const dx = Math.sin(nA), dy = -Math.cos(nA);
  const reach = round ? cx - 22 : Math.min((cx - 22) / Math.max(Math.abs(dx), 1e-3), (cy - 22) / Math.max(Math.abs(dy), 1e-3));
  const nx = cx + dx * reach, ny = cy + dy * reach;
  return (
    <View style={{ width: w, height: h }}>
      <View style={{ position: 'absolute', left: 6, top: 6, width: w - 12, height: h - 12, borderRadius: round ? (w - 12) / 2 : 0, overflow: 'hidden', backgroundColor: C.bg }}>
        {live.coords ? (
          <MapView
            style={{ flex: 1, opacity: view.satellite ? 0.85 : 0.75 }}
            pointerEvents="none"
            mapType={view.satellite ? 'hybrid' : view.traffic ? 'standard' : 'mutedStandard'}
            userInterfaceStyle="dark"
            showsPointsOfInterests={false}
            showsBuildings={false}
            showsTraffic={view.traffic}
            showsUserLocation={panned}
            showsCompass={false}
            showsScale={false}
            toolbarEnabled={false}
            scrollEnabled={false}
            zoomEnabled={false}
            rotateEnabled={false}
            pitchEnabled={false}
            camera={{ center: { latitude: lat, longitude: lon }, heading, pitch: 0, altitude, zoom: 16 }}
          />
        ) : null}
      </View>
      <Svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
        {!live.coords && (
          <SvgText x={cx} y={cy + 60} fill={C.muted} fontSize={18} fontFamily={family('500', true).fontFamily} textAnchor="middle">
            {live.status === 'denied' ? t.locationOff : t.mapLoading}
          </SvgText>
        )}
        {panned ? null : <Path d={`M${cx} ${cy - 18} l-15 30 15-8 15 8z`} fill={C.accent} />}
        {round
          ? <Circle cx={cx} cy={cy} r={cx - 4} stroke={C.rule} strokeWidth={1.5} fill="none" />
          : <Rect x={4} y={4} width={w - 8} height={h - 8} stroke={C.rule} strokeWidth={1.5} fill="none" />}
        <Circle cx={nx} cy={ny} r={15} fill={C.bg} />
        <SvgText x={nx} y={ny + 7} fill={C.accent} fontSize={20} fontFamily={family('600', true).fontFamily} fontWeight="600" textAnchor="middle">N</SvgText>
      </Svg>
    </View>
  );
}
