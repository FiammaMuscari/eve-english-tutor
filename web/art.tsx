import { useId } from "react";

/**
 * Flamingo's cast: simple flat illustrations, drawn as inline SVG so they scale and theme.
 * Used big on the start button and faint in the background of cards and banners.
 */
type ArtProps = { className?: string; title?: string };

/** `inWater`: standing in the orb's lagoon (soft ripple) instead of on a little puddle. */
/** Flamingo's beak, in head coordinates: forward from the face, then down to a pointed hook. */
const BEAK =
  "M98 35 C108 32 118 34 126 40 C132 45 133 56 128 66 C125 72 120 75 117 72 C119 64 119 58 114 55 C109 53 103 55 98 56 Z";
const BEAK_TIP = "M120 26 L148 26 L148 88 L104 88 L111 57 Z";

export function FlamingoArt({ className, title, inWater }: ArtProps & { inWater?: boolean }) {
  const beakClip = `beak-${useId().replace(/:/g, "")}`;
  return (
    <svg className={className} viewBox="0 0 200 220" role={title ? "img" : undefined} aria-hidden={!title} aria-label={title}>
      {inWater ? (
        <>
          <ellipse cx="104" cy="203" rx="26" ry="4.5" fill="none" stroke="#fff" strokeWidth="2.5" opacity=".55" />
          <ellipse cx="104" cy="203" rx="44" ry="7.5" fill="none" stroke="#fff" strokeWidth="2" opacity=".25" />
        </>
      ) : (
        <ellipse cx="100" cy="205" rx="62" ry="9" fill="#9fd8e6" opacity=".55" />
      )}
      {/* cartoon style: soft outlines, chunky shapes */}
      {/* leg */}
      <path d="M104 150 L104 203" stroke="#c9457a" strokeWidth="7" strokeLinecap="round" />
      <path className="fl-leg" d="M104 172 L122 160 L122 178" stroke="#c9457a" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {/* neck + head move together (gentle sway in the orb, see .orb-flamingo in styles.css) */}
      <g className="fl-turn">
      <g className="fl-neck">
      {/* neck: outline stroke under the fill stroke */}
      <path d="M80 118 C60 98 58 70 74 52" stroke="#c9457a" strokeWidth="20" strokeLinecap="round" fill="none" />
      <path d="M80 118 C60 98 58 70 74 52" stroke="#f58fb0" strokeWidth="14" strokeLinecap="round" fill="none" />
      <g className="fl-head">
      <g transform="rotate(-6 84 44)">
        {/* big headphones: Flamingo loves to listen. Back to front: headband, far cup, head, near cup */}
        <path d="M66 46 C60 16 92 8 104 30" stroke="#2a1d22" strokeWidth="8" strokeLinecap="round" fill="none" />
        <path d="M67 40 C64 20 88 12 99 26" stroke="#6b5560" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        {/* far cup: upright, peeking out behind the head */}
        <rect x="96" y="26" width="16" height="24" rx="8" fill="#e0a400" stroke="#2a1d22" strokeWidth="2.5" />
        <rect x="101" y="31" width="7" height="14" rx="3.5" fill="#ffad33" />
        {/* head */}
        <circle cx="84" cy="44" r="21" fill="#f8a1bf" stroke="#c9457a" strokeWidth="3" />
        {/* beak: a real flamingo's, pale at the base, then bent sharply down into a black hooked tip */}
        <defs>
          <clipPath id={beakClip}>
            <path d={BEAK} />
          </clipPath>
          {/* the black tip's area: its outline is dark, the pale part's outline pink like the head */}
          <clipPath id={`${beakClip}-tip`}>
            <path d={BEAK_TIP} />
          </clipPath>
          <linearGradient id={`${beakClip}-pale`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fffaf4" />
            <stop offset="1" stopColor="#ffdde6" />
          </linearGradient>
        </defs>
        <path d={BEAK} fill={`url(#${beakClip}-pale)`} stroke="#c9457a" strokeWidth="2.5" strokeLinejoin="round" />
        <path d={BEAK_TIP} fill="#2a1d22" clipPath={`url(#${beakClip})`} />
        <path d={BEAK} fill="none" stroke="#2a1d22" strokeWidth="2.5" strokeLinejoin="round" clipPath={`url(#${beakClip}-tip)`} />
        <path d="M104 38 C110 36.4 115 36.8 119 38.4" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".7" />
        {/* big cartoon eye with lashes */}
        <g className="fl-eye">
        <ellipse cx="91" cy="41" rx="8.5" ry="10" fill="#fff" stroke="#2a1d22" strokeWidth="2" />
        <ellipse cx="93" cy="42.5" rx="5" ry="6.4" fill="#2a1d22" />
        <circle cx="95" cy="39.4" r="2.1" fill="#fff" />
        <circle cx="91.6" cy="45.6" r="1" fill="#fff" />
        <path d="M96.5 32.5 l4.5 -3.6 M92.5 31 l1.6 -5 M88 31.6 l-1.4 -4.6" stroke="#2a1d22" strokeWidth="2.2" strokeLinecap="round" />
        </g>
        <ellipse cx="94" cy="56" rx="5.5" ry="3.2" fill="#f2668f" opacity=".55" />
        {/* the near cup, over the head */}
        <rect x="56" y="34" width="22" height="30" rx="11" fill="#ffd35c" stroke="#2a1d22" strokeWidth="2.5" />
        <rect x="61" y="40" width="12" height="18" rx="6" fill="#ffad33" />
        <circle cx="62" cy="40" r="2.2" fill="#fff" opacity=".7" />
      </g>
      </g>
      </g>
      </g>
      {/* body */}
      <ellipse cx="104" cy="128" rx="46" ry="32" fill="#f58fb0" stroke="#c9457a" strokeWidth="3" />
      <path d="M84 116 q24 -18 54 4 q-20 24 -54 -4z" fill="#ec6f99" stroke="#c9457a" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M118 104 q14 4 20 14" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".45" />
    </svg>
  );
}

/**
 * The "F" of the Flamingo wordmark: the neck and leg are the stem, the beak is the top bar
 * and the body is the middle bar.
 */
export function FlamingoF({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 62 100" aria-hidden>
      {/* stem: leg + neck */}
      {/* stem as thick as the wordmark's black letters */}
      <path d="M17 58 L17 95" stroke="#e86a92" strokeWidth="11" strokeLinecap="round" />
      <path d="M17 60 L17 22" stroke="#f58fb0" strokeWidth="16" strokeLinecap="round" />
      {/* middle bar: body and wing */}
      <ellipse cx="33" cy="57" rx="20" ry="12" fill="#f58fb0" />
      <path d="M22 54 q14 -9 29 1 q-12 10 -29 -1z" fill="#ec6f99" />
      {/* far headphone cup, behind the head: only its edge peeks out */}
      <ellipse cx="29.5" cy="6.5" rx="4.2" ry="5.6" transform="rotate(35 29.5 6.5)" fill="#e0a400" stroke="#2a1d22" strokeWidth="1.1" />
      {/* head */}
      <circle cx="20" cy="15" r="12" fill="#f8a1bf" />
      {/* the little detail: Flamingo's yellow headphones (band over the head, a cup on each side) */}
      <path d="M10.5 15 C7.5 3 19 -0.5 28 3.5" stroke="#c98a00" strokeWidth="3.6" strokeLinecap="round" fill="none" />
      <path d="M10.5 15 C7.5 3 19 -0.5 28 3.5" stroke="#ffd35c" strokeWidth="2" strokeLinecap="round" fill="none" />
      <rect x="5.5" y="11" width="9" height="13.5" rx="4.5" fill="#ffd35c" stroke="#2a1d22" strokeWidth="1.3" />
      <rect x="8" y="13.6" width="4" height="8.3" rx="2" fill="#ffad33" />
      <circle cx="16" cy="21.5" r="3" fill="#f37aa2" opacity=".6" />
      <ellipse cx="22.5" cy="12.5" rx="4.2" ry="5" fill="#fff" stroke="#2a1d22" strokeWidth="1" />
      <ellipse cx="23.6" cy="13.2" rx="2.5" ry="3.1" fill="#2a1d22" />
      <circle cx="24.4" cy="11.8" r="1" fill="#fff" />
      <path d="M25.5 8 l2 -2 M22.5 7.2 l0.6 -2.6" stroke="#2a1d22" strokeWidth="1.1" strokeLinecap="round" />
      {/* top bar: beak */}
      <path d="M29 9 H52 q7 0 7 6 q0 6 -7 6 H29z" fill="#fff4e8" />
      <path d="M49 9 H52 q7 0 7 6 q0 6 -7 6 H49z" fill="#2a1d22" />
    </svg>
  );
}

/** Sunset lagoon that fills the orb behind Flamingo. */
export function LagoonArt({ className }: ArtProps) {
  // Unique gradient ids: the same id in a hidden copy (display:none) would make Chrome paint nothing.
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd6e3" />
          <stop offset="1" stopColor="#ffe9d2" />
        </linearGradient>
        <linearGradient id={`${id}-water`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9dfe9" />
          <stop offset="1" stopColor="#72c0d3" />
        </linearGradient>
      </defs>
      <rect width="200" height="200" fill={`url(#${id}-sky)`} />
      <circle cx="146" cy="96" r="24" fill="#fff4d6" />
      <path d="M0 132 C30 112 60 116 90 126 C120 114 160 110 200 128 V140 H0z" fill="#f4b3c7" opacity=".7" />
      <rect y="136" width="200" height="64" fill={`url(#${id}-water)`} />
      <path d="M128 148 h36 M40 158 h28 M140 172 h22 M24 180 h18" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" opacity=".55" />
      <path d="M12 200 C14 170 16 150 22 128 M22 200 C24 176 30 160 36 144" stroke="#6aa97a" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <ellipse cx="22" cy="126" rx="3.5" ry="9" fill="#9c6f48" />
      <path d="M188 200 C186 176 182 160 176 146" stroke="#6aa97a" strokeWidth="3.5" strokeLinecap="round" fill="none" />
      <ellipse cx="176" cy="143" rx="3.5" ry="8" fill="#9c6f48" />
    </svg>
  );
}

export function CapybaraArt({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 220 140" aria-hidden>
      <ellipse cx="112" cy="96" rx="86" ry="40" fill="#b7865b" />
      <rect x="44" y="110" width="14" height="22" rx="7" fill="#9c6f48" />
      <rect x="150" y="110" width="14" height="22" rx="7" fill="#9c6f48" />
      <rect x="38" y="50" width="78" height="62" rx="30" fill="#c4946a" />
      <circle cx="58" cy="52" r="8" fill="#9c6f48" />
      <circle cx="70" cy="74" r="4" fill="#2a1d22" />
      <ellipse cx="44" cy="88" rx="8" ry="6" fill="#7d5536" />
      {/* the orange on its head: capybara classic */}
      <circle cx="84" cy="42" r="13" fill="#ffa53d" />
      <path d="M84 29 q4 -6 10 -4" stroke="#5b9b4a" strokeWidth="4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function ToucanArt({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 160 180" aria-hidden>
      <path d="M40 170 q40 -10 90 0" stroke="#7a5a3a" strokeWidth="8" strokeLinecap="round" fill="none" />
      <ellipse cx="70" cy="110" rx="34" ry="50" fill="#2a2428" />
      <ellipse cx="72" cy="96" rx="20" ry="26" fill="#fff6dd" />
      <circle cx="74" cy="62" r="26" fill="#2a2428" />
      <circle cx="82" cy="58" r="8" fill="#7fd1e8" />
      <circle cx="83" cy="58" r="3.5" fill="#2a1d22" />
      <path d="M96 52 q50 0 56 26 q-30 6 -56 -8z" fill="#ff9a3c" />
      <path d="M96 66 q30 10 56 12 q-20 14 -56 0z" fill="#ffcf4a" />
      <path d="M140 64 q8 4 12 14 l-10 0z" fill="#e2483d" />
    </svg>
  );
}

export function SlothArt({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 200 170" aria-hidden>
      <path d="M0 22 H200" stroke="#7a5a3a" strokeWidth="9" strokeLinecap="round" />
      <path d="M62 24 q-8 30 10 54" stroke="#a8907a" strokeWidth="13" strokeLinecap="round" fill="none" />
      <path d="M138 24 q8 30 -10 54" stroke="#a8907a" strokeWidth="13" strokeLinecap="round" fill="none" />
      <ellipse cx="100" cy="104" rx="46" ry="44" fill="#b59d86" />
      <ellipse cx="100" cy="96" rx="32" ry="26" fill="#f3e6d4" />
      <ellipse cx="86" cy="94" rx="11" ry="8" fill="#6d5745" transform="rotate(-15 86 94)" />
      <ellipse cx="114" cy="94" rx="11" ry="8" fill="#6d5745" transform="rotate(15 114 94)" />
      <circle cx="87" cy="94" r="3" fill="#1d1416" />
      <circle cx="113" cy="94" r="3" fill="#1d1416" />
      <ellipse cx="100" cy="104" rx="5" ry="3.5" fill="#3a2c26" />
      <path d="M93 112 q7 6 14 0" stroke="#3a2c26" strokeWidth="2.5" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** Soft leaves for corners. */
export function LeavesArt({ className }: ArtProps) {
  return (
    <svg className={className} viewBox="0 0 160 160" aria-hidden>
      <path d="M10 150 C30 90 70 60 140 40 C110 90 70 120 10 150z" fill="#8cc79a" />
      <path d="M10 150 C40 110 80 80 140 40" stroke="#5f9e6e" strokeWidth="3" fill="none" />
      <path d="M0 110 C20 80 40 60 80 50 C60 80 40 95 0 110z" fill="#a8d8b2" />
    </svg>
  );
}
