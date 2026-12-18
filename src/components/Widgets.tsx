import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Line, Path, Text as SvgText, Circle, G, ClipPath, Defs, Rect } from 'react-native-svg';
import { C, T, family, SCREEN } from '../theme';
import { HText, Panel, SayHint, Label } from './Primitives';
import { Icon } from './Icon';
import { useLive, toMetres } from '../live/LiveData';
import { useVoice } from '../voice/Voice';
import { useSettings } from '../settings/Settings';
import { useCompassShown } from './compassShown';
import { AppleMiniMap, appleMapsAvailable } from './AppleMiniMap';
import { useMapView } from './mapView';
import { Movable } from './Movable';

/** Compass point in the user's language (N, NE, … / N, NO, …). */
function usePoint() {
  const { t } = useSettings();
  return (deg: number) => t.points[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

/** Current time, refreshed every 10 seconds. */
export function useNow() {
  const [now, setNow] = React.useState(new Date());
  React.useEffect(() => { const t = setInterval(() => setNow(new Date()), 10000); return () => clearInterval(t); }, []);
  return now;
}

export function ClockWeather({ compact = false, fontSize }: { compact?: boolean; fontSize?: number }) {
  const now = useNow();
  const { weather, status } = useLive();
  const { t } = useSettings();
  const h = now.getHours(), m = now.getMinutes();
  const time = `${t.clock24 ? h : h % 12 || 12}:${String(m).padStart(2, '0')}`;
  const ampm = t.clock24 ? '' : h < 12 ? 'AM' : 'PM';
  const date = t.date(t.days[now.getDay()], t.months[now.getMonth()], now.getDate());
  // Time, date and weather all one size, so the corner reads as one quiet block.
  const size = fontSize ?? (compact ? 26 : 30);
  const gap = size < 20 ? 1 : 4;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
        <HText style={{ fontSize: size, fontWeight: '600', color: C.accent, fontVariant: ['tabular-nums'] }}>{time}</HText>
        {ampm ? <HText style={{ fontSize: size, fontWeight: '600', color: C.accent, marginLeft: 8 }}>{ampm}</HText> : null}
      </View>
      <HText style={{ fontSize: size, color: C.muted, marginTop: gap }}>{date}</HText>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: gap }}>
        <Icon name={weather?.icon ?? 'cloud'} color={C.text} size={size + 4} />
        <HText style={{ fontSize: size, fontWeight: '500', marginLeft: size < 20 ? 6 : 10 }}>
          {weather ? `${weather.temp}°C · ${t.weather[weather.label] ?? weather.label}` : status === 'denied' ? t.weatherNeedsLocation : t.weatherLoading}
        </HText>
      </View>
    </View>
  );
}

/** Heading ribbon across the top. Heading comes from the phone, not the head. */
export function CompassStrip({ width = 620 }: { width?: number }) {
  const shown = useCompassShown();
  const live = useLive();
  const known = live.heading !== undefined;
  const heading = live.heading ?? 0;
  const { t } = useSettings();
  const point = usePoint();
  const labels: Record<number, string> = Object.fromEntries(t.points.map((p, i) => [i * 45, p]));
  if (!shown) return null;
  const ticks = [];
  for (let d = Math.ceil((heading - 60) / 5) * 5; d <= heading + 60; d += 5) {
    const x = width / 2 + (d - heading) * (width / 120);
    const dd = ((d % 360) + 360) % 360;
    const big = dd % 45 === 0;
    if (Math.abs(d - heading) > 60) continue;
    // Fade the ends so the strip reads as a window onto a dial, not a ruler.
    const fade = 1 - Math.pow(Math.abs(d - heading) / 60, 2) * 0.75;
    ticks.push(<Line key={'t' + d} x1={x} y1={big ? 30 : dd % 15 === 0 ? 38 : 42} x2={x} y2={48} stroke={C.text} strokeWidth={big ? 2.5 : 1.5} opacity={(big ? 1 : 0.6) * fade} />);
    if (big && x > 24 && x < width - 24) ticks.push(<SvgText key={'l' + d} x={x} y={22} fill={dd === 0 ? C.accent : C.text} opacity={fade} fontSize={20} fontFamily={family('600', true).fontFamily} fontWeight="600" textAnchor="middle">{labels[dd]}</SvgText>);
  }
  return (
    <Svg width={width} height={84}>
      {ticks}
      <Line x1={width / 2} y1={26} x2={width / 2} y2={56} stroke={C.accent} strokeWidth={3} />
      <SvgText x={width / 2} y={80} fill={C.accent} fontSize={18} fontFamily={family('600', true).fontFamily} fontWeight="600" textAnchor="middle">{known ? `${heading}° ${point(heading)}` : t.compassLoading}</SvgText>
    </Svg>
  );
}

