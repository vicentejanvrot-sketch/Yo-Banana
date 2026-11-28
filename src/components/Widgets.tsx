import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Line, Path, Text as SvgText, Circle, G, ClipPath, Defs, Rect } from 'react-native-svg';
import { C, T } from '../theme';
import { HText, Panel, SayHint } from './Primitives';
import { Icon } from './Icon';
import { useLive, toMetres } from '../live/LiveData';
import { useVoice } from '../voice/Voice';
import { useSettings } from '../settings/Settings';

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

export function ClockWeather({ compact = false }: { compact?: boolean }) {
  const now = useNow();
  const { weather, status } = useLive();
  const { t } = useSettings();
  const h = now.getHours(), m = now.getMinutes();
  const time = `${t.clock24 ? h : h % 12 || 12}:${String(m).padStart(2, '0')}`;
  const ampm = t.clock24 ? '' : h < 12 ? 'AM' : 'PM';
  const date = t.date(t.days[now.getDay()], t.months[now.getMonth()], now.getDate());
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <HText style={{ fontSize: compact ? 76 : T.hero, fontWeight: '300', lineHeight: compact ? 80 : 92 }}>{time}</HText>
        <HText style={{ fontSize: 32, color: C.cyan, marginLeft: 10, marginBottom: 10 }}>{ampm}</HText>
      </View>
      <HText style={{ fontSize: T.h2, color: C.cyan, fontWeight: '600', marginTop: 6 }}>{date}</HText>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
        <Icon name={weather?.icon ?? 'cloud'} color={C.yellow} size={40} />
        <HText style={{ fontSize: T.h2, color: C.yellow, fontWeight: '700', marginLeft: 10 }}>
          {weather ? `${weather.temp}°C · ${t.weather[weather.label] ?? weather.label}` : status === 'denied' ? t.weatherNeedsLocation : t.weatherLoading}
        </HText>
      </View>
    </View>
  );
}

