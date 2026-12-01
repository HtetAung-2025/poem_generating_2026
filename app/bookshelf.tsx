"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CSSProperties, PointerEvent as ReactPointerEvent } from "react";
import type { Book, Story } from "@/lib/visit-types";
import { visitorKey } from "./experience-parts";
import { Modal, readCode } from "./scanning";
import { genres, legacyGenreIds } from "@/lib/story-data.mjs";
import { genreArtworkStyle } from "@/lib/genre-artwork";
import { useGenres } from "./use-genres";

const samples = [
  "帰るつもりで、椅子を出した。",
  "道は、迷った人から生まれる。",
  "声がやむと、あなたが聞こえた。",
  "僕らは同じ春を別々に覚えている。",
  "明日は、まだ誰のものでもない。",
  "鏡が先に目をそらした。",
  "町の名前を書かなかった人。",
  "窓を開けたのは、朝のほうだ。",
  "帰ってきた影は、私より先に眠った。",
  "手放した時間はどこへ行く。",
  "帰り道だけ、遠回りの春。",
  "橋は、渡ったあとから架かる。"
].map((title, index) => ({ id: null, number: -index - 1, title }));

type OpenEdition = {
  story: Story;
  code: string;
  genre: string;
  genreId: string | null;
  imageUrl: string | null;
};

type RotationGesture = {
  pointerId: number;
  centerX: number;
  centerY: number;
  lastAngle: number;
  accumulatedAngle: number;
};

function savedCode() {
  try {
    return readCode(localStorage.getItem(visitorKey) ?? "", "session");
  } catch {
    return "";
  }
}

function BookPrintContent({ book, edition, coverStyle }: {
  book: Book; edition: OpenEdition; coverStyle: CSSProperties | undefined;
}) {
  const coverUrl = edition.imageUrl ?? book.coverUrl;
  const paragraphs = edition.story.body.split(/\n{2,}/u).filter((paragraph) => paragraph.trim());
  return <article className="book-print-preview">
    <section className="book-print-cover" data-genre={edition.genreId ?? undefined} style={coverStyle}>
      {coverUrl && <img src={coverUrl} alt={`${edition.story.title}の表紙画像`} />}
      <div className="book-print-cover-copy">
        <span>克 × 進</span>
        <h2>{edition.story.title}</h2>
        <p>{book.author} · {edition.genre}</p>
      </div>
    </section>
    <section className="book-print-story">
      <header className="book-print-story-heading">
        <p>みんなの小説</p>
        <h2>{edition.story.title}</h2>
        <span>{book.author} · {edition.genre}</span>
      </header>
      <div className="book-print-body">
        {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
      </div>
    </section>
  </article>;
}

function BookReader({ book, onClose }: { book: Book; onClose: () => void }) {
  const [edition, setEdition] = useState<OpenEdition | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const genresCatalog = useGenres();
  const genreId = book.genreId
    ?? Object.entries(genres).find(([, [label]]) => label === book.genre)?.[0]
    ?? legacyGenreIds[book.genre]
    ?? null;
  const genreBackgrounds = genreId ? genresCatalog?.[genreId]?.backgrounds : undefined;
  const coverStyle = genreArtworkStyle(genreId, book.id, genreBackgrounds);

  useEffect(() => {
    const controller = new AbortController();
    async function loadEdition() {
      setBusy(true);
      setError("");
      setEdition(null);
      try {
        const path = book.chapter === "second" ? "second-chapter" : "edition";
        const response = await fetch(`/api/books/${book.id}/${path}`, { cache: "no-store", signal: controller.signal });
        const data = await response.json() as { visit?: {
          final: Story; code: string; genre: string; genreId: string | null; imageUrl: string | null;
        }; error?: string };
        if (!response.ok || !data.visit?.final) {
          throw new Error(data.error || "小説を開けませんでした。");
        }
        setEdition({
          story: data.visit.final,
          code: data.visit.code,
          genre: data.visit.genre,
          genreId: data.visit.genreId,
          imageUrl: data.visit.imageUrl,
        });
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : "小説を開けませんでした。");
        }
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    }
    void loadEdition();
    return () => controller.abort();
  }, [book.id, book.chapter, retry]);

  return <Modal title="印刷用プレビュー" wide onClose={onClose}>
    {busy && <p role="status">印刷用データを準備しています。</p>}
    {error && <>
      <p className="feedback" role="alert">{error}</p>
      <button className="button button-secondary" type="button" onClick={() => setRetry((value) => value + 1)}>再読み込み</button>
    </>}
    {edition && <>
      <p className="book-print-note">表紙と本文を印刷用に整えました。印刷ボタンから印刷、またはPDFとして保存できます。</p>
      <BookPrintContent book={book} edition={edition} coverStyle={coverStyle}/>
      <button className="button button-primary full-width book-print-action" type="button" onClick={() => window.print()}>
        印刷する
      </button>
      {createPortal(<div className="book-print-root">
        <BookPrintContent book={book} edition={edition} coverStyle={coverStyle}/>
      </div>, document.body)}
    </>}
  </Modal>;
}

