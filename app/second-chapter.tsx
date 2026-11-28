"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { categories, genres } from "@/lib/story-data.mjs";
import type { Visit } from "@/lib/visit-types";
import { CameraScanner, displayCode, readCode } from "./scanning";
import { IdFigure } from "./visual";

type Candidate = { studentCode: string; studentName: string; temporary: boolean; reason: string };
type Chapter = {
  genreId: string; studentCode: string; studentName: string; temporary: boolean; title: string; sections: string[];
  imageStatus: "pending" | "rendering" | "ready" | "failed"; imageMessage: string | null;
  imageRetryable: boolean; imageUrl: string | null;
};
const subscribe = () => () => {};
const isClient = () => true;
const isServer = () => false;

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

function Booklet({ chapter, onCoverLoad, onCoverError }: {
  chapter: Chapter; onCoverLoad?: () => void; onCoverError?: () => void;
}) {
  return <div className="booklet">
    <div className="booklet-sheet">
      <div className="booklet-page booklet-cover">
        {chapter.imageUrl && <img src={chapter.imageUrl} alt="小説の表紙画像" onLoad={onCoverLoad} onError={onCoverError}/>}
        <h3>{chapter.title}</h3>
      </div>
      <div className="booklet-page booklet-back"><p>第二章</p></div>
    </div>
    <div className="booklet-sheet">
      <div className="booklet-page booklet-text"><p>{chapter.sections.slice(2).join("\n\n")}</p></div>
      <div className="booklet-page booklet-text"><p>{chapter.sections.slice(0, 2).join("\n\n")}</p></div>
    </div>
  </div>;
}

function AnimatedStory({ chapter }: { chapter: Chapter }) {
  const [visible, setVisible] = useState(0);
  const storyText = chapter.sections.join("");
  const characters = Array.from(storyText).length;
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const timer = window.setTimeout(() => setVisible(characters), 0);
      return () => window.clearTimeout(timer);
    }
    let index = 0;
    const timers: number[] = [];
    for (const [sectionIndex, section] of chapter.sections.entries()) {
      for (let charIndex = 0; charIndex < Array.from(section).length; charIndex++) {
        index++;
        const delay = index * 75 + (sectionIndex >= 2 ? 750 : 0) + sectionIndex * 450;
        const count = index;
        timers.push(window.setTimeout(() => setVisible((current) => Math.max(current, count)), delay));
      }
    }
    return () => timers.forEach(window.clearTimeout);
  }, [storyText, characters, chapter.sections]);
  return <section className="chapter-reading">
    <h2>{chapter.title}</h2>
    <div className="chapter-animated" aria-label="小説">
      {chapter.sections.map((section, index) => {
        const start = chapter.sections.slice(0, index).reduce((sum, item) => sum + Array.from(item).length, 0);
        return <p key={index} className={index === 2 ? "chapter-turn" : undefined}>
          {Array.from(section).slice(0, Math.max(0, visible - start)).join("")}
        </p>;
      })}
    </div>
    {visible < characters && <button className="text-button" type="button" onClick={() => setVisible(characters)}>全文を表示</button>}
    {visible >= characters && <p>全文を自由に読み返せます。</p>}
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
    <header><p className="eyebrow">第二章</p><h1>出会いから、小さな一冊を。</h1></header>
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
        <section className="chapter-step"><h2>表紙と小冊子</h2>
          <p>表紙画像の生成にはCloudflare Workers AIを使用します。利用枠を超えると料金が発生する場合があります。</p>
          {chapter.imageStatus !== "ready" && <button className="button button-secondary" type="button"
            disabled={busy || chapter.imageStatus === "rendering" || !chapter.imageRetryable}
            onClick={() => void cover()}>{busy || chapter.imageStatus === "rendering" ? "表紙を生成中" : "確認して表紙をつくる"}</button>}
          {chapter.imageMessage && <p className="feedback" role="status">{chapter.imageMessage}</p>}
          {chapter.imageUrl && <>
            <p>印刷プレビュー：A4横・両面印刷（短辺とじ）、中央で二つ折りにしてください。</p>
            <Booklet chapter={chapter} onCoverLoad={() => setLoadedCover(chapter.imageUrl ?? "")}
              onCoverError={() => { setLoadedCover(""); setError("表紙画像を読み込めませんでした。再読み込みしてください。"); }}/>
            <button className="button button-primary" type="button" disabled={!mounted || loadedCover !== chapter.imageUrl}
              onClick={() => window.print()}>印刷する</button>
            {mounted && createPortal(<div className="chapter-print-root"><Booklet chapter={chapter}/></div>, document.body)}
          </>}
        </section>
        <section className="chapter-step">
          <h2>学生に会いに行こう</h2>
          <p>できた小説を持って、{chapter.studentName}さん（{chapter.studentCode}）のところへ行って、見せてみてください。</p>
        </section>
      </>}
      <button className="text-button" type="button" disabled={busy} onClick={reset}>別のIDを読み取る</button>
    </>}
    {error && <p className="feedback" role="alert">{error}</p>}
  </div>;
}
