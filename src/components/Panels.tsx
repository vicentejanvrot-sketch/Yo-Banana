import React from 'react';
import { View, Pressable } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect, Circle, Path } from 'react-native-svg';
import { C, T } from '../theme';
import { HText, Panel, Label, SayHint, Divider } from './Primitives';
import { Icon, IconName } from './Icon';
import { useAccounts, TravelRow, PAGE } from '../accounts/Accounts';
import type { FeedPost, FeedStatus } from '../accounts/Accounts';
import { useSettings } from '../settings/Settings';
import { PostPlayer } from './PostPlayer';
import { useAsk, AskError } from '../ask/Ask';

const TABS = ['Browser', 'Mail', 'Travel One', 'My Feeds'];

/** Tabs at the top of the side panel. Switch by voice: "switch to Mail". */
export function PanelTabs({ active }: { active: string }) {
  return (
    <View style={{ flexDirection: 'row', marginBottom: 22, marginTop: -20 }}>
      {TABS.map(label => {
        const on = label === active;
        return (
          <View key={label} style={{ marginRight: 26, paddingTop: 14, borderTopWidth: 4, borderTopColor: on ? C.accent : 'transparent' }}>
            <HText mono numberOfLines={1} style={{ fontSize: T.tiny, letterSpacing: 1.5, color: on ? C.accent : C.muted }}>{label.toUpperCase()}</HText>
          </View>
        );
      })}
    </View>
  );
}

/** Right-hand side panel, 620 wide. Leaves the centre and left side clear. */
export function SidePanel({ color = C.rule, tab, footer, children, height = 980 }: { color?: string; tab?: string; footer?: string; children: React.ReactNode; height?: number }) {
  return (
    <Panel color={color} style={{ width: 620, height, paddingTop: 20, paddingBottom: 4 }}>
      {tab ? <PanelTabs active={tab} /> : null}
      <View style={{ flex: 1 }}>{children}</View>
      {footer ? (<><View style={{ height: 1.5, backgroundColor: C.line, marginBottom: 14 }} /><SayHint>{footer}</SayHint></>) : null}
    </Panel>
  );
}

/** Collapsed panel: a small tab at the edge after "hide panel". */
export function PanelPill({ icon, label, color = C.text }: { icon: IconName; label: string; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderTopWidth: 2, borderTopColor: color, paddingTop: 8 }}>
      <Icon name={icon} color={color} size={24} />
      <HText mono style={{ fontSize: T.tiny, color, marginLeft: 8 }}>{label.toUpperCase()}</HText>
    </View>
  );
}

const KIND_ICON: Record<TravelRow['kind'], IconName> = { flight: 'plane', move: 'link', stay: 'moon', place: 'globe' };

function dayLabel(date: string, days: string[], months: string[]) {
  const d = new Date(date + 'T12:00:00');
  return `${days[d.getDay()].slice(0, 3)} ${d.getDate()}`;
}

function rangeLabel(start?: string, end?: string, months: string[] = []) {
  if (!start) return '';
  const a = new Date(start + 'T12:00:00'); const b = end ? new Date(end + 'T12:00:00') : a;
  const left = `${months[a.getMonth()]} ${a.getDate()}`;
  const right = a.getMonth() === b.getMonth() ? `${b.getDate()}` : `${months[b.getMonth()]} ${b.getDate()}`;
  return end && end !== start ? `${left} – ${right}` : left;
}

/** Message shown inside a panel when there's nothing to draw yet. */
function PanelNote({ text, color = C.muted }: { text: string; color?: string }) {
  return <HText style={{ fontSize: 24, lineHeight: 34, color, marginTop: 24 }}>{text}</HText>;
}