/** How each kind of road is drawn: [stroke width, opacity]. Bright cyan on black so it shows on the glasses. */
const ROAD_STYLE: Record<string, [number, number]> = {
  motorway: [12, 1], trunk: [12, 1], primary: [10, 0.95], secondary: [8, 0.9], tertiary: [7, 0.85],
  residential: [5, 0.75], unclassified: [5, 0.75], living_street: [4, 0.7], service: [3, 0.55],
  pedestrian: [3, 0.6], footway: [2, 0.45], path: [2, 0.45], cycleway: [2, 0.45], steps: [2, 0.45],
};

/**
 * Heading-up mini map: real streets around you from OpenStreetMap, turned so
 * the way you face is always up. Shows roughly 300 m across.
 */
export function MiniMap({ size = 280, ring = true, metresAcross = 300, width, height }: { size?: number; ring?: boolean; metresAcross?: number; width?: number; height?: number }) {
  const live = useLive();
  const { t } = useSettings();
  const w = width ?? size, h = height ?? size;
  const round = width === undefined;
  const cx = w / 2, cy = h / 2;
  const k = w / metresAcross; // pixels per metre
  const heading = live.heading ?? 0;
  const here = live.coords && live.mapCenter ? toMetres(live.mapCenter, live.coords) : { x: 0, y: 0 };
  const visible = (Math.max(w, h) / k / 2) * 1.5;

  const roads = live.streets.map((st, i) => {
    const pts = st.pts;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    if (x1 < here.x - visible || x0 > here.x + visible || y1 < here.y - visible || y0 > here.y + visible) return null;
    if (pts.length < 2) return null;
    const [sw, o] = ROAD_STYLE[st.kind] ?? [3, 0.5];
    const d = pts.map((p, j) => `${j ? 'L' : 'M'}${(cx + (p.x - here.x) * k).toFixed(1)} ${(cy - (p.y - here.y) * k).toFixed(1)}`).join('');
    return <Path key={i} d={d} stroke={C.text} strokeWidth={sw * 0.8} opacity={o * 0.85} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
  });

  // North marker sits on the edge and moves as you turn.
  const nA = (-heading * Math.PI) / 180;
  const dx = Math.sin(nA), dy = -Math.cos(nA);
  const reach = round ? cx - 22 : Math.min((cx - 22) / Math.max(Math.abs(dx), 1e-3), (cy - 22) / Math.max(Math.abs(dy), 1e-3));
  const nx = cx + dx * reach, ny = cy + dy * reach;

  return (
    <Svg width={w} height={h}>
      <Defs><ClipPath id="mm">{round ? <Circle cx={cx} cy={cy} r={cx - 6} /> : <Rect x={6} y={6} width={w - 12} height={h - 12} />}</ClipPath></Defs>
      <G clipPath="url(#mm)">
        <G rotation={-heading} origin={`${cx}, ${cy}`}>{roads}</G>
      </G>
      {live.streets.length === 0 && (
        <SvgText x={cx} y={cy + 60} fill={C.muted} fontSize={18} fontFamily={family('500', true).fontFamily} textAnchor="middle">
          {live.status === 'denied' ? t.locationOff : t.mapLoading}
        </SvgText>
      )}
      <Path d={`M${cx} ${cy - 18} l-15 30 15-8 15 8z`} fill={C.accent} />
      {ring && (round
        ? <Circle cx={cx} cy={cy} r={cx - 4} stroke={C.rule} strokeWidth={1.5} fill="none" />
        : <Rect x={4} y={4} width={w - 8} height={h - 8} stroke={C.rule} strokeWidth={1.5} fill="none" />)}
      {ring && <Circle cx={nx} cy={ny} r={15} fill={C.bg} />}
      {ring && <SvgText x={nx} y={ny + 7} fill={C.accent} fontSize={20} fontFamily={family('600', true).fontFamily} fontWeight="600" textAnchor="middle">N</SvgText>}
    </Svg>
  );
}