/** Heading ribbon across the top. Heading comes from the phone, not the head. */
export function CompassStrip({ width = 620 }: { width?: number }) {
  const live = useLive();
  const known = live.heading !== undefined;
  const heading = live.heading ?? 0;
  const { t } = useSettings();
  const point = usePoint();
  const labels: Record<number, string> = Object.fromEntries(t.points.map((p, i) => [i * 45, p]));
  const ticks = [];
  for (let d = Math.ceil((heading - 60) / 5) * 5; d <= heading + 60; d += 5) {
    const x = width / 2 + (d - heading) * (width / 120);
    const dd = ((d % 360) + 360) % 360;
    const big = dd % 45 === 0;
    if (Math.abs(d - heading) > 60) continue;
    ticks.push(<Line key={'t' + d} x1={x} y1={big ? 30 : 38} x2={x} y2={48} stroke={C.cyan} strokeWidth={big ? 3 : 2} opacity={big ? 1 : 0.7} />);
    if (big && x > 24 && x < width - 24) ticks.push(<SvgText key={'l' + d} x={x} y={22} fill={dd === 0 ? C.yellow : C.cyan} fontSize={22} fontWeight="700" textAnchor="middle">{labels[dd]}</SvgText>);
  }
  return (
    <Svg width={width} height={84}>
      {ticks}
      <Path d={`M${width / 2 - 10} 62l10-10 10 10z`} fill={C.yellow} />
      <SvgText x={width / 2} y={82} fill={C.yellow} fontSize={18} fontWeight="700" textAnchor="middle">{known ? `${heading}° ${point(heading)}` : t.compassLoading}</SvgText>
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
export function MiniMap({ size = 280, ring = true, metresAcross = 300 }: { size?: number; ring?: boolean; metresAcross?: number }) {
  const live = useLive();
  const { t } = useSettings();
  const c = size / 2;
  const k = size / metresAcross; // pixels per metre
  const heading = live.heading ?? 0;
  const here = live.coords && live.mapCenter ? toMetres(live.mapCenter, live.coords) : { x: 0, y: 0 };
  const visible = (metresAcross / 2) * 1.5;

  const roads = live.streets.map((st, i) => {
    const pts = st.pts;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    if (x1 < here.x - visible || x0 > here.x + visible || y1 < here.y - visible || y0 > here.y + visible) return null;
    if (pts.length < 2) return null;
    const [w, o] = ROAD_STYLE[st.kind] ?? [3, 0.5];
    const d = pts.map((p, j) => `${j ? 'L' : 'M'}${(c + (p.x - here.x) * k).toFixed(1)} ${(c - (p.y - here.y) * k).toFixed(1)}`).join('');
    return <Path key={i} d={d} stroke={C.cyan} strokeWidth={w} opacity={o} fill="none" strokeLinecap="round" strokeLinejoin="round" />;
  });

  // North marker sits on the ring and moves as you turn.
  const nA = (-heading * Math.PI) / 180;
  const nx = c + Math.sin(nA) * (c - 22), ny = c - Math.cos(nA) * (c - 22);

  return (
    <Svg width={size} height={size}>
      <Defs><ClipPath id="mm"><Circle cx={c} cy={c} r={c - 6} /></ClipPath></Defs>
      <G clipPath="url(#mm)">
        <G rotation={-heading} origin={`${c}, ${c}`}>{roads}</G>
      </G>
      {live.streets.length === 0 && (
        <SvgText x={c} y={c + 60} fill={C.cyan} fontSize={18} textAnchor="middle">
          {live.status === 'denied' ? t.locationOff : t.mapLoading}
        </SvgText>
      )}
      <Path d={`M${c} ${c - 18} l-15 30 15-8 15 8z`} fill={C.yellow} />
      {ring && <Circle cx={c} cy={c} r={c - 4} stroke={C.cyan} strokeWidth={3} fill="none" />}
      {ring && <SvgText x={nx} y={ny + 7} fill={C.yellow} fontSize={20} fontWeight="800" textAnchor="middle">N</SvgText>}
    </Svg>
  );
}

export function MapBlock() {
  const live = useLive();
  const { t } = useSettings();
  const point = usePoint();
  const facing = live.heading !== undefined ? t.facing(point(live.heading)) : '';
  return (
    <View style={{ alignItems: 'center', width: 300 }}>
      <MiniMap />
      <HText numberOfLines={1} style={{ fontSize: T.small, fontWeight: '600', marginTop: 8 }}>
        {live.street ?? (live.status === 'denied' ? t.turnOnLocation : t.findingStreet)}
        {facing ? <HText style={{ color: C.yellow, fontSize: T.small }}>{'  '}{facing}</HText> : null}
      </HText>
      <HText style={{ fontSize: 12, color: C.cyan, opacity: 0.6, marginTop: 2 }}>© OpenStreetMap contributors</HText>
    </View>
  );
}

/** Mic status, top right. Follows the real listening state. */
export function MicStatus() {
  const v = useVoice();
  const { settings, t } = useSettings();
  const look: Record<string, [string, string]> = {
    starting: [C.cyan, t.voiceStarting],
    ready: [C.green, t.sayWake(settings.wake)],
    awake: [C.yellow, t.listening],
    denied: [C.red, t.micOff],
    unavailable: [C.cyan, t.voiceUnavailable],
    off: [C.cyan, t.micOff],
  };
  const [color, label] = look[v.status] ?? look.off;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Icon name="mic" color={color} size={34} />
      <HText style={{ color, fontSize: T.small, fontWeight: '600', marginLeft: 8 }}>{label}</HText>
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
    return <HText style={{ color: C.cyan, opacity: 0.75, fontSize: 24 }}>{tr.heardRaw} “{words}”</HText>;
  }
  if (v.error) return <HText style={{ color: C.red, opacity: 0.85, fontSize: 20 }}>{v.error}</HText>;
  return null;
}

/** Sound bars that pulse while you speak. */
export function Wave({ n = 16, h = 32, color = C.green }: { n?: number; h?: number; color?: string }) {
  const bars = Array.from({ length: n }, (_, i) => Math.max(4, h * Math.abs(Math.sin(i * 0.9)) * (0.4 + 0.6 * Math.abs(Math.sin(i * 0.37)))));
  return (
    <Svg width={n * 7} height={h}>
      {bars.map((bh, i) => <Rect key={i} x={i * 7} y={h / 2 - bh / 2} width={4} height={bh} rx={2} fill={color} />)}
    </Svg>
  );
}

/** What you just said, bottom centre, plus what Yo Banana is doing about it. */
export function VoiceLine({ said, doing }: { said: string; doing?: string }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Wave />
        <HText style={{ color: C.green, fontSize: 26, marginLeft: 14 }}>“{said}”</HText>
      </View>
      {doing ? <HText style={{ color: C.yellow, fontSize: T.small, marginTop: 6 }}>{doing}</HText> : null}
    </View>
  );
}

