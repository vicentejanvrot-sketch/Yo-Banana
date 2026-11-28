import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Line, Path, Text as SvgText, Circle, G, ClipPath, Defs, Rect } from 'react-native-svg';
import { C, T } from '../theme';
import { HText, Panel, SayHint } from './Primitives';
import { Icon } from './Icon';

/** Top-left glance block: time, date, weather. */
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Current time, refreshed every 10 seconds. */
export function useNow() {
  const [now, setNow] = React.useState(new Date());
  React.useEffect(() => { const t = setInterval(() => setNow(new Date()), 10000); return () => clearInterval(t); }, []);
  return now;
}

export function ClockWeather({ compact = false }: { compact?: boolean }) {
  const now = useNow();
  const h = now.getHours(), m = now.getMinutes();
  const time = `${h % 12 || 12}:${String(m).padStart(2, '0')}`;
  const ampm = h < 12 ? 'AM' : 'PM';
  const date = `${DAYS[now.getDay()]}, ${MONTHS[now.getMonth()]} ${now.getDate()}`;
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
        <HText style={{ fontSize: compact ? 76 : T.hero, fontWeight: '300', lineHeight: compact ? 80 : 92 }}>{time}</HText>
        <HText style={{ fontSize: 32, color: C.cyan, marginLeft: 10, marginBottom: 10 }}>{ampm}</HText>
      </View>
      <HText style={{ fontSize: T.h2, color: C.cyan, fontWeight: '600', marginTop: 6 }}>{date}</HText>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 6 }}>
        <Icon name="cloud" color={C.yellow} size={40} />
        <HText style={{ fontSize: T.h2, color: C.yellow, fontWeight: '700', marginLeft: 10 }}>3°C · Cloudy</HText>
      </View>
    </View>
  );
}

/** Heading ribbon across the top. Heading comes from the phone, not the head. */
export function CompassStrip({ heading = 315, width = 620 }: { heading?: number; width?: number }) {
  const labels: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  const ticks = [];
  for (let d = heading - 60; d <= heading + 60; d += 5) {
    const x = width / 2 + (d - heading) * (width / 120);
    const dd = ((d % 360) + 360) % 360;
    const big = dd % 45 === 0;
    ticks.push(<Line key={'t' + d} x1={x} y1={big ? 30 : 38} x2={x} y2={48} stroke={C.cyan} strokeWidth={big ? 3 : 2} opacity={big ? 1 : 0.7} />);
    if (big) ticks.push(<SvgText key={'l' + d} x={x} y={22} fill={dd === 0 ? C.yellow : C.cyan} fontSize={22} fontWeight="700" textAnchor="middle">{labels[dd]}</SvgText>);
  }
  return (
    <Svg width={width} height={84}>
      {ticks}
      <Path d={`M${width / 2 - 10} 62l10-10 10 10z`} fill={C.yellow} />
      <SvgText x={width / 2} y={82} fill={C.yellow} fontSize={18} fontWeight="700" textAnchor="middle">{heading}° NW</SvgText>
    </Svg>
  );
}

/** Heading-up mini map. Real app: same outline style via a custom map style; streets come from real map data. */
export function MiniMap({ size = 280, ring = true }: { size?: number; ring?: boolean }) {
  const c = size / 2;
  return (
    <Svg width={size} height={size}>
      <Defs><ClipPath id="mm"><Circle cx={c} cy={c} r={c - 6} /></ClipPath></Defs>
      <G clipPath="url(#mm)">
        <Path d={`M${c - 20} ${size} L${c - 20} 0`} stroke={C.cyan} strokeWidth={10} opacity={0.9} />
        <Path d={`M0 ${c + 40} L${size} ${c + 20}`} stroke={C.cyan} strokeWidth={6} opacity={0.7} />
        <Path d={`M0 ${c - 70} L${size} ${c - 90}`} stroke={C.cyan} strokeWidth={4} opacity={0.5} />
        <Path d={`M${c + 80} ${size} L${c + 60} 0`} stroke={C.cyan} strokeWidth={4} opacity={0.5} />
        <Path d={`M${c - 20} ${c + 30} L${c - 20} ${c - 90} L${c + 62} ${c - 92}`} stroke={C.yellow} strokeWidth={7} strokeDasharray="2 12" strokeLinecap="round" fill="none" />
      </G>
      <Circle cx={c + 62} cy={c - 92} r={9} stroke={C.yellow} strokeWidth={4} fill="none" />
      <Path d={`M${c - 20} ${c + 8} l-15 30 15-8 15 8z`} fill={C.yellow} />
      {ring && <Circle cx={c} cy={c} r={c - 4} stroke={C.cyan} strokeWidth={3} fill="none" />}
      {ring && <SvgText x={c} y={26} fill={C.yellow} fontSize={20} fontWeight="800" textAnchor="middle">N</SvgText>}
    </Svg>
  );
}

export function MapBlock() {
  return (
    <View style={{ alignItems: 'center' }}>
      <MiniMap />
      <HText style={{ fontSize: T.small, fontWeight: '600', marginTop: 8 }}>Main St <HText style={{ color: C.yellow, fontSize: T.small }}>↑ 350 m</HText></HText>
    </View>
  );
}

/** Mic status, top right. */
export function MicStatus({ listening = false }: { listening?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Icon name="mic" color={C.green} size={34} />
      <HText style={{ color: C.green, fontSize: T.small, fontWeight: '600', marginLeft: 8 }}>{listening ? 'Listening…' : 'Yo Banana ready'}</HText>
    </View>
  );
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