/** The map window's size on the HUD (the box, then the street name under it). */
const MAP_W = 380, MAP_H = 260, MAP_TEXT = 70;

/**
 * The map: a box like the other windows, bottom left. Drag it, resize it, or
 * say "big map" to have it fill most of the view (time stays on top), "small
 * map" to put it back, "zoom map in/out" to see less or more around you.
 * window={false}: a plain copy (the phone's own screen), not a movable window.
 */
export function MapBlock({ window: asWindow = true, width, height }: { window?: boolean; width?: number; height?: number } = {}) {
  const live = useLive();
  const { t } = useSettings();
  const point = usePoint();
  const view = useMapView();
  const facing = live.heading !== undefined ? t.facing(point(live.heading)) : '';
  const big = asWindow && view.big;
  const zoomK = Math.pow(2, -view.zoom);
  // A copy with its own size (the phone's map) is a flat rectangle of that size.
  const w = width ?? (big ? SCREEN.w - SCREEN.edge * 2 : MAP_W);
  const h = height ?? (big ? SCREEN.h - 250 - SCREEN.edge - MAP_TEXT : MAP_H);
  // Apple Maps: how high up the camera is (lower = closer). OSM lines: metres across.
  const altitude = 700 * zoomK * (h / MAP_H);
  const metres = 420 * zoomK * (w / MAP_W);
  const body = (
    <View style={{ width: w, height: h + MAP_TEXT }}>
      {appleMapsAvailable ? <AppleMiniMap width={w} height={h} altitude={altitude} /> : <MiniMap width={w} height={h} metresAcross={metres} />}
      <View style={{ flexDirection: 'row', alignItems: 'baseline', marginTop: 8, paddingHorizontal: 6 }}>
        <HText numberOfLines={1} style={{ flexShrink: 1, fontSize: T.small, fontWeight: '500' }}>
          {live.street ?? (live.status === 'denied' ? t.turnOnLocation : t.findingStreet)}
        </HText>
        {facing ? <HText numberOfLines={1} style={{ color: C.accent, fontSize: T.tiny, marginLeft: 12 }}>{facing}</HText> : null}
      </View>
      {/* OpenStreetMap asks for credit where its street lines are drawn; Apple Maps shows its own. */}
      {appleMapsAvailable ? null : <HText mono style={{ fontSize: 11, color: C.muted, opacity: 0.7, marginTop: 2, paddingHorizontal: 6, letterSpacing: 0.5 }}>© OpenStreetMap contributors</HText>}
    </View>
  );
  if (!asWindow) return body;
  // Big: fills the view under the time, from the bottom left corner up.
  if (big) return <View style={{ position: 'absolute', left: 0, bottom: 0 }}>{body}</View>;
  return (
    <View style={{ position: 'absolute', left: 0, bottom: 0 }}>
      <Movable id="map" anchor={{ left: SCREEN.edge, top: SCREEN.h - SCREEN.edge - MAP_H - MAP_TEXT }}>{body}</Movable>
    </View>
  );
}

