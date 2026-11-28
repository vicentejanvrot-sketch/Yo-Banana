import React from 'react';
import Svg, { Path, Rect, Circle, Ellipse } from 'react-native-svg';

export type IconName = 'music'|'play'|'film'|'mail'|'globe'|'plane'|'feed'|'spark'|'phone'|'chat'|'mic'|'cloud'|'camera'|'pause'|'skip'|'warn'|'link'|'sun'|'moon'|'rain'|'snow'|'storm'|'fog';

export function Icon({ name, color, size = 48 }: { name: IconName; color: string; size?: number }) {
  const s = { stroke: color, strokeWidth: 3.5, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const g: Record<IconName, React.ReactNode> = {
    music: <><Path d="M22 40V14l22-5v26" {...s}/><Circle cx={17} cy={40} r={6} {...s}/><Circle cx={39} cy={36} r={6} {...s}/></>,
    play: <><Rect x={6} y={12} width={44} height={32} rx={9} {...s}/><Path d="M24 21l11 7-11 7z" fill={color}/></>,
    film: <><Rect x={8} y={10} width={40} height={36} rx={5} {...s}/><Path d="M8 20h40M8 36h40M18 10v10M28 10v10M38 10v10M18 36v10M28 36v10M38 36v10" {...s} strokeWidth={3}/></>,
    mail: <><Rect x={7} y={13} width={42} height={30} rx={5} {...s}/><Path d="M8 15l20 15 20-15" {...s}/></>,
    globe: <><Circle cx={28} cy={28} r={19} {...s}/><Ellipse cx={28} cy={28} rx={8} ry={19} {...s} strokeWidth={3}/><Path d="M9 28h38M12 18h32M12 38h32" {...s} strokeWidth={2.5}/></>,
    plane: <Path d="M28 6c3 0 4 3 4 6v10l16 9v5l-16-4v9l5 4v4l-9-2-9 2v-4l5-4v-9L8 36v-5l16-9V12c0-3 1-6 4-6z" {...s} strokeWidth={3}/>,
    feed: <><Rect x={9} y={9} width={38} height={38} rx={8} {...s}/><Path d="M17 20h22M17 28h22M17 36h14" {...s}/></>,
    spark: <><Path d="M28 6l5 15 15 5-15 5-5 15-5-15-15-5 15-5z" {...s}/><Circle cx={45} cy={45} r={3} fill={color}/></>,
    phone: <Path d="M14 8h8l4 11-6 4c3 6 7 10 13 13l4-6 11 4v8c0 3-2 5-5 5C25 47 9 31 9 13c0-3 2-5 5-5z" {...s}/>,
    chat: <Path d="M28 8c11 0 20 8 20 18s-9 18-20 18c-3 0-6-1-9-2l-10 4 3-9c-2-3-4-7-4-11 0-10 9-18 20-18z" {...s}/>,
    mic: <><Rect x={20} y={6} width={16} height={28} rx={8} {...s}/><Path d="M12 26c0 9 7 16 16 16s16-7 16-16M28 42v8" {...s}/></>,
    cloud: <Path d="M16 42h26a10 10 0 0 0 0-20 14 14 0 0 0-27 3 8.5 8.5 0 0 0 1 17z" {...s}/>,
    camera: <><Rect x={8} y={14} width={40} height={30} rx={9} {...s}/><Circle cx={28} cy={29} r={8} {...s}/><Circle cx={40} cy={21} r={2} fill={color}/></>,
    pause: <Path d="M20 14v28M36 14v28" {...s} strokeWidth={5}/>,
    skip: <><Path d="M14 14l20 14-20 14z" {...s}/><Path d="M42 14v28" {...s}/></>,
    warn: <><Path d="M28 8l22 38H6z" {...s}/><Path d="M28 22v12" {...s}/><Circle cx={28} cy={40} r={2} fill={color}/></>,
    sun: <><Circle cx={28} cy={28} r={9} {...s}/><Path d="M28 6v6M28 44v6M6 28h6M44 28h6M12 12l4 4M40 40l4 4M12 44l4-4M40 16l4-4" {...s}/></>,
    moon: <Path d="M38 40a16 16 0 0 1-14-28 17 17 0 1 0 22 22 16 16 0 0 1-8 6z" {...s}/>,
    rain: <><Path d="M16 34h26a9 9 0 0 0 0-18 13 13 0 0 0-25 3 7.5 7.5 0 0 0-1 15z" {...s}/><Path d="M20 40l-3 7M30 40l-3 7M40 40l-3 7" {...s}/></>,
    snow: <><Path d="M16 32h26a9 9 0 0 0 0-18 13 13 0 0 0-25 3 7.5 7.5 0 0 0-1 15z" {...s}/><Circle cx={20} cy={42} r={2} fill={color}/><Circle cx={29} cy={46} r={2} fill={color}/><Circle cx={38} cy={42} r={2} fill={color}/></>,
    storm: <><Path d="M16 32h26a9 9 0 0 0 0-18 13 13 0 0 0-25 3 7.5 7.5 0 0 0-1 15z" {...s}/><Path d="M30 34l-6 9h8l-5 8" {...s}/></>,
    fog: <Path d="M10 22h36M14 30h32M10 38h36" {...s}/>,
    link: <Path d="M24 32l8-8M20 26l-5 5a7 7 0 0 0 10 10l5-5M36 30l5-5a7 7 0 0 0-10-10l-5 5" {...s}/>,
  };
  return <Svg width={size} height={size} viewBox="0 0 56 56">{g[name]}</Svg>;
}
