"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { categories, genres } from "@/lib/story-data.mjs";
import type { Visit } from "@/lib/visit-types";
import { CameraScanner, displayCode, readCode } from "./scanning";
import { IdFigure } from "./visual";
import { Bookshelf } from "./bookshelf";

type Candidate = { studentCode: string; studentName: string; temporary: boolean; reason: string };
type Chapter = {
  genreId: string; studentCode: string; studentName: string; temporary: boolean; title: string; sections: string[];
  imageStatus: "pending" | "rendering" | "ready" | "failed"; imageMessage: string | null;
  imageRetryable: boolean; imageUrl: string | null;
};
const subscribe = () => () => {};
const isClient = () => true;
const isServer = () => false;
const motionQuery = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (onChange: () => void) => {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};
const prefersReducedMotion = () => window.matchMedia(motionQuery).matches;

export async function chapterRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: "no-store", ...init });
  let data: T & { error?: string };
  try {
    data = await response.json() as T & { error?: string };
  } catch {
    throw new Error(`サーバーの応答を読み取れませんでした（HTTP ${response.status}）。`);
  }
  if (!data || typeof data !== "object") {
    throw new Error(`サーバーの応答が正しくありません（HTTP ${response.status}）。`);
  }
  if (!response.ok) throw new Error(data.error || "通信できませんでした。");
  return data;
}

export function Receipt({ chapter, onCoverLoad, onCoverError }: {
  chapter: Chapter; onCoverLoad?: () => void; onCoverError?: () => void;
}) {
  return <article className="chapter-receipt" aria-label="レシート印刷プレビュー">
    {chapter.imageUrl && <img src={chapter.imageUrl} alt="小説の表紙画像" onLoad={onCoverLoad} onError={onCoverError}/>}
    <h3>{chapter.title}</h3>
    <div className="chapter-receipt-story">{chapter.sections.map((section, index) => <p key={index}>{section}</p>)}</div>
  </article>;
}

export function chapterMotionScenes(sections: string[]) {
  return sections.flatMap((section, index) => {
    const characters = Array.from(section);
    return Array.from({ length: Math.ceil(characters.length / 32) }, (_, part) => ({
      text: characters.slice(part * 32, (part + 1) * 32).join(""),
      turn: index === 2,
      sectionStart: part === 0
    }));
  });
}

