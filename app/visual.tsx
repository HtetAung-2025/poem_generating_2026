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
    <i/><i/><i/><i/>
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

export function FlowerArtwork({ picks, student = false }: { picks?: Selections; student?: boolean }) {
  function shade(categoryId: string, initial: string, dark = false) {
    if (!picks) return initial;
    const category = (student ? studentCategories : categories).find(({ id }) => id === categoryId);
    const index = category?.choices.findIndex(([key]) => key === picks[categoryId]) ?? -1;
    if (index < 0 || !category) throw new Error(`Invalid flower selection for ${categoryId}.`);
    const ratio = index / Math.max(category.choices.length - 1, 1);
    const level = Math.round(dark ? 35 + ratio * 90 : 245 - ratio * 100);
    return `rgb(${level}, ${level}, ${level})`;
  }
  return <svg viewBox="0 0 200 330" aria-hidden="true">
    <g stroke="#000" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
      <path fill={shade("action", "#ccc")} d="M100 8c-19 0-33 13-35 33C43 29 19 41 16 61c-2 14 4 27 18 38-15 13-17 30-7 44 9 14 25 19 39 12 3 21 16 33 34 33s31-12 34-33c14 7 30 2 39-12 10-14 8-31-7-44 14-11 20-24 18-38-3-20-27-32-49-20-2-20-16-33-35-33Z"/>
      <circle cx="100" cy="99" r="22" fill={shade("motivation", "#fff")}/>
      <path d="M100 196v102" fill="none" stroke={shade("interest", "#000", true)}/>
      <path fill={shade("quality", "#ccc")} d="M100 312C91 272 59 244 17 244c-5 43 12 77 83 68ZM100 312c9-40 41-68 83-68 5 43-12 77-83 68Z"/>
    </g>
  </svg>;
}

export function HeroArtwork() {
  return <div className="hero-art" aria-hidden="true">
    {Array.from({ length: 5 }, (_, index) => <FlowerArtwork key={index}/>)}
  </div>;
}
