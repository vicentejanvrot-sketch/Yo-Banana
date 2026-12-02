import React from 'react';
import { View, Pressable, TextInput, ScrollView, Keyboard, useWindowDimensions } from 'react-native';
import { useAccounts, AppId } from '../accounts/Accounts';
import { C, T, font, family } from '../theme';
import { HText, Panel, Label, SayHint } from '../components/Primitives';
import { LANGS, speechLocale } from '../i18n';
import { useSettings, DEFAULT_WAKE } from './Settings';
import { TRAINING, findWake, parseCommand, tidy, tidyPhrase, aliasCore, CommandId } from '../voice/commands';

/**
 * Settings, shown on the phone screen (and mirrored to the glasses):
 * language, wake phrase, and "Teach Yo Banana" voice training.
 * Voice listening is paused while this screen is open.
 */

let SR: any = null;
try { SR = require('expo-speech-recognition'); } catch { SR = null; }

/** Square-cornered button. Selected = filled with the accent; `color` only for the rare red "remove" kind. */
function Button({ label, onPress, color = C.text, selected = false, primary = false, style }: { label: string; onPress: () => void; color?: string; selected?: boolean; primary?: boolean; style?: any }) {
  const fill = selected || primary;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{
      borderWidth: 1.5, borderColor: fill ? C.accent : color === C.text ? C.rule : color, borderRadius: 4, paddingVertical: 14, paddingHorizontal: 24,
      backgroundColor: fill ? C.accent : pressed ? 'rgba(242,238,227,0.12)' : 'transparent',
    }, style]}>
      <HText style={{ fontSize: 26, fontWeight: fill ? '600' : '500', color: fill ? C.bg : color }}>{label}</HText>
    </Pressable>
  );
}

export function SettingsScreen({ onClose }: { onClose: () => void }) {
  const { settings, t, update } = useSettings();
  const [training, setTraining] = React.useState(false);
  const [wakeDraft, setWakeDraft] = React.useState(settings.wake);
  React.useEffect(() => setWakeDraft(settings.wake), [settings.wake]);

  const learnedCount = Object.values(settings.aliases).reduce((n, l) => n + l.length, 0);
  const saveWake = () => {
    const w = tidyPhrase(wakeDraft);
    if (w === settings.wake) return;
    if (tidy(w).split(' ').filter(Boolean).length >= 2) update({ wake: w, aliases: { ...settings.aliases, wake: [] } });
    else setWakeDraft(settings.wake);
  };
  const close = () => { saveWake(); update({ setupDone: true }); onClose(); };

  const lift = useKeyboardLift();
  if (training) return <Teach onDone={() => setTraining(false)} />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 70, transform: [{ translateY: -lift }] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <HText style={{ fontSize: 56, fontWeight: '600' }}>{t.settings}</HText>
        <Button label={t.done} onPress={close} primary />
      </View>
      <ScrollView style={{ marginTop: 30 }} contentContainerStyle={{ flexDirection: 'row' }}>
        <View style={{ flex: 1, marginRight: 40 }}>
          <Panel>
            <Label>{t.language.toUpperCase()}</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 16 }}>
              {LANGS.map(l => (
                <Button key={l.id} label={l.name} selected={settings.lang === l.id}
                  onPress={() => update({ lang: l.id })} style={{ marginRight: 16, marginBottom: 16 }} />
              ))}
            </View>
          </Panel>
          <Panel style={{ marginTop: 40 }}>
            <Label>{t.wakePhrase.toUpperCase()}</Label>
            <TextInput
              value={wakeDraft}
              onChangeText={setWakeDraft}
              onEndEditing={saveWake}
              onSubmitEditing={saveWake}
              autoCorrect={false}
              maxLength={40}
              returnKeyType="done"
              style={{ ...family('600'), color: C.text, fontSize: 44, borderBottomWidth: 1.5, borderColor: C.rule, paddingVertical: 10, marginTop: 12 }}
            />
            <HText style={{ marginTop: 14, fontSize: T.body, color: C.muted }}>{t.wakeHelp}</HText>
            {settings.wake !== DEFAULT_WAKE && (
              <Button label={t.useDefault} onPress={() => update({ wake: DEFAULT_WAKE, aliases: { ...settings.aliases, wake: [] } })}
                style={{ marginTop: 18, alignSelf: 'flex-start' }} />
            )}
          </Panel>
        </View>
        <View style={{ flex: 1 }}>
          <Panel>
            <Label>{t.teachTitle.toUpperCase()}</Label>
            <HText style={{ marginTop: 14, fontSize: T.body, lineHeight: 34 }}>{t.teachHelp}</HText>
            <HText mono style={{ marginTop: 14, fontSize: T.tiny, color: C.accent, letterSpacing: 1 }}>{t.trainedCount(learnedCount).toUpperCase()}</HText>
            <Button label={t.teach} onPress={() => { saveWake(); setTraining(true); }} style={{ marginTop: 22, alignSelf: 'flex-start' }} />
            {learnedCount > 0 && (
              <Button label={t.resetTraining} onPress={() => update({ aliases: {} })} color={C.alert} style={{ marginTop: 18, alignSelf: 'flex-start' }} />
            )}
          </Panel>
          <AccountsPanel />
          <SayHint style={{ marginTop: 26, fontSize: T.body }}>{t.openSettingsHint}</SayHint>
          <HText mono style={{ marginTop: 14, fontSize: 16, color: C.muted }}>{versionLabel()}</HText>
        </View>
      </ScrollView>
    </View>
  );
}

