import React from 'react';
import { View, Image } from 'react-native';
import { C, T } from '../theme';
import { HText } from './Primitives';
import { linkExpired } from '../accounts/Accounts';
import type { FeedPost } from '../accounts/Accounts';

/**
 * Plays a My Feeds post inside the panel, the way websites embed posts:
 * YouTube's embed player, Instagram's and X's embed pages, or the post's own
 * video file. Links that would jump to another app are blocked, so the
 * glasses view never gets taken over.
 */

// The web viewer is a native add-on: an older app build without it shows the text instead.
let WebView: any = null;
try { WebView = require('react-native-webview').WebView; } catch { WebView = null; }

type Source = { uri: string; headers?: Record<string, string> } | { html: string; baseUrl?: string };

function sourceFor(p: FeedPost, noFile = false): Source | null {
  if (p.videoId) {
    const q = 'playsinline=1&autoplay=1&rel=0&modestbranding=1&fs=0&iv_load_policy=3';
    // YouTube checks the Referer before it allows embedded playback.
    return { uri: `https://www.youtube.com/embed/${p.videoId}?${q}`, headers: { Referer: 'https://myfeeds.app/' } };
  }
  // The post's own video file first: it plays right here, with sound. If it fails, the embed below is used.
  if (p.videoUrl && !noFile) {
    const esc = p.videoUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const poster = p.image ? ` poster="${p.image.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"` : '';
    return { html: `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#000"><video id="v" src="${esc}"${poster} autoplay playsinline controls style="width:100%;height:100vh;object-fit:contain"></video><script>var v=document.getElementById('v');v.addEventListener('error',function(){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage('video-failed')});var p=v.play();if(p&&p.catch)p.catch(function(){v.muted=true;v.play();});</script></body></html>` };
  }
  const url = p.url ?? '';
  const ig = /instagram\.com\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/.exec(url);
  if (ig) return { uri: `https://www.instagram.com/${ig[1] === 'reels' ? 'reel' : ig[1]}/${ig[2]}/embed/captioned/` };
  const x = /(?:twitter|x)\.com\/[^/]+\/status\/(\d+)/.exec(url);
  if (x) return { uri: `https://platform.twitter.com/embed/Tweet.html?id=${x[1]}&theme=dark&dnt=true` };
  const yt = /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(url);
  if (yt) return { uri: `https://www.youtube.com/embed/${yt[1]}?playsinline=1&autoplay=1&rel=0`, headers: { Referer: 'https://myfeeds.app/' } };
  return null;
}

/** Only web pages may load inside the player; app links (instagram://, youtube://…) are dropped. */
const stayInside = (req: { url: string }) => /^(https?:|about:|data:|blob:)/.test(req.url);

export function PostPlayer({ post, height, noViewer, freshVideo }: { post: FeedPost; height: number; noViewer: string; freshVideo?: (id: string) => Promise<string | undefined> }) {
  const [fileFailed, setFileFailed] = React.useState(false);
  const [checking, setChecking] = React.useState(false);
  const tried = React.useRef<string | null>(null);
  React.useEffect(() => { setFileFailed(false); }, [post.id]);
  // Expired Instagram link: get a fresh one from My Feeds before playing.
  React.useEffect(() => {
    if (!post.videoUrl || !linkExpired(post.videoUrl) || !freshVideo || tried.current === post.id) return;
    tried.current = post.id;
    setChecking(true);
    freshVideo(post.id).then(u => { if (!u) setFileFailed(true); }).finally(() => setChecking(false));
  }, [post.id, post.videoUrl]);
  const src = checking ? null : sourceFor(post, fileFailed);
  const text = post.body || post.summary || post.title;
  return (
    <View style={{ height }}>
      {src && WebView ? (
        <View style={{ flex: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', borderWidth: 2, borderColor: C.yellow }}>
          <WebView
            key={post.id}
            source={src}
            style={{ flex: 1, backgroundColor: '#000' }}
            originWhitelist={['https://*', 'http://*', 'about:*', 'data:*', 'blob:*']}
            onShouldStartLoadWithRequest={stayInside}
            setSupportMultipleWindows={false}
            allowsInlineMediaPlayback
            mediaPlaybackRequiresUserAction={false}
            allowsFullscreenVideo={false}
            allowsLinkPreview={false}
            onMessage={(e: any) => { if (e?.nativeEvent?.data === 'video-failed') setFileFailed(true); }}
            javaScriptEnabled
            domStorageEnabled
          />
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {post.image ? <Image source={{ uri: post.image }} resizeMode="contain" style={{ width: '100%', height: height * 0.6, borderRadius: 14, backgroundColor: '#000' }} /> : null}
          <HText numberOfLines={post.image ? 6 : 14} style={{ fontSize: 22, lineHeight: 31, marginTop: 14 }}>{text}</HText>
          {!WebView && src ? <HText style={{ fontSize: T.tiny, color: C.cyan, marginTop: 10 }}>{noViewer}</HText> : null}
        </View>
      )}
    </View>
  );
}
