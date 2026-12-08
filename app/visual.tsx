import type { ReactNode } from "react";
import { categories } from "@/lib/story-data.mjs";
import { studentCategories } from "@/lib/student-profiles.mjs";
import type { Selections } from "@/lib/visit-types";

const iconPaths: Record<string, ReactNode> = {
  spark: <path d="M12 2.5c.8 5.8 2.7 7.8 8.5 9.5-5.8 1.7-7.7 3.7-8.5 9.5-.8-5.8-2.7-7.8-8.5-9.5 5.8-1.7 7.7-3.7 8.5-9.5Z"/>,
  orbit: <><circle cx="12" cy="12" r="3.25"/><ellipse cx="12" cy="12" rx="11" ry="5.5" transform="rotate(-36 12 12)"/></>,
  steps: <path d="M3 19h5v-5h5V9h5V4h3"/>,
  asterisk: <path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/>,
  id: <><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16c.5-2.6 5.5-2.6 6 0M14 10h4m-4 4h4"/></>,
  scan: <path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3m13 5h3a2 2 0 0 0 2-2v-3M3 12h18"/>,
  book: <><path d="M12 6c-2.5-2-6-2.5-9-1v14c3-1.5 6.5-1 9 1 2.5-2 6-2.5 9-1V5c-3-1.5-6.5-1-9 1Z"/><path d="M12 6v14"/></>,
  people: <><circle cx="9" cy="8" r="3"/><path d="M2.5 19v-1.5A4.5 4.5 0 0 1 7 13h4a4.5 4.5 0 0 1 4.5 4.5V19m1-14a3 3 0 0 1 0 6m1 2a4 4 0 0 1 4 4v2"/></>,
  video: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/></>,
  camera: <><path d="M4 6h4l1.5-2h5L16 6h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Z"/><circle cx="12" cy="12.5" r="3.25"/></>,
  check: <path d="m5 12 4 4L19 6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  download: <path d="M12 3v11m-4-4 4 4 4-4M4 16v4h16v-4"/>,
  play: <path d="m8 4 12 8-12 8z"/>,
  window: <><rect x="4" y="4" width="16" height="16" rx="1"/><path d="M12 4v16m-8-8h16"/></>,
  small: <path d="M12 4v16M4 12h16"/>
};

export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name]}</svg>;
}

export function BrandMark({ small = false }: { small?: boolean }) {
  return <span className={`brand-mark${small ? " brand-mark-small" : ""}`} aria-hidden="true">
    <FlowerArtwork icon/>
  </span>;
}

const example = ["circle", "half", "triangle", "star"];

export function IdFigure({ picks, className = "", student = false }: { picks: Selections; className?: string; student?: boolean }) {
  return <div className={`id-figure ${className}`} aria-hidden="true">
    <span className="id-cross id-cross-top">+</span><span className="id-cross id-cross-bottom">+</span>
    <div className="id-glyph">
      {(student ? studentCategories : categories).map(({ id, choices }, index) => {
        const choice = choices.find(([key]) => key === picks[id]);
        return <span key={id} data-component={id} data-shape={choice?.[2] || example[index]}
          className={`part part-${id}${choice ? "" : " part-ghost"}`}><i className={`shape shape-${choice?.[2] || example[index]}`}/></span>;
      })}
    </div>
  </div>;
}

export function FlowerArtwork({ color, icon = false }: { color?: string; icon?: boolean }) {
  return <svg className="botanical-flower" viewBox={icon ? "24 4 152 142" : "0 0 200 330"} aria-hidden="true"
    style={color ? { color } : undefined}>
    <g stroke="currentColor" strokeWidth={icon ? 7 : 3} strokeLinecap="round" strokeLinejoin="round">
      {!icon && <>
        <path className="botanical-stem" d="M100 112v190" fill="none"/>
        <path className="botanical-leaf" d="M100 224c-25-37-53-37-73-28 7 29 34 47 73 39ZM100 264c24-35 48-38 70-32-7 28-33 46-70 43Z"
          fill="currentColor" fillOpacity=".2"/>
      </>}
      <g fill="currentColor" fillOpacity=".24">
        <ellipse cx="100" cy="44" rx="19" ry="34"/>
        <ellipse cx="136" cy="70" rx="19" ry="34" transform="rotate(72 136 70)"/>
        <ellipse cx="122" cy="111" rx="19" ry="34" transform="rotate(144 122 111)"/>
        <ellipse cx="78" cy="111" rx="19" ry="34" transform="rotate(216 78 111)"/>
        <ellipse cx="64" cy="70" rx="19" ry="34" transform="rotate(288 64 70)"/>
      </g>
      <circle cx="100" cy="82" r="17" fill="currentColor"/>
    </g>
  </svg>;
}

export function HeroArtwork() {
  const colors = ["#E8836B", "#F2A65A", "#8B7BB8", "#3E7F86", "#6FA287"];
  return <div className="hero-art" aria-hidden="true">
    {colors.map((color) => <div className="hero-art-flower" key={color} style={{ color }}>
      <FlowerArtwork/>
    </div>)}
  </div>;
}