/** Mic status, top right. Follows the real listening state. */
export function MicStatus({ fontSize }: { fontSize?: number } = {}) {
  const v = useVoice();
  const { settings, t } = useSettings();
  const look: Record<string, [string, string]> = {
    starting: [C.muted, t.voiceStarting],
    ready: [C.text, t.sayWake(settings.wake)],
    awake: [C.accent, t.listening],
    denied: [C.alert, t.micOff],
    unavailable: [C.muted, t.voiceUnavailable],
    off: [C.muted, t.micOff],
  };
  const [color, label] = look[v.status] ?? look.off;
  const on = v.status === 'ready' || v.status === 'awake';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ width: fontSize ? 8 : 12, height: fontSize ? 8 : 12, borderRadius: 6, borderWidth: 2, borderColor: color, backgroundColor: on ? color : 'transparent', marginRight: fontSize ? 6 : 12 }} />
      <HText mono style={{ color, fontSize: fontSize ?? T.tiny, letterSpacing: fontSize ? 1 : 1.5 }}>{label.toUpperCase()}</HText>
    </View>
  );
}

/** Live caption of what you are saying, bottom centre. Fades out a few seconds after a command. */
export function VoiceBar() {
  const v = useVoice();
  const { settings: { wake }, t: tr } = useSettings();
  const [, tick] = React.useState(0);
  React.useEffect(() => {
    if (!v.last) return;
    const t = setTimeout(() => tick(n => n + 1), 4100);
    return () => clearTimeout(t);
  }, [v.last]);
  React.useEffect(() => {
    if (!v.raw) return;
    const t = setTimeout(() => tick(n => n + 1), 5100);
    return () => clearTimeout(t);
  }, [v.raw]);
  if (v.status === 'awake') return <VoiceLine said={v.heard ? `${wake}, ${v.heard}` : `${wake}…`} doing={v.heard ? undefined : tr.sayCommand} />;
  if (v.last && Date.now() - v.last.at < 4000) return <VoiceLine said={`${wake}, ${v.last.said}`} doing={v.last.doing} />;
  // Not woken up: show what the phone heard, dimmed, so you can see what it understands.
  if (v.raw && Date.now() - v.raw.at < 5000 && v.raw.text.trim()) {
    const words = v.raw.text.trim().split(/\s+/).slice(-12).join(' ');
    return <HText style={{ color: C.muted, fontSize: 24 }}>{tr.heardRaw} “{words}”</HText>;
  }
  if (v.error) return <HText mono style={{ color: C.alert, fontSize: T.tiny }}>{v.error}</HText>;
  return null;
}

/** Sound bars that pulse while you speak. */
export function Wave({ n = 9, h = 28, color = C.accent }: { n?: number; h?: number; color?: string }) {
  const bars = Array.from({ length: n }, (_, i) => Math.max(4, h * Math.abs(Math.sin(i * 0.9)) * (0.4 + 0.6 * Math.abs(Math.sin(i * 0.37)))));
  return (
    <Svg width={n * 6} height={h}>
      {bars.map((bh, i) => <Rect key={i} x={i * 6} y={h / 2 - bh / 2} width={3} height={bh} fill={color} />)}
    </Svg>
  );
}

/** What you just said, bottom centre, plus what Yo Banana is doing about it. */
export function VoiceLine({ said, doing }: { said: string; doing?: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Wave />
        <HText style={{ fontSize: 28, fontWeight: '500', marginLeft: 16 }}>{said}</HText>
      </View>
      {doing ? <HText mono style={{ color: C.muted, fontSize: T.tiny, marginTop: 8, letterSpacing: 1 }}>→ {doing}</HText> : null}
    </View>
  );
}

