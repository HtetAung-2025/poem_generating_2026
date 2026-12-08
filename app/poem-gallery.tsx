"use client";

import { useEffect, useState } from "react";

type GalleryPoem = { author: string; title: string | null; text: string };

export function PoemGallery() {
  const [poems, setPoems] = useState<GalleryPoem[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/poem-gallery", { cache: "no-store", signal: controller.signal });
        const data = await response.json().catch(() => null) as { poems?: GalleryPoem[]; error?: string } | null;
        if (!response.ok || !Array.isArray(data?.poems)) throw new Error(data?.error || "詩を読み込めませんでした。");
        setPoems(data.poems);
        setError("");
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "詩を読み込めませんでした。");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  return <section className="poem-gallery">
    <header><p className="eyebrow">POEM GALLERY</p><h1>みんなの詩</h1>
      <p>出会いから生まれた、一人ひとりの言葉。</p></header>
    {error ? <div role="alert"><p>{error}</p>
      <button className="button button-secondary" type="button" onClick={() => setAttempt((value) => value + 1)}>もう一度読み込む</button></div>
      : poems === null ? <p role="status">詩を読み込んでいます。</p>
      : poems.length === 0 ? <p>まだ詩はありません。</p>
      : <div className="poem-gallery-grid">{poems.map((poem, index) => <article className="poem-gallery-card" key={index}>
        <h2>{poem.title || "題名を準備中"}</h2><p className="poem-gallery-author">{poem.author}さん</p>
        <p className="poem-gallery-text">{poem.text}</p>
      </article>)}</div>}
    <div className="poem-gallery-links">
      {/* Full navigation matches the existing vinext-compatible navigation. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="text-button" href="/?view=second">← 詩のシステムへ</a>
    </div>
  </section>;
}
