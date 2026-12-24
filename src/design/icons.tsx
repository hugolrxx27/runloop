import type { ReactNode } from 'react';
const P: Record<string, ReactNode> = {
  home: <path d="M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z" />,
  list: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16" /></>,
  chat: <path d="M5 5.500h14v10.500h-7.500L7 19.800V16H5z" />,
  user: <><circle cx="12" cy="8.500" r="3.500" /><path d="M5 19.500c.8-3.600 3.500-5.500 7-5.500s6.200 1.900 7 5.500" /></>,
  back: <path d="m14.5 5-7 7 7 7" />,
  next: <path d="m9.500 5 7 7-7 7" />,
  refresh: <><path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4" /><path d="M19.5 3.5v4h-4" /></>,
  pin: <><path d="M12 21s7-6 7-11.2A7 7 0 0 0 5 9.800C5 15 12 21 12 21z" /><circle cx="12" cy="9.800" r="2.400" /></>,
  star: <path d="m12 4 2.500 5.100 5.500.8-4 3.900 1 5.500-5-2.600-5 2.600 1-5.500-4-3.900 5.500-.8z" />,
  trash: <path d="M5 7h14M10 7V4.500h4V7M7 7l.8 12.500h8.400L17 7M10.500 10.500v5.500M13.500 10.500v5.500" />,
  play: <path d="M8 5.500v13l10.500-6.500z" />,
  pause: <path d="M8.500 5.500v13M15.500 5.500v13" />,
  lock: <><rect x="5.500" y="11" width="13" height="9" rx="2" /><path d="M8.500 11V8a3.500 3.500 0 0 1 7 0v3" /></>,
  digits: <path d="M5 19v-6M12 19V5M19 19v-9" />,
  file: <><path d="M12 4v11M7.500 11 12 15.500 16.500 11" /><path d="M5 19.500h14" /></>,
  share: <><path d="M12 15V4M8 7.500 12 3.500l4 4" /><path d="M7 11H5.500v9h13v-9H17" /></>,
  map: <path d="m9 5-5 2v12l5-2 6 2 5-2V5l-5 2zM9 5v12M15 7v12" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  sound: <><path d="M5 9.500v5h3l4 3.500V6L8 9.500z" /><path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.700 7.700 0 0 1 0 11" /></>,
  mute: <><path d="M5 9.500v5h3l4 3.500V6L8 9.500z" /><path d="m16 10 4 4M20 10l-4 4" /></>,
  center: <><circle cx="12" cy="12" r="3" /><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /></>,
  expand: <path d="M14 5h5v5M19 5l-6 6M10 19H5v-5M5 19l6-6" />,
  shrink: <path d="M19 10h-5V5M14 10l6-6M5 14h5v5M10 14l-6 6" />,
  swap: <path d="M7 8h11l-3-3M17 16H6l3 3" />,
  shoe: <><circle cx="15" cy="5" r="2" /><path d="m4 13.500 3.500-4 4-1 2.500 4 4 .500M11.500 8.500 9.500 14l4 2.500-.500 4.500M9.500 14 8 17.500 4 18.500" /></>,
  big: <path d="M4.500 9 8 6v12M13 9.500a3.300 3.300 0 0 1 6.500 0c0 3.200-6.500 4.700-6.500 8.500h6.500" />,
  up: <path d="M12 20V5M6 11l6-6 6 6" />,
  flag: <path d="M6 21V4h11l-2.500 4L17 12H6" />,
  uturn: <path d="M17 20V9.500a4.500 4.500 0 0 0-9 0V16M4.500 12.500 8 16l3.500-3.500" />,
};
export type IconName = keyof typeof P;
export const Icon = ({ name, size = 24, rotate }: { name: string; size?: number; rotate?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={rotate ? { transform: `rotate(${rotate}deg)` } : undefined}>{P[name]}</svg>
);
