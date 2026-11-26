"use client";

import { useEffect, useState } from "react";
import type { Book, Story } from "@/lib/visit-types";
import { visitorKey } from "./experience-parts";
import { Modal, readCode } from "./scanning";
import { Reading } from "./scene";
import { genres, legacyGenreIds } from "@/lib/story-data.mjs";
import { genreArtworkStyle } from "@/lib/genre-artwork";
import { useGenres } from "./use-genres";
import { Icon } from "./visual";
import { BookVideo, type BookVideoState } from "./book-video";
import type { PreviewSections } from "./story-preview";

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

type OpenEdition = BookVideoState & {
  story: Story;
  code: string;
  genre: string;
  genreId: string | null;
  imageUrl: string | null;
  videoSections?: PreviewSections;
};

function savedCode() {
  try {
    return readCode(localStorage.getItem(visitorKey) ?? "", "session");
  } catch {
    return "";
  }
}

function BookReader({ book, onClose }: { book: Book; onClose: () => void }) {
  const [edition, setEdition] = useState<OpenEdition | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const genresCatalog = useGenres();
  const genreId = book.genreId
    ?? Object.entries(genres).find(([, [label]]) => label === book.genre)?.[0]
    ?? legacyGenreIds[book.genre]
    ?? null;
  const genreBackgrounds = genreId ? genresCatalog?.[genreId]?.backgrounds : undefined;
  const coverStyle = genreArtworkStyle(genreId, book.id, genreBackgrounds);

  async function openBook() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/books/${book.id}/edition`, { cache: "no-store" });
      const data = await response.json() as { visit?: {
        final: Story; code: string; genre: string; genreId: string | null; imageUrl: string | null; videoSections?: PreviewSections;
      } & BookVideoState; error?: string };
      if (!response.ok || !data.visit?.final) {
        throw new Error(data.error || "小説を開けませんでした。");
      }
      setEdition({
        story: data.visit.final,
        code: data.visit.code,
        genre: data.visit.genre,
        genreId: data.visit.genreId,
        imageUrl: data.visit.imageUrl,
        videoSections: data.visit.videoSections,
        remotionVideoStatus: data.visit.remotionVideoStatus,
        remotionVideoMessage: data.visit.remotionVideoMessage,
        remotionVideoUrl: data.visit.remotionVideoUrl,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "小説を開けませんでした。");
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={edition ? "出会いの本棚" : book.title} wide={Boolean(edition)} onClose={onClose}>
    {edition ? <>
      <p className="book-byline"><strong>{edition.story ? book.author : ""}さん</strong>が作った
        <strong>「{edition.genre}」</strong>の小説です。</p>
      <Reading story={edition.story} visit={edition} stage="完成した小説" final/>
      <BookVideo bookId={book.id} initial={edition} poster={edition.imageUrl}
        story={edition.story} sections={edition.videoSections}/>
    </> : <>
      <div className={`book-cover-preview${book.coverUrl ? " book-cover-preview-generated" : ""}`}
        data-genre={genreId ?? undefined} style={coverStyle}>
        {book.coverUrl && <img className="book-cover-preview-image" src={book.coverUrl}
          alt={`${book.title}の生成カバー`} />}
        <Icon name="spark" size={24}/>
        <p className="vertical-type">{book.title}</p>
        <span>{book.genre}</span>
      </div>
      <p className="book-byline"><strong>{book.author}さん</strong>が作った
        <strong>「{book.genre}」</strong>の小説です。</p>
      <button className="button button-primary full-width" type="button" disabled={busy} onClick={() => void openBook()}>
        {busy ? "小説を開いています" : "小説を開く"}
      </button>
      {error && <p className="feedback" role="alert">{error}</p>}
    </>}
  </Modal>;
}

export function Bookshelf() {
  const [books, setBooks] = useState<Book[] | null>(null);
  const [ownBookId, setOwnBookId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Book | null>(null);
  const [failed, setFailed] = useState(false);
  const [demo, setDemo] = useState(false);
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
        const response = await fetch("/api/books", { cache: "no-store", headers });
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
  }, []);

  const displayed = demo ? samples : books || [];

  return <section className="bookshelf" aria-labelledby="bookshelf-title">
    <header className="bookshelf-heading">
      <div>
        <span>克×進</span>
        <h1 id="bookshelf-title">出会いの本棚</h1>
      </div>
      <p>{demo ? "展示見本" : books ? `完成した小説　${books.length}冊` : failed ? "本棚を読み込み直しています" : "本棚を開いています"}
        {!demo && Boolean(books?.length) && <small>題名を押して読む</small>}
      </p>
    </header>
    {displayed.length ? <ol className="spine-shelf" aria-label={demo ? "見本の小説の題名" : "完成した小説の題名"}>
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
    {selected && <BookReader key={selected.id} book={selected} onClose={() => setSelected(null)}/>}
  </section>;
}