/** "Version 0.3.0 · update Nov 28, 4:57 PM": shows which over-the-air update is running. */
function versionLabel() {
  let Updates: any = null;
  try { Updates = require('expo-updates'); } catch {}
  const v = Updates?.runtimeVersion ?? '';
  const at: Date | null = Updates && !Updates.isEmbeddedLaunch ? Updates.createdAt : null;
  const when = at ? at.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'built-in';
  return `Version ${v} · update ${when}`;
}

/**
 * The settings page is drawn on a scaled 1920x1080 canvas, so the phone can't
 * scroll a field into view by itself. When the keyboard opens, slide the page
 * up just enough to keep the field you're typing in (and the one below it) visible.
 */
function useKeyboardLift() {
  const { width, height } = useWindowDimensions();
  const scale = Math.min(width / 1920, height / 1080);
  const [lift, setLift] = React.useState(0);
  React.useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', e => {
      const input: any = (TextInput as any).State?.currentlyFocusedInput?.();
      if (!input?.measureInWindow) return;
      input.measureInWindow((_x: number, y: number, _w: number, h: number) => {
        const below = 150 * scale; // room for the next field and the button
        const over = y + h + below - e.endCoordinates.screenY;
        if (over > 0) setLift(l => l + over / scale);
      });
    });
    const hide = Keyboard.addListener('keyboardWillHide', () => setLift(0));
    const hide2 = Keyboard.addListener('keyboardDidHide', () => setLift(0));
    return () => { show.remove(); hide.remove(); hide2.remove(); };
  }, [scale]);
  return lift;
}

/** Sign in to Travel One and My Feeds with the same email and password as in those apps. */
function AccountsPanel() {
  const { t } = useSettings();
  const acc = useAccounts();
  const [mail, setMail] = React.useState('');
  const [pw, setPw] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<Partial<Record<AppId, string>>>({});
  if (!acc) return null;
  const apps: { id: AppId; name: string }[] = [{ id: 'travel', name: 'Travel One' }, { id: 'feeds', name: 'My Feeds' }];
  const missing = apps.filter(a => !acc.email[a.id]);

  const connect = async () => {
    if (!mail.trim() || !pw) return;
    setBusy(true);
    const next: Partial<Record<AppId, string>> = {};
    for (const a of missing) {
      const e = await acc.signIn(a.id, mail, pw);
      if (e) next[a.id] = e;
    }
    setErr(next);
    setBusy(false);
    if (!Object.keys(next).length) setPw('');
  };

  const input = { ...font, color: C.text, fontSize: 30, borderBottomWidth: 1.5, borderColor: C.rule, paddingVertical: 8, marginTop: 6 };
  return (
    <Panel style={{ marginTop: 40 }}>
      <Label>{t.accounts.toUpperCase()}</Label>
      {apps.map(a => (
        <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
          <View style={{ flex: 1 }}>
            <HText style={{ fontSize: T.body, fontWeight: '600' }}>{a.name}</HText>
            <HText style={{ fontSize: T.small, color: acc.email[a.id] ? C.accent : err[a.id] ? C.alert : C.muted }}>
              {acc.email[a.id] ? t.connectedAs(acc.email[a.id]!) : err[a.id] || t.notConnected}
            </HText>
          </View>
          {acc.email[a.id] ? <Button label={t.disconnect} onPress={() => acc.signOut(a.id)} color={C.alert} /> : null}
        </View>
      ))}
      {missing.length ? (
        <>
          <HText style={{ marginTop: 16, fontSize: T.small, lineHeight: 30, color: C.muted }}>{t.accountsHelp}</HText>
          <TextInput value={mail} onChangeText={setMail} placeholder={t.email} placeholderTextColor="rgba(180,174,159,0.7)"
            autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" style={input} />
          <TextInput value={pw} onChangeText={setPw} placeholder={t.password} placeholderTextColor="rgba(180,174,159,0.7)"
            secureTextEntry textContentType="password" autoComplete="password" onSubmitEditing={connect} returnKeyType="go" style={input} />
          <Button label={busy ? t.connecting : t.connect} onPress={connect} primary style={{ marginTop: 18, alignSelf: 'flex-start' }} />
        </>
      ) : null}
    </Panel>
  );
}