/** Travel One: your current or next trip, read from your Travel One account. */
export function TravelPanel() {
  const acc = useAccounts();
  const { t } = useSettings();
  React.useEffect(() => { if (acc?.email.travel) acc.loadTravel(); }, [acc?.email.travel]);
  const s = acc?.travel;
  const d = s?.data;

  let body: React.ReactNode;
  if (!acc?.ready) body = <PanelNote text={t.loading} />;
  else if (!acc.email.travel) body = <PanelNote text={t.connectTravel} color={C.accent} />;
  else if (!d) body = <PanelNote text={s?.loading ? t.loading : s?.error ? t.offline : t.noTrips} />;
  else {
    const label = d.when === 'now' ? t.tripNow : d.when === 'next' ? t.tripNext : t.tripLast;
    const badge = d.when === 'next' ? t.inDays(d.daysAway) : d.when === 'last' ? t.daysAgo(d.daysAway) : rangeLabel(d.trip.start, d.trip.end, t.months);
    body = (
      <>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View style={{ flex: 1, marginRight: 12 }}>
            <Label>{label}</Label>
            <HText numberOfLines={1} style={{ fontSize: 40, fontWeight: '600', marginTop: 4 }}>{d.trip.name}</HText>
            <HText numberOfLines={1} style={{ fontSize: T.small, color: C.muted }}>{[d.trip.destination, d.when !== 'now' ? rangeLabel(d.trip.start, d.trip.end, t.months) : ''].filter(Boolean).join(' · ')}</HText>
          </View>
          <HText mono style={{ fontSize: T.tiny, color: C.accent, letterSpacing: 1, marginBottom: 8 }}>{badge.toUpperCase()}</HText>
        </View>
        <View style={{ marginTop: 12 }}>
          {d.rows.length ? d.rows.map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', paddingVertical: 14, borderTopWidth: 1.5, borderTopColor: C.line }}>
              <HText mono style={{ width: 104, fontSize: T.tiny, color: C.muted, marginTop: 4 }}>{dayLabel(r.date, t.days, t.months).toUpperCase()}</HText>
              <View style={{ width: 34, paddingTop: 2 }}><Icon name={KIND_ICON[r.kind]} color={C.muted} size={22} /></View>
              <View style={{ flex: 1 }}>
                <HText numberOfLines={1} style={{ fontSize: 24, fontWeight: '600' }}>{r.title}</HText>
                {r.detail ? <HText numberOfLines={1} style={{ fontSize: 19, color: C.muted }}>{r.detail}</HText> : null}
              </View>
            </View>
          )) : <PanelNote text={t.tripNothing} />}
        </View>
        {s?.error && !s.loading ? <HText style={{ fontSize: T.tiny, color: C.alert, marginTop: 10 }}>{t.offline}</HText> : null}
      </>
    );
  }
  return <SidePanel tab="Travel One" footer={t.travelHint}>{body}</SidePanel>;
}

const PLATFORM: Record<string, { short: string; color: string }> = {
  youtube: { short: 'YT', color: C.muted }, linkedin: { short: 'IN', color: C.muted },
  instagram: { short: 'IG', color: C.muted }, x: { short: 'X', color: C.muted }, reddit: { short: 'RD', color: C.muted },
};

function ago(iso?: string) {
  if (!iso) return '';
  const m = Math.max(0, (Date.now() - Date.parse(iso)) / 60000);
  if (m < 60) return `${Math.round(m)}m`;
  if (m < 60 * 24) return `${Math.round(m / 60)}h`;
  return `${Math.round(m / 1440)}d`;
}

/** My Feeds: your latest posts and their AI summaries. Scans for new posts only on "refresh all feeds". */
/** Status as My Feeds shows it; posts cached by an older version only know new / not new. */
const statusOf = (p: FeedPost): FeedStatus => p.status ?? (p.fresh ? 'not_watched' : 'watched');
const STATUS_COLOR: Record<FeedStatus, string> = { not_watched: C.text, watched: C.muted, liked: C.accent, watch_later: C.text };

/** Seen · Like · Later buttons; tapping the active one sets the post back to new. */
function StatusButtons({ post, index }: { post: FeedPost; index: number }) {
  const acc = useAccounts();
  const { t } = useSettings();
  const [failed, setFailed] = React.useState(false);
  const cur = statusOf(post);
  const set = (st: FeedStatus) => {
    setFailed(false);
    acc?.setFeedStatus(cur === st ? 'not_watched' : st, index).then(ok => { if (!ok) setFailed(true); });
  };
  const btns: [FeedStatus, string][] = [['watched', t.btnSeen], ['liked', t.btnLike], ['watch_later', t.btnLater]];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
      {btns.map(([st, label]) => {
        const on = cur === st;
        return (
          <Pressable key={st} onPress={() => set(st)} hitSlop={6} style={{ paddingVertical: 5, paddingHorizontal: 14, marginRight: 10, borderRadius: 3, borderWidth: 1.5, borderColor: on ? C.accent : C.rule, backgroundColor: on ? C.accent : 'transparent' }}>
            <HText mono style={{ fontSize: T.tiny, color: on ? '#000' : C.text }}>{label.toUpperCase()}</HText>
          </Pressable>
        );
      })}
      {failed ? <HText style={{ fontSize: T.tiny, color: C.alert }}>{t.statusFailed}</HText> : null}
    </View>
  );
}