function AnimatedStory({ chapter }: { chapter: Chapter }) {
  const [playing, setPlaying] = useState(true);
  const [cursor, setCursor] = useState({ section: 0, visible: 0 });
  const readingRef = useRef<HTMLElement>(null);
  const reducedMotion = useSyncExternalStore(subscribeMotion, prefersReducedMotion, isServer);
  const storyText = chapter.sections.join("\n\n");
  const sections = useMemo(() => storyText.split("\n\n"), [storyText]);
  const scenes = useMemo(() => chapterMotionScenes(sections), [sections]);
  useEffect(() => {
    if (!window.matchMedia(motionQuery).matches) readingRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, []);
  useEffect(() => {
    if (!playing) return;
    let timer: number;
    if (reducedMotion) {
      timer = window.setTimeout(() => setPlaying(false), 0);
    } else {
      const characters = scenes.map((scene) => Array.from(scene.text));
      const fast = ["adventure", "science", "surreal"].includes(chapter.genreId);
      const slow = ["mystery", "suspense", "horror", "philosophy"].includes(chapter.genreId);
      let section = 0;
      let visible = 0;
      const advance = () => {
        if (visible < characters[section].length) {
          const character = characters[section][visible++];
          setCursor({ section, visible });
          const pause = /[。！？]/u.test(character) ? 320 : /[、，]/u.test(character) ? 140 : 0;
          timer = window.setTimeout(advance, (fast ? 65 : slow ? 110 : 85) + pause);
        } else if (section < characters.length - 1) {
          timer = window.setTimeout(() => {
            section++;
            visible = 0;
            setCursor({ section, visible });
            timer = window.setTimeout(advance, scenes[section].turn && scenes[section].sectionStart ? 650 : 300);
          }, 1200);
        } else {
          timer = window.setTimeout(() => setPlaying(false), 1500);
        }
      };
      timer = window.setTimeout(advance, 350);
    }
    return () => window.clearTimeout(timer);
  }, [playing, scenes, chapter.genreId, reducedMotion]);

  function replay() {
    setCursor({ section: 0, visible: 0 });
    setPlaying(true);
  }

  return <section className="chapter-reading" ref={readingRef}>
    <h2>{chapter.title}</h2>
    {playing ? <>
      <div className="chapter-motion-stage" data-genre={chapter.genreId} data-turn={scenes[cursor.section]?.turn} aria-hidden="true">
        <p className="chapter-motion-text" key={cursor.section}>
          {Array.from(scenes[cursor.section]?.text ?? "").slice(0, cursor.visible).map((character, index) =>
            <span className="chapter-motion-character" key={index}>{character}</span>)}
        </p>
      </div>
      <p className="sr-only">小説の演出中です。「全文を表示」で小説を読めます。</p>
      <button className="text-button" type="button" onClick={() => setPlaying(false)}>全文を表示</button>
    </> : <>
      <div className="chapter-full-scroll" tabIndex={0} aria-label="小説全文">
        <div className="chapter-full-story">
          {sections.map((section, index) => <p key={index}>{section}</p>)}
        </div>
      </div>
      <p>全文を自由に読み返せます。横にスクロールしてお読みください。</p>
      {!reducedMotion &&
        <button className="text-button" type="button" onClick={replay}>もう一度見る</button>}
    </>}
  </section>;
}

export function SecondChapterBooth({ incomingCode = "" }: { incomingCode?: string }) {
  const [input, setInput] = useState(incomingCode ? displayCode(incomingCode) : "");
  const [camera, setCamera] = useState(false);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [genreId, setGenreId] = useState("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [studentCode, setStudentCode] = useState("");
  const [demo, setDemo] = useState(false);
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [busy, setBusy] = useState(Boolean(incomingCode));
  const [error, setError] = useState("");
  const [loadedCover, setLoadedCover] = useState("");
  const mounted = useSyncExternalStore(subscribe, isClient, isServer);
  const initialRead = useRef(false);
  const base = visit ? `/api/visits/${visit.code}/second-chapter` : "";

  useEffect(() => {
    if (!base || chapter?.imageStatus !== "rendering") return;
    let active = true;
    const timer = window.setInterval(() => {
      void chapterRequest<{ chapter: Chapter | null }>(base).then((result) => {
        if (active) setChapter(result.chapter);
      }).catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "表紙の状態を確認できませんでした。");
      });
    }, 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [base, chapter?.imageStatus]);

  const load = useCallback(async (text: string) => {
    const code = readCode(text, "session");
    setCamera(false);
    setError("");
    if (!code) { setError("受付コードを確認してください。"); setBusy(false); return; }
    setBusy(true);
    try {
      const data = await chapterRequest<{ visit: Visit; chapter: Chapter | null; message?: string }>(`/api/visits/${code}/second-chapter`);
      setVisit(data.visit);
      setChapter(data.chapter);
      if (data.message) setError(data.message);
      setInput(displayCode(code));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "IDを読み取れませんでした。");
    } finally { setBusy(false); }
  }, []);
  useEffect(() => {
    if (!incomingCode || initialRead.current) return;
    initialRead.current = true;
    window.history.replaceState(null, "", "/?view=second");
    void load(incomingCode);
  }, [incomingCode, load]);
  async function recommend(id: string) {
    setGenreId(id);
    setCandidates([]);
    setStudentCode("");
    setError("");
    setBusy(true);
    try {
      const result = await chapterRequest<{ candidates: Candidate[] }>(`${base}?genre=${encodeURIComponent(id)}${demo ? "&demo=1" : ""}`);
      setCandidates(result.candidates);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "推薦を取得できませんでした。");
    } finally { setBusy(false); }
  }
  async function create() {
    setBusy(true);
    setError("");
    try {
      const result = await chapterRequest<{ chapter: Chapter }>(base, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ genreId, studentCode, demo })
      });
      setChapter(result.chapter);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "小説を作れませんでした。");
    } finally { setBusy(false); }
  }
  async function cover() {
    setBusy(true);
    setError("");
    try {
      const result = await chapterRequest<{ chapter: Chapter }>(`${base}/image`, { method: "POST" });
      setChapter(result.chapter);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "表紙を作れませんでした。");
      try {
        const latest = await chapterRequest<{ chapter: Chapter | null }>(base);
        setChapter(latest.chapter);
      } catch (refreshError) {
        setError(`${cause instanceof Error ? cause.message : "表紙を作れませんでした。"} ${refreshError instanceof Error ? refreshError.message : "状態を確認できませんでした。"}`);
      }
    } finally { setBusy(false); }
  }
  function reset() {
    setVisit(null); setChapter(null); setGenreId(""); setCandidates([]); setStudentCode(""); setInput(""); setError(""); setDemo(false);
  }

  return <div className="chapter-booth">
    <header><p className="eyebrow">第二章</p><h1>出会いから、小さな物語を。</h1></header>
    {!visit ? <section className="chapter-step">
      <h2>受付のIDを読み取る</h2>
      <p>受付で作ったQRコードをかざしてください。</p>
      {camera ? <CameraScanner onRead={(text) => void load(text)} onClose={() => setCamera(false)}/> :
        <button className="button button-primary" type="button" disabled={busy} onClick={() => setCamera(true)}>カメラを開く</button>}
      <form className="code-form" onSubmit={(event) => { event.preventDefault(); void load(input); }}>
        <label htmlFor="chapter-code">受付コード</label>
        <div className="code-input-row">
          <input id="chapter-code" value={input} onChange={(event) => setInput(event.currentTarget.value)}
            autoCapitalize="characters" autoComplete="off" placeholder="5文字−5文字"/>
          <button className="button button-secondary" disabled={busy} type="submit">IDを開く</button>
        </div>
      </form>
    </section> : <>
      <section className="chapter-id">
        <IdFigure picks={visit.selections}/><div><h2>{visit.name}さんのID</h2>
          <ul>{categories.map(({ id, label, choices }) => <li key={id}>{label}：{choices.find(([key]) => key === visit.selections[id])?.[1]}</li>)}</ul>
        </div>
      </section>
      {!chapter ? <>
        <section className="chapter-step">
          <label><input type="checkbox" checked={demo} disabled={busy} onChange={(event) => {
            setDemo(event.currentTarget.checked); setGenreId(""); setCandidates([]); setStudentCode(""); setError("");
          }}/> デモモード：仮の学生プロフィールを推薦に含める</label>
          <p>試作用です。小説はIDごとに1作品保存されるため、試作用のIDを使ってください。</p>
        </section>
        <section className="chapter-step"><h2>どんなジャンルの小説をつくりますか？</h2>
          <div className="chapter-genres">{Object.entries(genres).map(([id, [label, description]]) =>
            <button type="button" key={id} disabled={busy} aria-pressed={genreId === id}
              onClick={() => void recommend(id)}><strong>{label}</strong><span>{description}</span></button>)}</div>
        </section>
        {candidates.length > 0 && <section className="chapter-step">
          <h2>おすすめの学生</h2>
          <div className="chapter-candidates">{candidates.map((candidate) =>
            <label key={candidate.studentCode} className="chapter-candidate">
              <input type="radio" name="student" value={candidate.studentCode}
                checked={studentCode === candidate.studentCode} onChange={() => setStudentCode(candidate.studentCode)}/>
              <strong>{candidate.studentName}（{candidate.studentCode}）{candidate.temporary && "［仮データ］"}</strong>
              <p>{candidate.reason}</p>
            </label>)}</div>
          <button className="button button-primary" type="button" disabled={!studentCode || busy}
            onClick={() => void create()}>{busy ? "小説をつくっています" : "小説をつくる"}</button>
        </section>}
      </> : <>
        {chapter.temporary && <p className="feedback">仮の学生プロフィールを使った小説です。</p>}
        <AnimatedStory chapter={chapter}/>
        <section className="chapter-step"><h2>表紙とレシート印刷</h2>
          <p>表紙画像の生成にはCloudflare Workers AIを使用します。利用枠を超えると料金が発生する場合があります。</p>
          {chapter.imageStatus !== "ready" && <button className="button button-secondary" type="button"
            disabled={busy || chapter.imageStatus === "rendering" || !chapter.imageRetryable}
            onClick={() => void cover()}>{busy || chapter.imageStatus === "rendering" ? "表紙を生成中" : "確認して表紙をつくる"}</button>}
          {chapter.imageMessage && <p className="feedback" role="status">{chapter.imageMessage}</p>}
          {chapter.imageUrl && <>
            <p>印刷プレビュー：58 mmのレシート用紙に、表紙・題名・本文を片面で続けて印刷します。本文は読みやすい横書きです。</p>
            <p>印刷画面で58 mmロール紙、倍率100%、ヘッダー・フッターなしを選んでください。プリンターによって設定や印刷結果が異なるため、事前に試し刷りしてください。</p>
            <Receipt chapter={chapter} onCoverLoad={() => setLoadedCover(chapter.imageUrl ?? "")}
              onCoverError={() => { setLoadedCover(""); setError("表紙画像を読み込めませんでした。再読み込みしてください。"); }}/>
            <button className="button button-primary" type="button" disabled={!mounted || loadedCover !== chapter.imageUrl}
              onClick={() => window.print()}>印刷する</button>
            {mounted && createPortal(<div className="chapter-print-root"><Receipt chapter={chapter}/></div>, document.body)}
          </>}
        </section>
        <section className="chapter-step">
          <h2>学生に会いに行こう</h2>
          <p>できた小説を持って、{chapter.studentName}さん（{chapter.studentCode}）のところへ行って、見せてみてください。</p>
        </section>
      </>}
      <button className="text-button" type="button" disabled={busy} onClick={reset}>別のIDを読み取る</button>
    </>}
    <Bookshelf variant="contents"/>
    {error && <p className="feedback" role="alert">{error}</p>}
  </div>;
}