type Step = { key: CommandId | 'wake'; say: string; tries: number };
type TryResult = { heard: string; kind: 'learned' | 'known' | 'nothing' };

/** Walks through each phrase, listens, and saves how the phone heard it when that differs from what we expect. */
function Teach({ onDone }: { onDone: () => void }) {
  const { settings, t, addAlias } = useSettings();
  const steps: Step[] = React.useMemo(() => [
    { key: 'wake', say: settings.wake, tries: 3 },
    ...TRAINING[settings.lang].map(s => ({ key: s.id, say: s.say, tries: 2 })),
  ], [settings.lang, settings.wake]);

  const [stepIdx, setStepIdx] = React.useState(0);
  const [tryIdx, setTryIdx] = React.useState(0);
  const [listening, setListening] = React.useState(false);
  const [live, setLive] = React.useState('');
  const [result, setResult] = React.useState<TryResult | null>(null);
  const [denied, setDenied] = React.useState(false);
  const finished = stepIdx >= steps.length;

  // Latest values for the event listeners.
  const ref = React.useRef({ steps, stepIdx, settings, t });
  ref.current = { steps, stepIdx, settings, t };
  const transcript = React.useRef('');
  const handled = React.useRef(false);
  // True between asking for a new session and it starting: events then belong to the previous session.
  const waitingStart = React.useRef(false);

  const judge = React.useCallback((text: string) => {
    if (handled.current) return;
    handled.current = true;
    setListening(false);
    const { steps: st, stepIdx: si, settings: s, t: tr } = ref.current;
    const step = st[si];
    const heard = tidy(text);
    if (!step || !heard) { setResult({ heard: '', kind: 'nothing' }); return; }
    let known: boolean;
    if (step.key === 'wake') known = findWake(text, s.wake, s.aliases) >= 0;
    else {
      const target = TRAINING[s.lang].find(x => x.id === step.key);
      const want = target && parseCommand(target.say, s.lang, tr, {});
      const got = parseCommand(text, s.lang, tr, s.aliases);
      known = !!want && !!got && got.screen === want.screen;
    }
    // Only learn phrases with something specific in them ("open" alone would catch other commands).
    const useful = step.key === 'wake' ? heard : aliasCore(heard);
    if (!known && useful && heard.length <= 40) addAlias(step.key, heard);
    setResult({ heard: text.trim(), kind: known ? 'known' : 'learned' });
  }, [addAlias]);

  React.useEffect(() => {
    if (!SR) return;
    const M = SR.ExpoSpeechRecognitionModule;
    const subs = [
      M.addListener('start', () => { waitingStart.current = false; }),
      M.addListener('result', (e: any) => {
        if (waitingStart.current) return;
        const text: string = e?.results?.[0]?.transcript ?? '';
        transcript.current = text;
        setLive(text);
        if (e?.isFinal) judge(text);
      }),
      M.addListener('end', () => { if (!waitingStart.current) judge(transcript.current); }),
      M.addListener('error', (e: any) => {
        if (e?.error === 'not-allowed') setDenied(true);
        if (!waitingStart.current) judge(transcript.current);
      }),
    ];
    return () => { subs.forEach(s => s?.remove?.()); try { M.abort(); } catch {} };
  }, [judge]);

  const listen = React.useCallback(async () => {
    if (!SR) return;
    const M = SR.ExpoSpeechRecognitionModule;
    const p = await M.requestPermissionsAsync().catch(() => ({ granted: false }));
    if (!p.granted) { setDenied(true); return; }
    transcript.current = '';
    handled.current = false;
    setLive('');
    setResult(null);
    setListening(true);
    waitingStart.current = true;
    const { settings: s, steps: st, stepIdx: si } = ref.current;
    try {
      M.start({
        lang: speechLocale(s.lang),
        interimResults: true,
        continuous: false,
        addsPunctuation: false,
        contextualStrings: st[si] ? [st[si].say] : [],
        iosTaskHint: 'confirmation',
      });
    } catch { waitingStart.current = false; setListening(false); setResult({ heard: '', kind: 'nothing' }); }
  }, []);

  const next = React.useCallback(() => {
    const step = steps[stepIdx];
    if (tryIdx + 1 < (step?.tries ?? 0)) setTryIdx(tryIdx + 1);
    else { setStepIdx(stepIdx + 1); setTryIdx(0); }
    setResult(null);
    setLive('');
  }, [steps, stepIdx, tryIdx]);

  // Start listening by itself for each try; after a good try, move on by itself.
  React.useEffect(() => {
    if (finished || denied) return;
    const tm = setTimeout(listen, 400); // give the previous session a moment to close
    return () => clearTimeout(tm);
  }, [stepIdx, tryIdx, finished, denied, listen]);
  React.useEffect(() => {
    if (!result || result.kind === 'nothing') return;
    const tm = setTimeout(next, 1300);
    return () => clearTimeout(tm);
  }, [result, next]);

  const stop = () => { try { SR?.ExpoSpeechRecognitionModule.abort(); } catch {} onDone(); };
  const step = steps[stepIdx];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, padding: 70 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <HText style={{ fontSize: 56, fontWeight: '600' }}>{t.teachTitle}</HText>
        <Button label={finished ? t.done : t.stop} onPress={stop} primary={finished} color={finished ? C.text : C.alert} />
      </View>
      {denied ? (
        <HText style={{ fontSize: T.h1, marginTop: 80, color: C.accent }}>{t.micDenied}</HText>
      ) : finished ? (
        <HText style={{ fontSize: 48, marginTop: 120, color: C.text, textAlign: 'center' }}>{t.trainDone}</HText>
      ) : (
        <Pressable onPress={() => !listening && listen()} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <HText mono style={{ fontSize: T.small, color: C.muted, letterSpacing: 2 }}>{`${String(stepIdx + 1).padStart(2, '0')} / ${String(steps.length).padStart(2, '0')} · ${t.tryOf(tryIdx + 1, step.tries).toUpperCase()}`}</HText>
          <HText style={{ fontSize: T.h1, marginTop: 24 }}>{t.sayThis}</HText>
          <HText style={{ fontSize: 96, fontWeight: '600', color: C.accent, marginTop: 8, textAlign: 'center' }}>“{step.say}”</HText>
          <View style={{ height: 150, marginTop: 30, alignItems: 'center' }}>
            {listening ? (
              <>
                <HText style={{ fontSize: T.h1, color: C.text }}>{t.speakNow}</HText>
                {live ? <HText style={{ fontSize: 40, marginTop: 12 }}>{live}</HText> : null}
              </>
            ) : result?.kind === 'nothing' ? (
              <HText style={{ fontSize: T.h1, color: C.accent }}>{t.nothingHeard}</HText>
            ) : result ? (
              <>
                <HText style={{ fontSize: 40 }}>{`${t.heard} “${result.heard}”`}</HText>
                <HText style={{ fontSize: T.h1, marginTop: 12, color: C.text }}>{result.kind === 'learned' ? t.learned : t.alreadyKnown}</HText>
              </>
            ) : (
              <HText style={{ fontSize: T.h1, color: C.muted }}>{t.tapToSpeak}</HText>
            )}
          </View>
          <Button label={t.skip} onPress={() => { try { SR?.ExpoSpeechRecognitionModule.abort(); } catch {} handled.current = true; setListening(false); next(); }}
            style={{ marginTop: 20 }} />
        </Pressable>
      )}
    </View>
  );
}