function StatusBadge({ post }: { post: FeedPost }) {
  const { t } = useSettings();
  const st = statusOf(post);
  if (st === 'not_watched') return null;
  const label = st === 'watched' ? t.badgeSeen : st === 'liked' ? t.badgeLiked : t.badgeLater;
  return <HText mono style={{ fontSize: 16, color: STATUS_COLOR[st], marginLeft: 8 }}>{label.toUpperCase()}</HText>;
}

export function FeedsPanel(_: { reading?: boolean }) {
  const acc = useAccounts();
  const { t } = useSettings();
  React.useEffect(() => { if (acc?.email.feeds) acc.loadFeeds(); }, [acc?.email.feeds]);
  const s = acc?.feeds;
  const d = s?.data;

  let body: React.ReactNode;
  if (!acc?.ready) body = <PanelNote text={t.loading} />;
  else if (!acc.email.feeds) body = <PanelNote text={t.connectFeeds} color={C.accent} />;
  else if (!d) body = <PanelNote text={s?.loading ? t.loading : s?.error ? t.offline : t.feedsEmpty} />;
  else if (acc.playing && d.posts[acc.feedSel]) {
    const it = d.posts[acc.feedSel];
    const pm = PLATFORM[it.platform] ?? { short: it.platform.slice(0, 2).toUpperCase(), color: C.muted };
    body = (
      <>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <HText mono style={{ fontSize: T.tiny, color: C.accent, marginRight: 12 }}>{String(acc.feedSel + 1).padStart(2, '0')}</HText>
          <HText mono style={{ fontSize: T.tiny, color: C.muted, marginRight: 12 }}>{pm.short}</HText>
          <HText numberOfLines={1} style={{ flex: 1, fontSize: 24, fontWeight: '600' }}>{it.who}</HText>
          <StatusBadge post={it} />
          <HText mono style={{ fontSize: 16, color: C.muted, marginLeft: 10 }}>{ago(it.publishedAt)}</HText>
        </View>
        <PostPlayer post={it} height={610} noViewer={t.noViewer} freshVideo={acc.freshVideo} />
        <StatusButtons post={it} index={acc.feedSel} />
        {it.summary ? <HText numberOfLines={2} style={{ fontSize: 20, lineHeight: 28, marginTop: 10 }}>{it.summary}</HText> : null}
      </>
    );
  }
  else {
  const n = d.posts.length;
  const start = Math.floor((acc.feedSel ?? 0) / PAGE) * PAGE;
  const page = d.posts.slice(start, start + PAGE);
  const PageBtn = ({ label, delta, off }: { label: string; delta: number; off: boolean }) => (
    <Pressable disabled={off} onPress={() => acc.pageFeed(delta)} hitSlop={8} style={{ paddingVertical: 5, paddingHorizontal: 16, borderRadius: 3, borderWidth: 1.5, borderColor: off ? C.line : C.rule }}>
      <HText mono style={{ fontSize: T.tiny, color: off ? C.line : C.text }}>{label}</HText>
    </Pressable>
  );
  body = (
    <>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label>{d.newCount ? `${t.feedsLatest} · ${t.feedsNew(d.newCount)}` : t.feedsLatest}</Label>
        <HText mono style={{ fontSize: 16, color: s?.scanning ? C.accent : C.muted }}>
          {s?.scanning ? t.scanning(s.scanning.done, s.scanning.total) : d.lastRun ? t.lastRefresh(new Date(d.lastRun).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) : ''}
        </HText>
      </View>
      {page.length ? page.map((it, k) => {
        const i = start + k; // card number stays the same on every page: 6, 7, 8…
        const pm = PLATFORM[it.platform] ?? { short: it.platform.slice(0, 2).toUpperCase(), color: C.muted };
        const on = i === (acc?.feedSel ?? 0);
        return (
          <Pressable key={it.id} onPress={() => acc?.openFeed(i)} style={{ flexDirection: 'row', paddingVertical: 12, paddingLeft: on ? 14 : 0, borderTopWidth: 1.5, borderTopColor: C.line, borderLeftWidth: on ? 4 : 0, borderLeftColor: C.accent }}>
            <View style={{ width: 44 }}>
              <HText mono style={{ fontSize: T.tiny, color: on ? C.accent : C.muted }}>{String(i + 1).padStart(2, '0')}</HText>
              <HText mono style={{ fontSize: 16, color: C.muted, marginTop: 6 }}>{pm.short}</HText>
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                {statusOf(it) === 'not_watched' ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent, marginRight: 8 }} /> : null}
                <HText numberOfLines={1} style={{ flex: 1, fontSize: 22, fontWeight: '600' }}>{it.who}</HText>
                {it.video ? <HText mono style={{ fontSize: 16, color: C.muted, marginLeft: 8 }}>VIDEO</HText> : null}
                <StatusBadge post={it} />
                <HText mono style={{ fontSize: 16, color: C.muted, marginLeft: 8 }}>{ago(it.publishedAt)}</HText>
              </View>
              <HText numberOfLines={on ? 1 : 2} style={{ fontSize: 20, lineHeight: 27, marginTop: 2 }}>{it.summary || it.title}</HText>
              {on ? <StatusButtons post={it} index={i} /> : null}
            </View>
          </Pressable>
        );
      }) : <PanelNote text={t.feedsEmpty} />}
      {n > PAGE ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}>
          <PageBtn label="▲" delta={-1} off={start === 0} />
          <HText mono style={{ fontSize: 16, color: C.muted }}>{t.feedsPage(start + 1, Math.min(n, start + PAGE), n)}</HText>
          <PageBtn label="▼" delta={1} off={start + PAGE >= n} />
        </View>
      ) : null}
    </>
  );
  }
  return <SidePanel tab="My Feeds" footer={acc?.playing ? t.playerHint : t.feedsHint}>{body}</SidePanel>;
}

