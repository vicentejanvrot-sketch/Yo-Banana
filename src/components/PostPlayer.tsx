import React from 'react';
import { View, Image } from 'react-native';
import { C, T } from '../theme';
import { HText } from './Primitives';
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

function sourceFor(p: FeedPost): Source | null {
  if (p.videoId) {
    const q = 'playsinline=1&autoplay=1&rel=0&modestbranding=1&fs=0&iv_load_policy=3';
    // YouTube checks the Referer before it allows embedded playback.
    return { uri: `https://www.youtube.com/embed/${p.videoId}?${q}`, headers: { Referer: 'https://myfeeds.app/' } };
  }
  const url = p.url ?? '';
  const ig = /instagram\.com\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/.exec(url);
  if (ig) return { uri: `https://www.instagram.com/${ig[1] === 'reels' ? 'reel' : ig[1]}/${ig[2]}/embed/captioned/` };
  if (p.videoUrl) {
    const esc = p.videoUrl.replace(/"/g, '&quot;');
    return { html: `<html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#000"><video src="${esc}" autoplay playsinline controls style="width:100%;height:100vh;object-fit:contain"></video></body></html>` };
  }
  const x = /(?:twitter|x)\.com\/[^/]+\/status\/(\d+)/.exec(url);
  if (x) return { uri: `https://platform.twitter.com/embed/Tweet.html?id=${x[1]}&theme=dark&dnt=true` };
  const yt = /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/.exec(url);
  if (yt) return { uri: `https://www.youtube.com/embed/${yt[1]}?playsinline=1&autoplay=1&rel=0`, headers: { Referer: 'https://myfeeds.app/' } };
  return null;
}

/** Only web pages may load inside the player; app links (instagram://, youtube://…) are dropped. */
const stayInside = (req: { url: string }) => /^(https?:|about:|data:|blob:)/.test(req.url);

export function PostPlayer({ post, height, noViewer }: { post: FeedPost; height: number; noViewer: string }) {
  const src = sourceFor(post);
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
