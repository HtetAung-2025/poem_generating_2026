"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import Image from "next/image";
import { genreArtworkStyle } from "@/lib/genre-artwork";
import type { Story, Visit } from "@/lib/visit-types";
import { useGenres } from "./use-genres";
import { action, requestRemotionVideo, visitRequest } from "./client";
import { Icon } from "./visual";
import { StoryPreview } from "./story-preview";
import { extractStoryVideoSections } from "@/lib/story-video.mjs";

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
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [imageStarting, setImageStarting] = useState(false);
  const [imageError, setImageError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [remotionSubmitting, setRemotionSubmitting] = useState(false);
  const [remotionError, setRemotionError] = useState("");
  const [polledRemotionState, setPolledRemotionState] = useState<{
    status: Visit["remotionVideoStatus"];
    message: string | null;
    videoUrl: string | null;
  } | null>(null);
  const remotionState = polledRemotionState ?? {
    status: visit.remotionVideoStatus,
    message: visit.remotionVideoMessage,
    videoUrl: visit.remotionVideoUrl,
  };
  const remotionStatus = remotionState.status;
  const [now, setNow] = useState(0);
  const live = useRef(true);
  const video = useRef<HTMLVideoElement>(null);
  const story = visit.final!;
  const ready = Boolean(visit.videoUrl);
  const waitSeconds = visit.videoRetryAt
    ? Math.max(0, Math.ceil((visit.videoRetryAt - now) / 1000)) : 0;

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  useEffect(() => {
    if (!visit.videoRetryAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [visit.videoRetryAt]);

  useEffect(() => {
    if (remotionStatus !== "pending" && remotionStatus !== "rendering") return;
    const timer = window.setInterval(() => {
      void fetch(`/api/visits/${visit.code}/remotion-status`, { cache: "no-store" })
        .then(async (response) => {
          const result = await response.json() as {
            status?: typeof remotionStatus;
            message?: string | null;
            videoUrl?: string | null;
            error?: string;
          };
          if (!response.ok || !result.status) throw new Error(result.error || "動画の状態を確認できませんでした。");
          if (live.current) {
            setRemotionError("");
            const next = {
              status: result.status,
              message: result.message ?? null,
              videoUrl: result.videoUrl ?? null,
            };
            setPolledRemotionState((current) =>
              current?.status === next.status && current.message === next.message &&
              current.videoUrl === next.videoUrl ? current : next);
          }
        })
        .catch((err) => {
          if (live.current) {
            setRemotionError(err instanceof Error ? err.message : "動画の状態を確認できませんでした。");
          }
        });
    }, 3_000);
    return () => window.clearInterval(timer);
  }, [visit.code, remotionStatus]);

  async function generateVideo() {
    if (starting) return;
    setStarting(true);
    setError("");
    try {
      const response = await action(visit.code, "generate-video");
      if (live.current) onUpdate(response.visit);
    } catch (err) {
      if (live.current) setError(err instanceof Error ? err.message : "動画の生成を始められませんでした。");
    } finally {
      if (live.current) setStarting(false);
    }
  }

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

  async function generateRemotionVideo() {
    if (remotionSubmitting) return;
    setRemotionSubmitting(true);
    setRemotionError("");
    try {
      const { visit: updated } = await requestRemotionVideo(
        visit.code,
        remotionState.status === "failed",
      );
      if (live.current) {
        onUpdate(updated);
        setPolledRemotionState(null);
      }
    } catch (err) {
      if (live.current) {
        setRemotionError(err instanceof Error ? err.message : "Remotion動画を依頼できませんでした。");
      }
    } finally {
      if (live.current) setRemotionSubmitting(false);
    }
  }

  function play() {
    setPlaying(true);
    video.current?.scrollIntoView({ block: "nearest" });
    void video.current?.play().catch(() => { /* Native controls remain available. */ });
  }

  return <>
    <div className="final-grid">
      <Reading story={story} visit={visit} stage="完成した小説" final/>
      <section className="film-panel" aria-label="12秒のAI動画">
        <div className="film-preview">
          {visit.videoUrl && <video src={visit.videoUrl} ref={video} controls={playing} playsInline preload="metadata"
            className={playing ? "film-video film-video-visible" : "film-video"} aria-label="完成した小説の12秒動画"/>}
          {!playing && <div className="film-cover" data-genre={visit.genreId ?? undefined}
            style={genreArtworkStyle(visit.genreId, visit.code, visit.genreId ? genres?.[visit.genreId]?.backgrounds : undefined)}
            data-generated={visit.imageUrl ? "true" : undefined} aria-hidden="true">
            {visit.imageUrl && <Image className="film-cover-image" src={visit.imageUrl} alt="" fill
              sizes="(max-width: 720px) 384px, 262px" unoptimized/>}
            <div className="film-cover-text"><Icon name="spark"/><p className="vertical-type">{story.title}</p></div>
          </div>}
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
          <div className="film-label"><Icon name="video"/><h3>12秒のAI動画</h3></div>
          {ready && <div className="film-actions">
            <button className="button button-primary" type="button" onClick={play}><Icon name="play" size={16}/>動画を見る</button>
            <a className="button button-secondary" href={`${visit.videoUrl}?download=1`} download><Icon name="download" size={17}/>動画を保存</a>
          </div>}
          {visit.videoStatus === "unavailable" && <p className="feedback" role="status">AI動画は設定後に生成できます。</p>}
          {(starting || visit.videoStatus === "rendering") && <>
            <p className="render-status" role="status"><span className="render-dot"/>12秒のAI動画を生成中</p>
            <progress className="render-progress" aria-label="動画の生成状況"/>
          </>}
          {!starting && (visit.videoStatus === "pending" || visit.videoStatus === "failed") && <>
            {(error || visit.videoStatus === "failed") &&
              <p className="feedback" role="status">{error || visit.videoMessage || "動画をつくれませんでした。"}</p>}
            <button className="button button-secondary full-width" type="button" disabled={waitSeconds > 0}
              onClick={() => void generateVideo()}>
              {waitSeconds > 0 ? `再試行まで約${waitSeconds < 60 ? `${waitSeconds}秒` : `${Math.ceil(waitSeconds / 60)}分`}`
                : error || visit.videoStatus === "failed" ? "もう一度つくる" : "12秒の動画をつくる"}
            </button>
          </>}
          <div className="remotion-video-controls">
            <div className="film-label"><Icon name="video"/><h3>15秒の物語動画（Remotion）</h3></div>
            {!remotionState.videoUrl && <StoryPreview story={story} coverUrl={visit.imageUrl}
              sections={extractStoryVideoSections({ story, encounters: visit.encounters })}/>}
            {remotionState.videoUrl && <>
              <video src={remotionState.videoUrl} controls playsInline preload="metadata"
                className="remotion-video" aria-label="訪問者の小説から作成したRemotion動画"/>
              <div className="film-actions">
                <a className="button button-secondary full-width"
                  href={`${remotionState.videoUrl}?download=1`} download>
                  <Icon name="download" size={17}/>動画を保存
                </a>
              </div>
            </>}
            {remotionState.status === "pending" && <>
              <p className="render-status" role="status"><span className="render-dot"/>保存用の動画を順番に準備しています</p>
              <p>この画面を閉じても準備は続きます。完成した動画は本棚から受け取れます。</p>
              <progress className="render-progress" aria-label="動画生成待ち"/>
            </>}
            {remotionState.status === "rendering" && <>
              <p className="render-status" role="status"><span className="render-dot"/>15秒の物語動画を生成中</p>
              <progress className="render-progress" aria-label="動画生成中"/>
            </>}
            {(remotionState.status === "pending" || remotionState.status === "rendering") && remotionError &&
              <p className="feedback" role="status">{remotionError}</p>}
            {remotionState.status === "failed" && (
              <p className="feedback" role="status">{remotionError || remotionState.message || "動画をつくれませんでした。"}</p>
            )}
            {remotionState.status === "unavailable" &&
              <p className="feedback" role="status">Remotion動画ワーカーとストレージの設定が必要です。</p>}
            {remotionState.status !== "completed" &&
              remotionState.status !== "pending" &&
              remotionState.status !== "rendering" &&
              remotionState.status !== "unavailable" &&
              <button className="button button-secondary full-width" type="button" disabled={remotionSubmitting}
                onClick={() => void generateRemotionVideo()}>
                {remotionSubmitting ? "動画を依頼しています"
                  : remotionState.status === "failed" ? "もう一度つくる" : "15秒の動画をつくる"}
              </button>}
          </div>
        </div>
      </section>
    </div>
    {after}
  </>;
}
