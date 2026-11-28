"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import Image from "next/image";
import { genreArtworkStyle } from "@/lib/genre-artwork";
import type { Story, Visit } from "@/lib/visit-types";
import { useGenres } from "./use-genres";
import { action, visitRequest } from "./client";
import { Icon } from "./visual";

const atmosphere: Record<string, string> = {
  "消えかけた看板": "sign", "雨音": "rain", "夜明けに開く窓": "window"
};
function prose(paragraph: string) {
  return paragraph.split(/(消えかけた看板|雨音|夜明けに開く窓)/g).map((part, index) =>
    atmosphere[part] ? <span key={index} className={`word word-${atmosphere[part]}`}>{part}</span> : part
  );
}

export function Reading({ story, visit, stage, final = false, revealScope, encounterCount, isLatest = true }: {
  story: Story; visit: Pick<Visit, "code" | "genre" | "genreId" | "imageUrl">; stage: string; final?: boolean;
  revealScope?: "visitor" | "booth"; encounterCount?: number; isLatest?: boolean;
}) {
  const genres = useGenres();
  const genre = visit.genreId ? genres?.[visit.genreId] : undefined;
  const scroll = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const previous = useRef<{ code: string; encounters: number } | null>(null);

  useEffect(() => {
    if (!revealScope || encounterCount === undefined) return;
    const last = previous.current;
    previous.current = { code: visit.code, encounters: encounterCount };
    const firstView = !last || last.code !== visit.code;
    const openingKey = `kakushin:opening:visitor:${visit.code}`;
    const opening = firstView && isLatest && (
      revealScope === "booth" ||
      (encounterCount === 0 && !sessionStorage.getItem(openingKey))
    );
    if (opening && revealScope === "visitor") sessionStorage.setItem(openingKey, "1");
    const newEncounter = !firstView && encounterCount > last.encounters && isLatest;
    if (!opening && !newEncounter) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const container = scroll.current;
    if (newEncounter && container) {
      container.scrollTo({ left: -container.scrollWidth, behavior: reducedMotion ? "instant" : "smooth" });
    }
    if (reducedMotion) return;
    const paragraphs = container?.querySelectorAll<HTMLParagraphElement>(".reading-body p");
    const revealText = (element: HTMLElement, delay = 0) => element.animate([
      { opacity: 0.2, transform: "translateY(16px)", filter: "blur(3px)" },
      { opacity: 1, transform: "translateY(0)", filter: "blur(0)" }
    ], { duration: 1400, delay, easing: "ease-out", fill: "backwards" });
    if (opening) {
      cover.current?.animate([
        { opacity: 0.6, transform: "scale(1.035)" },
        { opacity: 1, transform: "scale(1)" }
      ], { duration: 1700, easing: "ease-out" });
      const title = container?.querySelector<HTMLElement>(".reading-body h2");
      if (title) revealText(title);
      paragraphs?.forEach((paragraph, index) => revealText(paragraph, Math.min(250 + index * 180, 1000)));
    } else {
      const paragraph = paragraphs?.item(paragraphs.length - 1);
      if (paragraph) revealText(paragraph);
    }
  }, [visit.code, story.body, revealScope, encounterCount, isLatest]);

  return <article className={`reading reading-${story.accent}`} data-genre={visit.genreId ?? undefined}
    style={genreArtworkStyle(visit.genreId, visit.code, genre?.backgrounds)}
    aria-label={final ? "完成した小説" : "書きかけの小説"}>
    <header className="reading-header">
      <div ref={cover} className="reading-art" aria-hidden="true">
        {visit.imageUrl && <Image className="reading-art-generated" src={visit.imageUrl} alt="" fill
          sizes="(max-width: 720px) 100vw, 734px" unoptimized/>}
        <div className="reading-cover-title"><p className="vertical-type">{story.title}</p></div>
      </div>
      <div className="reading-meta"><Icon name="spark" size={17}/><span>{stage}</span><span className="reading-divider"/><span>{genre?.label ?? visit.genre}</span></div>
    </header>
    <div ref={scroll} className="vertical-scroll reading-scroll" tabIndex={0} aria-label="縦書きの小説を横にスクロールして読む">
      <div className="reading-body vertical-type">
        <h2>{story.title}</h2>
        <div>{story.body.split("\n\n").map((part, index) => <p key={index}>{prose(part)}</p>)}</div>
      </div>
    </div>
    <p className="reading-scroll-hint">横にスクロールして読む</p>
  </article>;
}