export const APPS = [
  { icon: 'music', label: 'Spotify', color: '#3DF58A' },
  { icon: 'play', label: 'YouTube', color: C.red },
  { icon: 'film', label: 'Netflix', color: '#FF5A5A' },
  { icon: 'mail', label: 'Mail', color: C.cyan },
  { icon: 'globe', label: 'Browser', color: C.cyan },
  { icon: 'plane', label: 'Travel One', color: C.yellow },
  { icon: 'feed', label: 'My Feeds', color: C.yellow },
  { icon: 'spark', label: 'Ask AI', color: C.purple },
] as const;

/** App row that slides up after "Yo Banana" and hides itself after a few seconds. */
export function AppDock({ selected }: { selected?: string }) {
  const n = APPS.length;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' }}>
      {APPS.map((a, i) => {
        const off = Math.abs(i - (n - 1) / 2);
        const sel = a.label === selected;
        return (
          <View key={a.label} style={{ width: 150, marginHorizontal: 12, alignItems: 'center', marginBottom: 20 - off * off * 2.2, transform: [{ scale: sel ? 1.18 : 1 }] }}>
            <View style={{ width: 118, height: 118, borderRadius: 30, borderWidth: sel ? 4 : 2.5, borderColor: sel ? C.yellow : a.color, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={a.icon as any} color={a.color} size={64} />
            </View>
            <HText style={{ fontSize: 22, fontWeight: '600', marginTop: 10, color: sel ? C.yellow : C.white }}>{a.label}</HText>
          </View>
        );
      })}
    </View>
  );
}

/** Now playing card for background audio. */
export function NowPlaying({ source = 'SPOTIFY', title = 'Walking Playlist', sub = 'Track 3 · Sunset Drive', paused = false, progress = 0.42 }) {
  return (
    <Panel color={C.green} style={{ width: 520 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="music" color={C.green} size={48} />
        <View style={{ marginLeft: 16, flex: 1 }}>
          <HText style={{ fontSize: T.tiny, color: C.cyan, fontWeight: '700', letterSpacing: 1 }}>{paused ? 'PAUSED' : 'PLAYING'} · {source}</HText>
          <HText style={{ fontSize: 26, fontWeight: '700' }}>{title}</HText>
          <HText style={{ fontSize: T.small, color: C.cyan }}>{sub}</HText>
        </View>
      </View>
      <View style={{ height: 5, backgroundColor: '#1a3a44', borderRadius: 4, marginTop: 14 }}>
        <View style={{ width: `${progress * 100}%`, height: 5, backgroundColor: C.green, borderRadius: 4 }} />
      </View>
      <SayHint style={{ marginTop: 12 }}>“skip” · “pause” · “louder” · “what's this song?”</SayHint>
    </Panel>
  );
}

/** A generic message banner. In the real app iOS draws its own banner instead. */
export function MessageBanner({ app = 'WhatsApp', from = 'Maria', text = 'Running 10 min late, can you grab a table?', color = C.whatsapp }) {
  return (
    <Panel color={color} style={{ width: 560 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="chat" color={color} size={44} />
        <View style={{ marginLeft: 14 }}>
          <HText style={{ fontSize: 26, fontWeight: '700', color }}>{from} · {app}</HText>
          <HText style={{ fontSize: T.tiny, color: C.cyan }}>now</HText>
        </View>
      </View>
      <HText style={{ fontSize: 28, marginTop: 12, lineHeight: 36 }}>{text}</HText>
      <SayHint style={{ marginTop: 12 }}>Say “Hey Siri, reply to {from}”</SayHint>
    </Panel>
  );
}

export function CallBanner({ from = 'Mom' }) {
  return (
    <Panel color={C.green} style={{ width: 500 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="phone" color={C.green} size={44} />
        <View style={{ marginLeft: 14 }}>
          <HText style={{ fontSize: 26, fontWeight: '700', color: C.green }}>{from} · Incoming call</HText>
          <HText style={{ fontSize: T.small, color: C.cyan }}>mobile</HText>
        </View>
      </View>
      <SayHint style={{ marginTop: 12 }}>“Hey Siri, answer” · “Hey Siri, decline”</SayHint>
    </Panel>
  );
}

/** Walking / safety note. */
export function SafetyNote({ title, text }: { title: string; text: string }) {
  return (
    <Panel color={C.yellow} style={{ width: 460, padding: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="warn" color={C.yellow} size={30} />
        <HText style={{ fontSize: T.small, fontWeight: '700', color: C.yellow, marginLeft: 10 }}>{title}</HText>
      </View>
      <HText style={{ fontSize: 19, marginTop: 6, lineHeight: 26 }}>{text}</HText>
    </Panel>
  );
}

export const styles = StyleSheet.create({});
