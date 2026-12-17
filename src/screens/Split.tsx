import React from 'react';
import { View } from 'react-native';
import { HudFrame } from '../components/HudFrame';
import { ClockWeather, CompassStrip } from '../components/Widgets';
import { TravelPanel, FeedsPanel, MailReadPanel, AskAIPanel } from '../components/Panels';
import { PhotosPanel } from '../components/PhotosPanel';
import { YouTubeBox, YouTubeIdle } from '../youtube/YouTubeView';
import { useYouTube } from '../youtube/YouTube';
import type { Pane } from '../voice/commands';

/**
 * Split screen: two things side by side, e.g. YouTube on the left and
 * My Feeds on the right. "put Ask AI on the right" swaps one side.
 * The camera, when chosen, is drawn by the camera layer in its half.
 */
export type SplitPanes = { left: Pane; right: Pane };

export const SPLIT_TOP = 250;
export const HALF = 900;

function PaneView({ pane }: { pane: Pane }) {
  const yt = useYouTube();
  if (pane === 'youtube') {
    return !yt || yt.state.mode === 'idle' ? <YouTubeIdle width={820} /> : <YouTubeBox width={820} />;
  }
  if (pane === 'camera') return null;
  const panel =
    pane === 'feeds' ? <FeedsPanel reading /> :
    pane === 'ask' ? <AskAIPanel /> :
    pane === 'travel' ? <TravelPanel /> :
    pane === 'photos' ? <PhotosPanel /> :
    <MailReadPanel />;
  // Side panels are drawn for the right edge (980 tall): smaller here, so they fit under the clock.
  return <View style={{ transform: [{ scale: 0.78 }], transformOrigin: 'top' } as any}>{panel}</View>;
}

export function SplitView({ panes }: { panes: SplitPanes }) {
  return (
    <HudFrame
      topLeft={<ClockWeather compact />}
      topCenter={<CompassStrip width={500} />}
      overlay={<>
        <View style={{ position: 'absolute', left: 40, top: SPLIT_TOP, width: HALF, alignItems: 'center' }}><PaneView pane={panes.left} /></View>
        <View style={{ position: 'absolute', right: 40, top: SPLIT_TOP, width: HALF, alignItems: 'center' }}><PaneView pane={panes.right} /></View>
      </>}
    />
  );
}