export function Bookshelf({ variant = "shelf" }: { variant?: "shelf" | "contents" }) {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [ownBookId, setOwnBookId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Book | null>(null);
  const [failed, setFailed] = useState(false);
  const [demo, setDemo] = useState(false);
  const [rotation, setRotation] = useState({ collection: "", offset: 0 });
  const rotationGesture = useRef<RotationGesture | null>(null);
  useEffect(() => {
    let live = true;
    let loading = false;
    async function load() {
      if (loading || document.visibilityState === "hidden") return;
      loading = true;
      try {
        const code = savedCode();
        const headers = new Headers();
        if (code) headers.set("X-Visitor-Code", code);
        const response = await fetch(variant === "contents" ? "/api/gallery" : "/api/books", { cache: "no-store", headers });
        if (!response.ok) throw Error("books");
        const { books, ownBookId } = await response.json() as { books: Book[]; ownBookId: string | null };
        if (live) { setBooks(books); setOwnBookId(ownBookId); setFailed(false); }
      } catch {
        if (live) setFailed(true);
      } finally { loading = false; }
    }
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [variant]);

  const displayed = demo ? samples : books || [];
  const allJourneyBooks = demo ? samples : (books || []).slice().reverse();
  const collection = `${demo ? "demo" : `${books?.[0]?.id ?? "empty"}:${books?.[0]?.chapter ?? "first"}`}:${allJourneyBooks.length}`;
  const rotationOffset = rotation.collection === collection ? rotation.offset : 0;
  const journeyStart = allJourneyBooks.length > 12
    ? (allJourneyBooks.length - 12 - rotationOffset + allJourneyBooks.length) % allJourneyBooks.length
    : 0;
  const journeyBooks = Array.from({ length: Math.min(12, allJourneyBooks.length) }, (_, index) =>
    allJourneyBooks[(journeyStart + index) % allJourneyBooks.length]);

  function rotate(direction: 1 | -1) {
    const total = allJourneyBooks.length;
    if (total <= 12) return;
    setRotation((current) => {
      const offset = current.collection === collection ? current.offset : 0;
      return { collection, offset: (offset + direction + total) % total };
    });
  }

  function startRotation(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest("button"))) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const centerX = bounds.left + bounds.width / 2;
    const centerY = bounds.top + bounds.height / 2;
    rotationGesture.current = {
      pointerId: event.pointerId,
      centerX,
      centerY,
      lastAngle: Math.atan2(event.clientY - centerY, event.clientX - centerX),
      accumulatedAngle: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveRotation(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = rotationGesture.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    const angle = Math.atan2(event.clientY - gesture.centerY, event.clientX - gesture.centerX);
    let delta = angle - gesture.lastAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    gesture.lastAngle = angle;
    gesture.accumulatedAngle += delta;
    const step = Math.PI / 6;
    while (gesture.accumulatedAngle >= step) {
      gesture.accumulatedAngle -= step;
      rotate(1);
    }
    while (gesture.accumulatedAngle <= -step) {
      gesture.accumulatedAngle += step;
      rotate(-1);
    }
  }

  function endRotation(event: ReactPointerEvent<HTMLDivElement>) {
    if (rotationGesture.current?.pointerId === event.pointerId) rotationGesture.current = null;
  }

  return <section className={`bookshelf${variant === "contents" ? " bookshelf-contents" : ""}`} aria-labelledby="bookshelf-title">
    <header className="bookshelf-heading">
      <div>
        <span>{variant === "contents" ? "みんなの物語 · CONTENTS" : "克×進"}</span>
        {variant === "contents"
          ? <h2 id="bookshelf-title">みんなの小説</h2>
          : <h1 id="bookshelf-title">出会いの本棚</h1>}
      </div>
      <p>{demo ? "展示見本" : failed ? "本棚を読み込み直しています" : books ? `完成した小説　${books.length}冊` : "本棚を開いています"}
        {!demo && Boolean(books?.length) && <small>{variant === "contents" ? "表紙を押して印刷プレビュー · 最新12冊" : "題名を押して読む"}</small>}
      </p>
    </header>
    {variant === "contents" ? <>
      <p className="journey-mobile-hint">横にスクロールして全体をご覧ください。</p>
      <div className="journey-scroll" tabIndex={0} aria-label="小説の円形一覧">
      <div className="journey-gallery" onPointerDown={startRotation} onPointerMove={moveRotation}
        onPointerUp={endRotation} onPointerCancel={endRotation}>
        <div className="journey-center" aria-hidden="true">
          <span>克 × 進</span>
          <strong>みんなの<br/>小説</strong>
          <small>{demo ? "展示見本12冊" : books?.length ? `${journeyBooks.length}冊を表示 / 全${books.length}冊` : "新しい物語を待っています"}</small>
        </div>
        <ol className="journey-orbit" aria-label="みんなの小説">
          {Array.from({ length: 12 }, (_, index) => {
            const book = journeyBooks[index];
            const hasBook = book !== undefined && book.id !== null;
            const own = hasBook && book.id === ownBookId;
            const title = book?.title;
            const cover = <>
              <span className="journey-label">
                <span className="journey-slot">{String(index + 1).padStart(2, "0")}</span>
                <span className="journey-title">{title ?? "次の一冊"}</span>
              </span>
              <span className="journey-cover">
                {hasBook && book.coverUrl && <img src={book.coverUrl} alt="" loading="lazy"/>}
                {own && <span className="journey-owner">あなた</span>}
                {hasBook && !book.coverUrl && <span className="journey-placeholder">表紙準備中</span>}
              </span>
            </>;
            return <li className={`journey-item${index === journeyBooks.length - 1 && hasBook ? " journey-item-new" : ""}`}
              key={hasBook ? `${book.chapter ?? "first"}-${book.id}` : `empty-${index}`}>
              {hasBook
                ? <button type="button" aria-haspopup="dialog"
                    title={book.title}
                    aria-label={`${book.title}。${book.author}さんの小説を印刷用プレビューで開く`}
                    onClick={() => setSelected(book)}>{cover}</button>
                : <div aria-label={title ?? "次の一冊"}>{cover}</div>}
            </li>;
          })}
        </ol>
      </div>
      </div>
      <div className="journey-controls">
        <p>背景を長押しして円を回すか、ボタンで作品を巡れます。</p>
        <button className="button button-secondary" type="button" disabled={allJourneyBooks.length <= 12}
          onClick={() => rotate(-1)} aria-label="反時計回りに小説を巡る">↺ 前の小説</button>
        <button className="button button-primary" type="button" disabled={allJourneyBooks.length <= 12}
          onClick={() => rotate(1)} aria-label="時計回りに小説を巡る">↻ 時計回りに回す</button>
      </div>
    </> : displayed.length ? <ol className="spine-shelf" aria-label={demo ? "見本の小説の題名" : "完成した小説の題名"}>
      {displayed.map((book, index) => {
        const { id, number, title } = book;
        const own = id !== null && id === ownBookId;
        const newest = !demo && index === 0;
        const label = <span className="book-spine-title vertical-type">{title}</span>;
        return <li className={`book-spine${newest ? " book-spine-newest" : ""}${own ? " book-spine-own" : ""}`} key={id ?? number}>
          {book.id !== null ? <button className="book-spine-face" type="button" aria-haspopup="dialog"
            onClick={() => setSelected(book)}>
            {own && <span className="book-spine-owner">あなたの小説</span>}
            {label}
          </button> : <div className="book-spine-face">{label}</div>}
        </li>;
      })}
    </ol> : <div className="shelf-empty">
      <p>{books ? "最初の一冊を待っています。" : failed ? "通信を確認しています。" : "仕上がった小説の題名が並びます。"}</p>
    </div>}
    {(!books?.length || demo) && <div className="shelf-controls">
      <button className="text-button" type="button" onClick={() => setDemo(!demo)}>
        {demo ? "展示の本棚に戻る" : "展示見本を見る"}
      </button>
    </div>}
    {selected && <BookReader key={`${selected.chapter ?? "first"}-${selected.id}`} book={selected} onClose={() => setSelected(null)}/>}
  </section>;
}