export const APPS = [
  { icon: 'music', label: 'Spotify' },
  { icon: 'play', label: 'YouTube' },
  { icon: 'film', label: 'Netflix' },
  { icon: 'mail', label: 'Mail' },
  { icon: 'globe', label: 'Browser' },
  { icon: 'plane', label: 'Travel One' },
  { icon: 'feed', label: 'My Feeds' },
  { icon: 'spark', label: 'Ask AI' },
] as const;

/**
 * App row that slides up after "Yo Banana" and hides itself after a few seconds.
 * A plain row of names on one hairline, like a car's radio presets: the one
 * you're on is lit and underlined.
 */
export function AppDock({ selected }: { selected?: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', borderTopWidth: 1.5, borderTopColor: C.line }}>
        {APPS.map((a, i) => {
          const sel = a.label === selected;
          const color = sel ? C.accent : C.text;
          return (
            <View key={a.label} style={{ width: 186, paddingTop: 18, paddingBottom: 16, paddingHorizontal: 16, borderTopWidth: 4, borderTopColor: sel ? C.accent : 'transparent', marginTop: -2.5 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <HText mono style={{ fontSize: T.tiny, color: sel ? C.accent : C.muted, marginRight: 14 }}>{String(i + 1).padStart(2, '0')}</HText>
                <Icon name={a.icon as any} color={color} size={40} />
              </View>
              <HText numberOfLines={1} style={{ fontSize: 26, fontWeight: sel ? '600' : '500', marginTop: 14, color }}>{a.label}</HText>
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** Now playing card for background audio. */
export function NowPlaying({ source = 'SPOTIFY', title = 'Walking Playlist', sub = 'Track 3 · Sunset Drive', paused = false, progress = 0.42 }) {
  return (
    <Panel style={{ width: 520 }}>
      <Label>{`${paused ? 'Paused' : 'Playing'} · ${source}`}</Label>
      <HText style={{ fontSize: 30, fontWeight: '600', marginTop: 8 }}>{title}</HText>
      <HText style={{ fontSize: T.small, color: C.muted }}>{sub}</HText>
      <View style={{ height: 2, backgroundColor: C.line, marginTop: 16 }}>
        <View style={{ width: `${progress * 100}%`, height: 2, backgroundColor: C.accent }} />
      </View>
      <SayHint style={{ marginTop: 14 }}>“skip” · “pause” · “louder” · “what's this song?”</SayHint>
    </Panel>
  );
}

/** A generic message banner. In the real app iOS draws its own banner instead. */
export function MessageBanner({ app = 'WhatsApp', from = 'Maria', text = 'Running 10 min late, can you grab a table?' }) {
  return (
    <Panel style={{ width: 560 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label>{app}</Label>
        <Label>now</Label>
      </View>
      <HText style={{ fontSize: 28, fontWeight: '600', marginTop: 6 }}>{from}</HText>
      <HText style={{ fontSize: 26, marginTop: 4, lineHeight: 34 }}>{text}</HText>
      <SayHint style={{ marginTop: 12 }}>Say “Hey Siri, reply to {from}”</SayHint>
    </Panel>
  );
}

export function CallBanner({ from = 'Mom' }) {
  return (
    <Panel color={C.accent} style={{ width: 500 }}>
      <Label color={C.accent}>Incoming call · mobile</Label>
      <HText style={{ fontSize: 30, fontWeight: '600', marginTop: 6 }}>{from}</HText>
      <SayHint style={{ marginTop: 12 }}>“Hey Siri, answer” · “Hey Siri, decline”</SayHint>
    </Panel>
  );
}

/** Walking / safety note. */
export function SafetyNote({ title, text }: { title: string; text: string }) {
  return (
    <Panel color={C.accent} style={{ width: 460 }}>
      <Label color={C.accent}>{title}</Label>
      <HText style={{ fontSize: 20, marginTop: 6, lineHeight: 28 }}>{text}</HText>
    </Panel>
  );
}

export const styles = StyleSheet.create({});
