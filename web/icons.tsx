/** Flamingo's UI icons: rounded, chunky strokes in currentColor, so they follow the theme. */
import type { ReactNode } from "react";
type IconProps = { className?: string };

const Svg = ({ className, children }: IconProps & { children: ReactNode }) => (
  <svg
    className={className ?? "ico"}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {children}
  </svg>
);

export const ChatIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 5.5h11a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5H9l-4 3v-3H4A2.5 2.5 0 0 1 1.5 13V8A2.5 2.5 0 0 1 4 5.5z" />
    <path d="M20 9.5h.5A2 2 0 0 1 22.5 11.5v4a2 2 0 0 1-2 2h-.5v2.5l-3-2.5" />
  </Svg>
);

export const TypeIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z" />
    <path d="M13.5 6.5l4 4" />
    <path d="M13 20h7" />
  </Svg>
);

export const MicIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" />
    <path d="M5 11.5a7 7 0 0 0 14 0" />
    <path d="M12 18.5v3" />
  </Svg>
);

export const StopIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="6" y="6" width="12" height="12" rx="3" fill="currentColor" />
  </Svg>
);

export const SlidersIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2.2" />
    <circle cx="9" cy="17" r="2.2" />
  </Svg>
);

export const RestartIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" />
    <path d="M3.5 3.5v5h5" />
  </Svg>
);

export const SpeakerIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
  </Svg>
);

export const TalkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.5c5 0 9 3.4 9 7.6s-4 7.6-9 7.6c-1 0-2-.1-2.9-.4L4.5 20.5l1.2-3.7C4.1 15.4 3 13.4 3 11.1 3 6.9 7 3.5 12 3.5z" />
  </Svg>
);

export const ProgressIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />
  </Svg>
);

export const SkipIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 5.5l9 6.5-9 6.5z" />
    <path d="M18.5 5.5v13" />
  </Svg>
);

/** A cartoon pointing hand that "taps" Flamingo when nobody has touched anything for a while. */
export const TapHand = ({ className }: IconProps) => {
  // Finger, palm and thumb as one silhouette: drawn once fat in pink (the outline), then in white on
  // top, so the outline only shows around the outside and never inside the hand.
  const shape = (
    <>
      <rect x="16" y="8" width="12" height="34" rx="6" />
      <path d="M12 36c0-5 3-8 8-8h18c6 0 10 4 10 10v10c0 10-7 18-17 18h-2c-9 0-17-7-17-16z" />
      <ellipse cx="9" cy="44" rx="5.5" ry="8" transform="rotate(-25 9 44)" />
    </>
  );
  return (
    <svg className={className} viewBox="-3 -3 62 78" aria-hidden>
      <circle className="tap-ring" cx="22" cy="8" r="7" fill="none" stroke="#fff" strokeWidth="2.5" />
      <g fill="#c9457a" stroke="#c9457a" strokeWidth="5" strokeLinejoin="round">{shape}</g>
      <g fill="#fff">{shape}</g>
    </svg>
  );
};
