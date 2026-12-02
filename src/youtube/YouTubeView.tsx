import React from 'react';
import { View, Pressable, Platform } from 'react-native';
import { C, T } from '../theme';
import { HText, Panel, SayHint } from '../components/Primitives';
import { Icon } from '../components/Icon';
import { useSettings } from '../settings/Settings';
import { useYouTube } from './YouTube';

// The web viewer is a native add-on: an older app build without it shows a note instead.
let WebView: any = null;
try { if (Platform.OS !== 'web') WebView = require('react-native-webview').WebView; } catch { WebView = null; }

/** Only web pages may load inside the box; links that would open the YouTube app are dropped. */
const stayInside = (req: { url: string }) => /^(https?:|about:|data:|blob:)/.test(req.url);

const EMBED_Q = 'playsinline=1&autoplay=1&rel=0&modestbranding=1&fs=0&iv_load_policy=3';

/**
 * Runs inside the YouTube page. It tells Yo Banana when the embedded player
 * refuses a video (some music videos only play on YouTube itself) and when a
 * video ends (so the next result starts), hides YouTube's top bar in the small
 * box, and on a results page opens the first video by itself.
 */
function pageScript(opts: { pickFirst: boolean; hideBar: boolean }) {
  return `(function(){
  var post=function(m){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(m)};
  ${opts.hideBar ? `var st=document.createElement('style');st.textContent='ytm-mobile-topbar-renderer,#header-bar,ytm-pivot-bar-renderer{display:none!important}body,#app{padding-top:0!important;margin-top:0!important}';(document.head||document.documentElement).appendChild(st);` : ''}
  var tries=0;var t=setInterval(function(){
    tries++;
    var err=document.querySelector('.ytp-error,.ytp-embed-error');
    if(err&&err.offsetParent!==null){clearInterval(t);post('embed-failed');return;}
    var v=document.querySelector('video');
    if(v&&!v.__yb){v.__yb=1;v.setAttribute('playsinline','');v.addEventListener('ended',function(){post('ended')});var p=v.play();if(p&&p.catch)p.catch(function(){});}
    ${opts.pickFirst ? `var a=document.querySelector('ytm-video-with-context-renderer a[href*="/watch?v="],ytm-compact-video-renderer a[href*="/watch?v="],a[href^="/watch?v="]');if(a&&!window.__ybPicked){window.__ybPicked=1;location.href=a.href;}` : ''}
    if(tries>40)clearInterval(t);
  },500);
})();true;`;
}

/** The video box: small in the corner, or big in the middle ("bigger" / "smaller"). */
export function YouTubeBox() {
  const yt = useYouTube();
  const { t } = useSettings();
  const ref = React.useRef<any>(null);
  React.useEffect(() => {
    if (!yt) return;
    yt.register({ run: js => ref.current?.injectJavaScript(js) });
    return () => yt.register(null);
  }, []);
  if (!yt) return null;
  const s = yt.state;
  const big = s.big;
  const w = big ? 1280 : 640, h = big ? 720 : 360;
  const video = s.mode === 'video' ? s.results[s.index] : undefined;
  const source = video && !s.url
    ? { uri: `https://www.youtube.com/embed/${video.id}?${EMBED_Q}`, headers: { Referer: 'https://myfeeds.app/' } }
    : s.url ? { uri: s.url } : null;
  const caption = s.title || '';
  const where = video && s.results.length > 1 ? ` · ${s.index + 1}/${s.results.length}` : '';

  return (
    // Claims the touch, so tapping the video doesn't also flip to the next screen.
    <View onStartShouldSetResponder={() => true} style={{ width: w + 6 }}>
      <View style={{ width: w + 6, height: h + 6, borderWidth: 3, borderColor: C.red, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000' }}>
        {WebView && source ? (
          <WebView
            ref={ref}
            key={s.nonce}
            source={source}
            style={{ flex: 1, backgroundColor: '#000' }}
            originWhitelist={['https://*', 'http://*', 'about:*', 'data:*', 'blob:*']}
            onShouldStartLoadWithRequest={stayInside}
            setSupportMultipleWindows={false}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo={false}
            allowsLinkPreview={false}
            sharedCookiesEnabled
            injectedJavaScript={pageScript({ pickFirst: !!s.pickFirst, hideBar: s.mode === 'video' && !big })}
            onNavigationStateChange={(nav: any) => {
              const title = String(nav?.title ?? '').replace(/\s*-\s*YouTube\s*$/, '').trim();
              if (s.mode === 'browse' && title && !/^(youtube|m\.youtube\.com|https?:)/i.test(title)) yt.setTitle(title);
            }}
            onMessage={(e: any) => {
              const m = e?.nativeEvent?.data;
              if (m === 'embed-failed') yt.embedFailed();
              if (m === 'ended') yt.move(1);
            }}
            javaScriptEnabled
            domStorageEnabled
          />
        ) : (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <HText style={{ fontSize: 22, color: C.cyan, textAlign: 'center' }}>{t.ytNoViewer}</HText>
          </View>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
        <HText numberOfLines={1} style={{ flex: 1, fontSize: 21, color: C.red, fontWeight: '700' }}>{caption ? `YouTube · ${caption}` : 'YouTube'}{where}</HText>
      </View>
      <SayHint style={{ marginTop: 6, fontSize: 19 }}>{t.ytHint}</SayHint>
    </View>
  );
}

/** Before anything is playing: how to start, plus a button to open YouTube's home page in the box. */
export function YouTubeIdle() {
  const yt = useYouTube();
  const { t } = useSettings();
  return (
    <Panel color={C.red} style={{ width: 640, alignItems: 'flex-start' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Icon name="play" color={C.red} size={44} />
        <HText style={{ fontSize: 30, fontWeight: '800', color: C.red, marginLeft: 14 }}>{t.ytIdleTitle}</HText>
      </View>
      <SayHint style={{ marginTop: 14, fontSize: 24 }}>{t.ytIdleHint}</SayHint>
      <Pressable onPress={() => yt?.openHome()} hitSlop={8} style={{ marginTop: 18, paddingVertical: 10, paddingHorizontal: 22, borderRadius: 22, borderWidth: 2.5, borderColor: C.red }}>
        <HText style={{ fontSize: T.small, color: C.red, fontWeight: '700' }}>{t.ytOpenButton}</HText>
      </Pressable>
    </Panel>
  );
}
