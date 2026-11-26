"use client";

import { useEffect, useState } from "react";
import type { Story, Visit } from "@/lib/visit-types";
import { Icon } from "./visual";
import { StoryPreview, type PreviewSections } from "./story-preview";

export type BookVideoState = Pick<Visit,
  "remotionVideoStatus" | "remotionVideoMessage" | "remotionVideoUrl">;

export function BookVideo({ bookId, initial, poster, story, sections }: {
  bookId: string; initial: BookVideoState; poster: string | null; story?: Story; sections?: PreviewSections;
}) {
  const [video, setVideo] = useState(initial);
  const [error, setError] = useState("");
  const pending = video.remotionVideoStatus === "pending" || video.remotionVideoStatus === "rendering";

  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    let busy = false;
    async function refresh() {
      if (busy || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const response = await fetch(`/api/books/${encodeURIComponent(bookId)}/edition`, {
          cache: "no-store", signal: controller.signal,
        });
        const data = await response.json() as { visit?: BookVideoState; error?: string };
        if (!response.ok || !data.visit?.remotionVideoStatus) {
          throw new Error(data.error || "動画の状態を確認できませんでした。");
        }
        if (!controller.signal.aborted) {
          setVideo(data.visit);
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "動画の状態を確認できませんでした。");
        }
      } finally { busy = false; }
    }
    const timer = window.setInterval(() => void refresh(), 5_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [bookId, pending]);

  return <section className="book-video-panel" aria-label="この小説の動画">
    <div className="film-label"><Icon name="video"/><h3>この小説の動画</h3></div>
    {!video.remotionVideoUrl && story && <StoryPreview story={story} coverUrl={poster} sections={sections}/>}
    {video.remotionVideoUrl ? <>
      <p className="book-video-description">15秒の物語動画</p>
      <video className="book-remotion-video" src={video.remotionVideoUrl} controls playsInline
        preload="metadata" poster={poster ?? undefined} aria-label="この小説の15秒動画"
        onError={() => setError("動画を読み込めませんでした。もう一度小説を開いてください。")}/>
      <a className="button button-secondary book-video-download" href={`${video.remotionVideoUrl}?download=1`} download>
        <Icon name="download" size={17}/>動画を保存
      </a>
    </> : pending ? <>
      <p className="render-status" role="status">{video.remotionVideoStatus === "pending"
        ? "動画の順番を待っています" : "物語の動画をつくっています"}</p>
      <progress className="render-progress" aria-label="物語動画の生成状況"/>
      <p>保存用の動画はあとから本棚で受け取れます。</p>
    </> : <p className="book-video-description" role="status">{video.remotionVideoStatus === "failed"
      ? video.remotionVideoMessage || "この小説の動画は、まだ用意できていません。"
      : "この小説には、まだ動画がありません。"}</p>}
    {error && <p className="feedback" role="status">{error}</p>}
  </section>;
}