type Update = (visit: Visit) => void;

export function FinalComposition({ visit, onUpdate, after }: {
  visit: Visit; onUpdate: Update; after?: ReactNode;
}) {
  const genres = useGenres();
  const [imageStarting, setImageStarting] = useState(false);
  const [imageError, setImageError] = useState("");
  const live = useRef(true);
  const story = visit.final!;

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  async function generateIllustration() {
    if (imageStarting) return;
    setImageStarting(true);
    setImageError("");
    try {
      const response = await action(visit.code, "generate-image");
      if (live.current) onUpdate(response.visit);
    } catch (err) {
      const message = err instanceof Error ? err.message : "挿絵を生成できませんでした。";
      if (live.current) setImageError(message);
      try {
        const latest = await visitRequest(`/${visit.code}`);
        if (live.current) onUpdate(latest.visit);
      } catch (refreshError) {
        if (live.current) {
          setImageError(`${message} ${refreshError instanceof Error ? refreshError.message : ""}`.trim());
        }
      }
    } finally {
      if (live.current) setImageStarting(false);
    }
  }

  return <>
    <div className="final-grid">
      <Reading story={story} visit={visit} stage="完成した小説" final/>
      <section className="film-panel" aria-label="この小説の挿絵">
        <div className="film-preview">
          <div className="film-cover" data-genre={visit.genreId ?? undefined}
            style={genreArtworkStyle(visit.genreId, visit.code, visit.genreId ? genres?.[visit.genreId]?.backgrounds : undefined)}
            data-generated={visit.imageUrl ? "true" : undefined} aria-hidden="true">
            {visit.imageUrl && <Image className="film-cover-image" src={visit.imageUrl} alt="" fill
              sizes="(max-width: 720px) 384px, 262px" unoptimized/>}
            <div className="film-cover-text"><Icon name="spark"/><p className="vertical-type">{story.title}</p></div>
          </div>
        </div>
        <div className="film-controls">
          <div className="image-controls">
            <div className="film-label"><Icon name="spark"/><h3>この小説の挿絵</h3></div>
            <p className="image-usage">ボタンを押したときだけ生成します。1日約230枚の無料枠があり、超過分はWorkers Paid（月5米ドル〜）が必要です。超過分の目安は約77円／1,000枚です。</p>
            {visit.imageStatus === "unavailable" &&
              <p className="feedback" role="status">Cloudflare Workers AIと画像ストレージの設定が必要です。</p>}
            {(imageStarting || visit.imageStatus === "rendering") && <>
              <p className="render-status" role="status"><span className="render-dot"/>物語に合わせた挿絵を生成中</p>
              <progress className="render-progress" aria-label="挿絵の生成状況"/>
            </>}
            {visit.imageStatus === "ready" && <p className="feedback" role="status">この小説の挿絵を保存しました。</p>}
            {visit.imageStatus === "failed" && (imageError || visit.imageMessage) &&
              <p className="feedback" role="status">{imageError || visit.imageMessage}</p>}
            {visit.imageRetryable && visit.imageStatus !== "rendering" && visit.imageStatus !== "unavailable" &&
              <button className="button button-secondary full-width" type="button" disabled={imageStarting}
                onClick={() => void generateIllustration()}>
                {imageStarting ? "挿絵を生成中" : visit.imageStatus === "failed" ? "もう一度つくる" : "この小説の挿絵をつくる"}
              </button>}
          </div>
        </div>
      </section>
    </div>
    {after}
  </>;
}