const MAILS = [
  ['Air Canada', 'Your trip to Lisbon: check-in open', '7:40 PM', C.text],
  ['Mom', 'Dinner Sunday?', '6:12 PM', C.text],
  ['Rork', 'Your build finished', '3:05 PM', C.text],
  ['Bank', 'Statement ready', '1:30 PM', C.text],
];

/** Gmail inbox, connected with a Google app password. Syncs with Apple Mail. */
export function MailPanel({ height = 470 }: { height?: number }) {
  return (
    <SidePanel tab="Mail" height={height}>
      <Label>GMAIL · INBOX · 4 UNREAD</Label>
      {MAILS.map(([n, s, t, c], i) => (
        <View key={i} style={{ paddingVertical: 10, borderTopWidth: 1.5, borderTopColor: C.line, marginTop: i ? 0 : 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <HText style={{ fontSize: 22, fontWeight: '600', color: c as string }}>{n}</HText>
            <HText mono style={{ fontSize: 16, color: C.muted }}>{t}</HText>
          </View>
          <HText style={{ fontSize: 20 }}>{s}</HText>
        </View>
      ))}
    </SidePanel>
  );
}

/** Opened email with voice reply and confirmation. */
export function MailReadPanel({ height = 470 }: { height?: number }) {
  return (
    <SidePanel tab="Mail" height={height} footer="“send it” · “change it” · “cancel”">
      <Label>From Mom</Label>
      <HText style={{ fontSize: 26, fontWeight: '600', marginTop: 4 }}>Dinner Sunday?</HText>
      <HText style={{ fontSize: 21, lineHeight: 30, marginTop: 8 }}>Hi! Are you free for dinner Sunday at 6? Dad is making lasagna.</HText>
      <Divider />
      <Label color={C.accent}>YOUR REPLY · READY TO SEND?</Label>
      <HText style={{ fontSize: 24, fontWeight: '500', marginTop: 6 }}>“Sounds good, see you Sunday!”</HText>
    </SidePanel>
  );
}

/** Web page in reader mode: text only, so a white website doesn't block the view. */
export function BrowserPanel({ height = 490 }: { height?: number }) {
  return (
    <SidePanel height={height} footer="“scroll” · “read it to me” · “full page” (only when stopped)">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
        <Label>Browser · reader view</Label>
        <HText mono style={{ fontSize: 16, color: C.muted }}>weather.gc.ca</HText>
      </View>
      <HText style={{ fontSize: 28, fontWeight: '600', marginTop: 6 }}>7-day forecast</HText>
      <HText style={{ fontSize: 20, lineHeight: 30, marginTop: 6 }}>Sat: Cloudy, high 3, low −6{'\n'}Sun: Light snow, 2 to 4 cm, high −1{'\n'}Mon: Sunny, high −4</HText>
    </SidePanel>
  );
}

/** Ask AI: your spoken question and the AI's short answer (with where it came from). */
export function AskAIPanel() {
  const { t } = useSettings();
  const { state } = useAsk();
  const errText: Record<AskError, string> = { signin: t.askSignIn, 'not-allowed': t.askNotAllowed, busy: t.askBusy, offline: t.askOffline, failed: t.askFailed };

  let body: React.ReactNode;
  if (state.status === 'idle') body = <PanelNote text={t.askIdle} />;
  else if (state.status === 'thinking') body = <PanelNote text={t.askThinking} color={C.text} />;
  else if (state.status === 'error') body = <PanelNote text={errText[state.error ?? 'failed']} color={state.error === 'signin' ? C.accent : C.alert} />;
  else if (state.refused) body = <PanelNote text={t.askRefused} />;
  else {
    // Numbered lines ("1. Name - detail") are drawn like a list: name bold, detail in the quieter colour.
    const lines = (state.answer ?? '').split(/\n+/).map(l => l.trim()).filter(Boolean);
    body = (
      <View style={{ marginTop: 20 }}>
        {lines.map((l, i) => {
          const m = /^(\d+[.)]\s*)(.+?)(?:\s+[-–—:]\s+(.+))?$/.exec(l);
          if (!m) return <HText key={i} style={{ fontSize: 24, lineHeight: 34, marginTop: i ? 12 : 0 }}>{l}</HText>;
          return (
            <View key={i} style={{ marginTop: 14 }}>
              <HText style={{ fontSize: 24, fontWeight: '600' }}>{m[1] + m[2]}</HText>
              {m[3] ? <HText style={{ fontSize: 22, lineHeight: 30, color: C.muted }}>{m[3]}</HText> : null}
            </View>
          );
        })}
        {state.sources?.length ? (
          <View style={{ marginTop: 22 }}>
            <Label>{t.askSources}</Label>
            {state.sources.map(src => (
              <HText key={src.url} mono numberOfLines={1} style={{ fontSize: 16, color: C.muted, marginTop: 4 }}>{src.title}</HText>
            ))}
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <SidePanel footer={t.askHint}>
      <Label color={C.accent}>Ask AI</Label>
      {state.question ? (
        <View style={{ marginTop: 14, paddingLeft: 18, borderLeftWidth: 4, borderLeftColor: C.accent }}>
          <HText numberOfLines={3} style={{ fontSize: 30, fontWeight: '500', lineHeight: 38 }}>{state.question}</HText>
        </View>
      ) : null}
      {body}
    </SidePanel>
  );
}

/** YouTube in a corner box. Real app: YouTube's official embedded player (its own buttons). */
export function VideoCorner({ mini = false }: { mini?: boolean }) {
  const w = mini ? 240 : 576, h = mini ? 135 : 324;
  return (
    <View style={{ width: w + 8 }}>
      <View style={{ borderWidth: 1.5, borderColor: C.rule, overflow: 'hidden' }}>
        <Svg width={w} height={h} viewBox="0 0 576 324">
          <Defs><LinearGradient id="vs" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#ff9a5a" /><Stop offset=".55" stopColor="#ffd27a" /><Stop offset="1" stopColor="#3a6aa0" /></LinearGradient></Defs>
          <Rect width={576} height={324} fill="url(#vs)" /><Circle cx={380} cy={150} r={46} fill="#fff3c4" />
          <Path d="M0 230 L120 140 L210 210 L320 120 L460 220 L576 170 L576 324 L0 324z" fill="#2c3e66" />
          <Path d="M0 270 L150 210 L300 260 L450 215 L576 250 L576 324 L0 324z" fill="#1d2b4a" />
          <Rect x={0} y={300} width={576} height={24} fill="#000" opacity={0.55} /><Rect x={14} y={310} width={210} height={5} rx={2} fill="#ff4d4d" /><Rect x={224} y={310} width={338} height={5} rx={2} fill="#bbb" />
        </Svg>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
        <HText style={{ fontSize: mini ? 18 : 21, fontWeight: '600' }}>{mini ? 'YouTube · 3:12' : 'YouTube · Sunset timelapse 4K'}</HText>
        {!mini && <HText mono style={{ fontSize: T.tiny, color: C.muted }}>3:12 / 8:40</HText>}
      </View>
      {!mini && <SayHint style={{ marginTop: 6, fontSize: 19 }}>“pause” · “minimize video” · “listen only” · “close video”</SayHint>}
    </View>
  );
}
