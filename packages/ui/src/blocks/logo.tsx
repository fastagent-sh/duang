import { type SVGProps, useId } from "react";

const TOP = "-22,-13 0,-26 22,-13 0,0";
const LEFT = "-22,-13 0,0 0,26 -22,13";
const RIGHT = "0,0 22,-13 22,13 0,26";
// The top face scaled by 0.45 about the corner where the three faces meet, so that its sides lie
// on the face's own; the outline is drawn over it.
const CORE = "-9.9,-5.85 0,-11.7 9.9,-5.85 0,0";

/**
 * The mark of duang: a warm-paper and charcoal cube with a terracotta core (`--mark-*` in
 * styles.css). It is as tall as the text beside it when no size is given. The name is always
 * written beside it, so it is hidden from a screen reader.
 */
export function Logo(props: SVGProps<SVGSVGElement>) {
  const core = useId();
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="-26 -30 52 60"
      aria-hidden
      height="1.25em"
      {...props}
    >
      <defs>
        <linearGradient id={core} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: "var(--mark-core-from)" }} />
          <stop offset="1" style={{ stopColor: "var(--mark-core-to)" }} />
        </linearGradient>
      </defs>
      <polygon points={TOP} style={{ fill: "var(--mark-top)" }} />
      <polygon points={LEFT} style={{ fill: "var(--mark-left)" }} />
      <polygon points={RIGHT} style={{ fill: "var(--mark-right)" }} />
      <polygon points={CORE} fill={`url(#${core})`} />
      <g
        fill="none"
        style={{ stroke: "var(--mark-stroke)" }}
        strokeWidth="2.6"
        strokeLinejoin="round"
      >
        <polygon points={TOP} />
        <polygon points={LEFT} />
        <polygon points={RIGHT} />
      </g>
    </svg>
  );
}
