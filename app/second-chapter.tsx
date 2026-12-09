"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal, flushSync } from "react-dom";
import { categories } from "@/lib/story-data.mjs";
import { studentCategories, studentChoiceLabel, validStoredStudentSelections } from "@/lib/student-profiles.mjs";
import type { Visit } from "@/lib/visit-types";
import { CameraScanner, displayCode, parseSessionCode, QrCode, readCode } from "./scanning";
import { FlowerArtwork, IdFigure } from "./visual";
import { Bookshelf } from "./bookshelf";
import { VisitPass } from "./exhibition-components";

type Candidate = {
  studentCode: string; studentName: string; selections: Record<string, string>;
  temporary: boolean; reason: string; profileIntroduction: string; hanakotaba: string | null; flowers: string;
};
const memorySuggestions = [
  "誰かと一緒に笑った時間",
  "友達と帰り道を歩いた日",
  "家族と食卓を囲んだ日",
  "誰かに励ましてもらったこと",
  "大切な人に気持ちを伝えた日",
  "夢中になって何かを作った時間",
  "初めてのことに挑戦した日",
  "季節の変化を感じた瞬間",
  "思いがけない贈り物をもらった日",
  "何気ない一日が特別に感じたこと"
];
type Chapter = {
  studentCode: string; studentName: string; studentBooth?: string | null; temporary: boolean; fallback?: boolean; title: string; sections: string[];
  poem?: { status: "generating" | "ready" | "failed"; text?: string; message?: string } | null;
  imageStatus: "pending" | "rendering" | "ready" | "failed"; imageMessage: string | null;
  imageRetryable: boolean; imageUrl: string | null;
};
const subscribe = () => () => {};
const isClient = () => true;
const isServer = () => false;
const motionQuery = "(prefers-reduced-motion: reduce)";
const receptionHref = "/?view=visitor";
const studentChoice = (categoryId: string, value: string) =>
  studentChoiceLabel(categoryId, value);
const subscribeMotion = (onChange: () => void) => {
  const media = window.matchMedia(motionQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
};
const prefersReducedMotion = () => window.matchMedia(motionQuery).matches;

class ChapterRequestError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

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
  if (!response.ok) throw new ChapterRequestError(data.error || "通信できませんでした。", response.status);
  return data;
}
function StudentVisit({ chapter }: { chapter: Chapter }) {
  return <p className="student-visit-message">
    {chapter.studentName}さんのところに行ってみてください。
    {chapter.studentBooth ? `ブース番号は${chapter.studentBooth}です。` : "ブース番号はスタッフにお尋ねください。"}
  </p>;
}

export function Receipt({ chapter, onCoverLoad, onCoverError }: {
  chapter: Chapter; onCoverLoad?: () => void; onCoverError?: () => void;
}) {
  return <article className="chapter-receipt" aria-label="レシート印刷プレビュー">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {chapter.imageUrl && <img src={chapter.imageUrl} alt="小説の表紙画像" onLoad={onCoverLoad} onError={onCoverError}/>}
    <h3>{chapter.title}</h3>
    {chapter.fallback && <p>Gemini生成ではなく、応答がなかったため自動作成した小説です。</p>}
    <div className="chapter-receipt-story">{chapter.sections.map((section, index) => <p key={index}>{section}</p>)}</div>
    <StudentVisit chapter={chapter}/>
  </article>;
}

export function PoemReceipt({ text, title = "思い出の詩" }: { text: string; title?: string }) {
  return <article className="chapter-receipt" aria-label="詩のレシート">
    <h3>{title}</h3>
    <p className="chapter-receipt-story poem-receipt-text">{text}</p>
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
      let section = 0;
      let visible = 0;
      const advance = () => {
        if (visible < characters[section].length) {
          const character = characters[section][visible++];
          setCursor({ section, visible });
          const pause = /[。！？]/u.test(character) ? 320 : /[、，]/u.test(character) ? 140 : 0;
          timer = window.setTimeout(advance, 85 + pause);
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
  }, [playing, scenes, reducedMotion]);

  function replay() {
    setCursor({ section: 0, visible: 0 });
    setPlaying(true);
  }

  return <section className="chapter-reading" ref={readingRef}>
    <h2>{chapter.title}</h2>
    {playing ? <>
      <div className="chapter-motion-stage" data-turn={scenes[cursor.section]?.turn} aria-hidden="true">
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
    <StudentVisit chapter={chapter}/>
  </section>;
}

export function LegacySecondChapterBooth({ incomingCode = "" }: { incomingCode?: string }) {
  const [input, setInput] = useState(incomingCode ? displayCode(incomingCode) : "");
  const [camera, setCamera] = useState(false);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [busy, setBusy] = useState(Boolean(incomingCode));
  const [error, setError] = useState("");
  const [loadedCover, setLoadedCover] = useState("");
  const [poemBusy, setPoemBusy] = useState(false);
  const [poemError, setPoemError] = useState("");
  const [printTarget, setPrintTarget] = useState<"novel" | "poem">("novel");
  const [memoryChoice, setMemoryChoice] = useState("");
  const [memoryText, setMemoryText] = useState("");
  const mounted = useSyncExternalStore(subscribe, isClient, isServer);
  const initialRead = useRef(false);
  const currentPoemBase = useRef("");
  const poemRequest = useRef("");
  const base = visit ? `/api/visits/${visit.code}/second-chapter` : "";

  useEffect(() => {
    const resetPrintTarget = () => setPrintTarget("novel");
    window.addEventListener("afterprint", resetPrintTarget);
    return () => window.removeEventListener("afterprint", resetPrintTarget);
  }, []);

  function print(target: "novel" | "poem") {
    flushSync(() => setPrintTarget(target));
    window.print();
  }

  useEffect(() => {
    currentPoemBase.current = base;
    return () => { currentPoemBase.current = ""; };
  }, [base]);

  async function generatePoem(memory: string) {
    if (!base || poemRequest.current === base) return;
    poemRequest.current = base;
    setPoemBusy(true);
    setPoemError("");
    try {
      const result = await chapterRequest<{ chapter: Chapter }>(`${base}/poem`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memory })
      });
      if (currentPoemBase.current === base) setChapter((current) => current && { ...current, poem: result.chapter.poem });
    } catch (cause) {
      if (currentPoemBase.current === base) setPoemError(cause instanceof Error ? cause.message : "詩を生成できませんでした。");
    } finally {
      if (poemRequest.current === base) poemRequest.current = "";
      if (currentPoemBase.current === base) setPoemBusy(false);
    }
  }

  useEffect(() => {
    if (!base || chapter?.poem?.status !== "generating") return;
    let active = true;
    const timer = window.setInterval(() => {
      void chapterRequest<{ chapter: Chapter | null }>(base).then((result) => {
        if (active && result.chapter) {
          setPoemError("");
          setChapter((current) => current && {
            ...current, poem: current.poem?.status === "ready" ? current.poem : result.chapter?.poem
          });
        }
      }).catch((cause: unknown) => {
        if (active) setPoemError(cause instanceof Error ? cause.message : "詩の状態を確認できませんでした。");
      });
    }, 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [base, chapter?.poem?.status]);

  useEffect(() => {
    if (!base || chapter?.imageStatus !== "rendering") return;
    let active = true;
    const timer = window.setInterval(() => {
      void chapterRequest<{ chapter: Chapter | null }>(base).then((result) => {
        if (active) setChapter((current) => result.chapter && {
          ...result.chapter, poem: current?.poem?.status === "ready" ? current.poem : result.chapter.poem
        });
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
  async function cover() {
    setBusy(true);
    setError("");
    try {
      const result = await chapterRequest<{ chapter: Chapter }>(`${base}/image`, { method: "POST" });
      setChapter((current) => ({
        ...result.chapter, poem: current?.poem?.status === "ready" ? current.poem : result.chapter.poem
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "表紙を作れませんでした。");
      try {
        const latest = await chapterRequest<{ chapter: Chapter | null }>(base);
        setChapter((current) => latest.chapter && {
          ...latest.chapter, poem: current?.poem?.status === "ready" ? current.poem : latest.chapter.poem
        });
      } catch (refreshError) {
        setError(`${cause instanceof Error ? cause.message : "表紙を作れませんでした。"} ${refreshError instanceof Error ? refreshError.message : "状態を確認できませんでした。"}`);
      }
    } finally { setBusy(false); }
  }
  function reset() {
    setVisit(null); setChapter(null); setInput(""); setError("");
    setPoemError(""); setPoemBusy(false); setMemoryChoice(""); setMemoryText("");
  }

  if (visit && !chapter) return <div className="chapter-booth">
    <p>{error || "このIDに保存された第二章の小説はありません。"}</p>
    <button className="text-button" type="button" onClick={reset}>別のIDを読み取る</button>
  </div>;

  return <div className="chapter-booth">
    <header className="chapter-heading">
      <p className="eyebrow">第二章 <span>/</span> CHAPTER TWO</p>
      <h1>保存された<br/>小説を読む。</h1>
      <p>あなたのIDをひらいて、以前の小説を読み返せます。</p>
    </header>
    {!visit ? <div className="chapter-intro-grid">
      <section className="chapter-contents-panel">
        <h2>みんなの小説</h2>
        <p>出会いが重なるたび、物語は広がっていく。</p>
        <Bookshelf variant="contents"/>
      </section>
      <div>
        <section className="chapter-step chapter-scan-card">
          <span className="chapter-step-number">01</span>
          <h2>来場者のIDを読み取る</h2>
          <p>受付でもらったQRコードをかざしてください。<br/>あなたのIDと、選んだ言葉を読み込みます。</p>
          {camera ? <CameraScanner onRead={(text) => void load(text)} onClose={() => setCamera(false)}/> :
            <button className="button button-primary full-width" type="button" disabled={busy} onClick={() => setCamera(true)}>QRコードを読み取る　→</button>}
          <form className="code-form" onSubmit={(event) => { event.preventDefault(); void load(input); }}>
            <label htmlFor="chapter-code">または、受付コードを入力</label>
            <input id="chapter-code" value={input} onChange={(event) => setInput(event.currentTarget.value)}
              autoCapitalize="characters" autoComplete="off" placeholder="例：37VP4-VTKT6"/>
            <button className="button button-secondary full-width" disabled={busy} type="submit">このIDで進む　→</button>
          </form>
        </section>
        <p className="chapter-reception-link">まだIDをつくっていませんか？<br/><a href={receptionHref}>受付・来場者ページでIDをつくる　↗</a></p>
        <p className="chapter-flow-note">保存された小説はそのまま読み返せます。</p>
      </div>
    </div> : <>
      <section className="chapter-id">
        <IdFigure picks={visit.selections}/><div className="chapter-id-content"><h2>{visit.name}さんのID</h2>
          <ul>{categories.map(({ id, label, choices }) => <li key={id}><span>{label}</span>
            <strong>{choices.find(([key]) => key === visit.selections[id])?.[1]}</strong></li>)}</ul>
        </div>
      </section>
      {chapter && <>
        {chapter.temporary && <p className="feedback">仮の学生プロフィールを使った小説です。</p>}
        {chapter.fallback && <p className="feedback" role="status">Gemini生成ではなく、応答がなかったため自動作成した小説を表示しています。</p>}
        <div className="chapter-story-layout">
          <div>
            <AnimatedStory chapter={chapter}/>
            <section className="chapter-poem" aria-label="短い詩">
              <p className="eyebrow">あなたのための言葉</p>
              <h2>もうひとつの表現</h2>
              {chapter.poem?.status === "ready" && <>
                <p className="chapter-poem-text">{chapter.poem.text}</p>
                <button className="button button-secondary chapter-poem-print" type="button" disabled={!mounted || !chapter.poem.text}
                  onClick={() => print("poem")}>詩を印刷する</button>
                {mounted && printTarget === "poem" && chapter.poem.text && createPortal(
                  <div className="poem-print-root"><PoemReceipt text={chapter.poem.text}/></div>, document.body
                )}
              </>}
              {(poemBusy || chapter.poem?.status === "generating") && <p role="status">詩をつくっています。</p>}
              {(poemError || chapter.poem?.status === "failed") && !poemBusy && <>
                <p className="feedback" role="alert">{poemError || chapter.poem?.message}</p>
              </>}
              {chapter.poem?.status !== "ready" && chapter.poem?.status !== "generating" && !poemBusy &&
                <form className="chapter-memory" onSubmit={(event) => {
                  event.preventDefault();
                  void generatePoem(memoryText.trim() || memoryChoice);
                }}>
                  <p>詩にしたい思い出を一つ選ぶか、自由に書いてください。選んだ学生の個性と合わせて詩を作ります。入力しなくても進めます。</p>
                  <fieldset>
                    <legend>思い出を選ぶ</legend>
                    <div className="chapter-memory-options">
                      {memorySuggestions.map((memory) => <label key={memory} className="chapter-memory-option">
                        <input type="radio" name="poem-memory" value={memory} checked={memoryChoice === memory}
                          onChange={() => { setMemoryChoice(memory); setMemoryText(""); }}/>
                        <span>{memory}</span>
                      </label>)}
                    </div>
                  </fieldset>
                  <label htmlFor="poem-memory-text">または、思い出を自由に書く（120文字以内）</label>
                  <textarea id="poem-memory-text" rows={3} maxLength={120} value={memoryText}
                    placeholder="例：友達と帰り道に話したこと"
                    onChange={(event) => { setMemoryText(event.currentTarget.value); setMemoryChoice(""); }}/>
                  <p className="chapter-memory-note">名前などの個人情報は書かないでください。思い出と学生のプロフィールはGeminiへ送信されます。思い出の入力自体は保存されませんが、保存される詩に内容が含まれることがあります。</p>
                  <div className="chapter-memory-actions">
                    <button className="button button-primary" type="submit" disabled={!memoryChoice && !memoryText.trim()}>
                      思い出から詩をつくる
                    </button>
                    <button className="text-button" type="button" onClick={() => void generatePoem("")}>
                      思い出を入力せずにつくる
                    </button>
                  </div>
                </form>}
            </section>
          </div>
          <aside className="chapter-takeaway">
            <div className="chapter-takeaway-cover">
              {chapter.imageUrl ? <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={chapter.imageUrl} alt={`${chapter.title}の表紙画像`}/>
              </> :
                <div><span>克 × 進</span><strong>{chapter.title}</strong></div>}
            </div>
            <h2>物語を、あなたのもとへ。</h2>
            <p>今日の出会いを、読み返せるかたちに。小説を保存してお持ち帰りください。</p>
            {chapter.imageStatus !== "ready" && <button className="button button-primary full-width" type="button"
              disabled={busy || chapter.imageStatus === "rendering" || !chapter.imageRetryable}
              onClick={() => void cover()}>{busy || chapter.imageStatus === "rendering" ? "表紙を準備しています" : "小説を持ち帰る　↓"}</button>}
            {chapter.imageMessage && <p className="feedback" role="status">{chapter.imageMessage}</p>}
            {chapter.imageUrl && <>
              <p className="chapter-print-note">印刷画面で58 mmロール紙、倍率100%、ヘッダー・フッターなしを選んでください。</p>
              <Receipt chapter={chapter} onCoverLoad={() => setLoadedCover(chapter.imageUrl ?? "")}
                onCoverError={() => { setLoadedCover(""); setError("表紙画像を読み込めませんでした。再読み込みしてください。"); }}/>
              <button className="button button-secondary full-width" type="button" disabled={!mounted || loadedCover !== chapter.imageUrl}
                onClick={() => print("novel")}>印刷する</button>
              {mounted && printTarget === "novel" && createPortal(<div className="chapter-print-root"><Receipt chapter={chapter}/></div>, document.body)}
            </>}
          </aside>
        </div>
        <p>{chapter.studentName}さんのところに行ってみてください。</p>
      </>}
      <button className="text-button" type="button" disabled={busy} onClick={reset}>別のIDを読み取る</button>
    </>}
    {error && <p className="feedback" role="alert">{error}</p>}
  </div>;
}
type PoemWork = {
  status: "generating" | "ready" | "failed";
  studentCode: string; studentName: string; studentBooth: string; temporary: boolean;
  studentSelections: Record<string, string>; title?: string; text?: string; message?: string;
};
type ExternalVisitorProfile = {
  code: string;
  visitorName: string;
  hanakotaba: string | null;
  flowers: string | null;
  selections: Record<string, string>;
  profileInformation: unknown;
};
type PoemStage = "opening" | "scan" | "create-id" | "id-pass" | "external-id" | "explanation" | "students" | "memory" | "loading" | "result";
function PoemFlower({ picks, student = false }: { picks: Record<string, string>; student?: boolean }) {
  const options = student ? studentCategories : categories;
  const valid = student
    ? validStoredStudentSelections(picks)
    : options.every(({ id, choices }) => choices.some(([key]) => key === picks[id]));
  return valid ? <FlowerArtwork/> : <IdFigure picks={picks} student={student}/>;
}

function OfficialVisitorFlower({ visitorCode, alt = "Visitor flower" }: { visitorCode: string; alt?: string }) {
  const flowerUrl = `https://visitor-id-system-zeta.vercel.app/api/flower/${encodeURIComponent(visitorCode)}`;
  return <img className="official-visitor-flower" src={flowerUrl} alt={alt}/>;
}

function profileInformationRows(value: unknown): Array<[string, string]> {
  if (typeof value === "string" && value.trim()) return [["プロフィール", value]];
  const rows: Array<[string, string]> = [];
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      if (typeof item === "string" && item.trim()) rows.push([String(index + 1), item]);
    });
    return rows;
  }
  if (!value || typeof value !== "object") return rows;
  for (const [label, item] of Object.entries(value)) {
    if (typeof item === "string" && item.trim()) rows.push([label, item]);
    else if (typeof item === "number" || typeof item === "boolean") rows.push([label, String(item)]);
  }
  return rows;
}

function splitHanakotaba(value: string | null) {
  const text = value?.trim() ?? "";
  const withoutLabel = text.replace(/^\s*(?:\[花言葉\]|【花言葉】)\s*/u, "");
  const personMarker = /\s*(?:\[この花が表す人\]|【この花が表す人】)\s*/u;
  const match = personMarker.exec(withoutLabel);
  if (!match || match.index === undefined) return { title: withoutLabel, description: "" };
  return {
    title: withoutLabel.slice(0, match.index).trim(),
    description: withoutLabel.slice(match.index + match[0].length).trim()
  };
}

function ExternalVisitorResult({ visitor, onReset, onNext, busy }: {
  visitor: ExternalVisitorProfile; onReset: () => void; onNext: () => void; busy: boolean;
}) {
  const meaning = splitHanakotaba(visitor.hanakotaba);
  return <section className="poem-id-result">
    <h1 className="poem-id-heading">{visitor.visitorName}さんのID</h1>
    <div className="poem-id-layout">
      <div className="poem-id-result-flower">
        <div className="poem-id-flower"><OfficialVisitorFlower visitorCode={visitor.code}/></div>
        {visitor.flowers && <p className="poem-id-flower-name">{visitor.flowers}</p>}
      </div>
      <div className="poem-id-result-content">
        <p className="poem-id-label">花言葉</p>
        <h2 className="poem-id-hanakotaba">{meaning.title || "—"}</h2>
        {meaning.description && <p className="poem-id-description">{meaning.description}</p>}
        <div className="poem-id-traits">
          {categories.map(({ id, label, choices }) => {
            const value = choices.find(([key]) => key === visitor.selections[id])?.[1] ?? visitor.selections[id];
            return <div className="poem-id-trait" key={id}>
              <span className="poem-id-trait-label">{label}</span>
              <span className="poem-id-trait-line" aria-hidden="true"/>
              <span className="poem-id-trait-value">{value}</span>
            </div>;
          })}
          {profileInformationRows(visitor.profileInformation).map(([label, value]) =>
            <div className="poem-id-trait" key={label}>
              <span className="poem-id-trait-label">{label}</span>
              <span className="poem-id-trait-line" aria-hidden="true"/>
              <span className="poem-id-trait-value">{value}</span>
            </div>
          )}
        </div>
      </div>
    </div>
    <div className="poem-id-footer">
      <div className="poem-id-footer-left">
        <p className="poem-id-label">Visitor ID</p>
        <strong>{visitor.code}</strong>
        <button className="text-button" type="button" disabled={busy} onClick={onReset}>別のIDを読み取る</button>
      </div>
      <button className="poem-circle-next" type="button" disabled={busy} onClick={onNext}>
        <span>{busy ? "読み込み中…" : "次へ"}</span>
        <span className="poem-circle-arrow" aria-hidden="true">→</span>
      </button>
    </div>
  </section>;
}

export function StudentCandidate({ item, selected, onSelect }: {
  item: Candidate; selected: boolean; onSelect: () => void;
}) {
  return <label className={`poem-candidate${selected ? " is-selected" : ""}`}>
    <input type="radio" name="poem-student" value={item.studentCode} checked={selected} onChange={onSelect}/>
    <span className="poem-candidate-flower"><PoemFlower picks={item.selections} student/></span>
    <strong>{item.studentName}</strong>
    <span className="poem-candidate-caption">{item.hanakotaba || item.profileIntroduction || "花言葉は準備中です"}</span>
    {item.temporary && <small>仮のプロフィール</small>}
  </label>;
}

function PoemPerson({ name, picks, description, student = false, visitorCode }: {
  name: string; picks: Record<string, string>; description: string; student?: boolean; visitorCode?: string;
}) {
  return <div className="poem-person">
    <div className="poem-person-flower">{visitorCode
      ? <OfficialVisitorFlower visitorCode={visitorCode} alt={`${name} flower`}/>
      : <PoemFlower picks={picks} student={student}/>}</div>
    <div className="poem-person-meta"><p>{description}</p><strong>{name}</strong></div>
  </div>;
}

export function SecondChapterBooth({ incomingCode = "" }: { incomingCode?: string }) {
  const [stage, setStage] = useState<PoemStage>("opening");
  const [input, setInput] = useState(incomingCode ? displayCode(incomingCode) : "");
  const [camera, setCamera] = useState(false);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [externalVisitor, setExternalVisitor] = useState<ExternalVisitorProfile | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [selected, setSelected] = useState("");
  const [demo, setDemo] = useState(false);
  const [memoryPlace, setMemoryPlace] = useState("");
  const [memoryAction, setMemoryAction] = useState("");
  const [poem, setPoem] = useState<PoemWork | null>(null);
  const [busy, setBusy] = useState(Boolean(incomingCode));
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [replayKey, setReplayKey] = useState(0);
  const initialRead = useRef(false);
  const mounted = useSyncExternalStore(subscribe, isClient, isServer);
  const base = visit ? `/api/visits/${visit.code}/poem` : "";
  const visitorMeaning = splitHanakotaba(visit?.hanakotaba ?? null);
  const candidate = candidates.find(({ studentCode }) => studentCode === selected);
  const student = poem?.status === "generating" ? {
    name: poem.studentName, picks: poem.studentSelections,
    description: `${studentChoice("action", poem.studentSelections.action)}・${studentChoice("quality", poem.studentSelections.quality)}`,
    hanakotaba: candidate?.hanakotaba ?? null
  } : candidate ? {
    name: candidate.studentName, picks: candidate.selections,
    description: candidate.profileIntroduction,
    hanakotaba: candidate.hanakotaba
  } : null;
  const visitorDescription = visit
    ? categories.map(({ id, choices }) => choices.find(([key]) => key === visit.selections[id])?.[1]).filter(Boolean).join("・")
    : "";
  const visitorSummary = visitorMeaning.description || visitorDescription || visitorMeaning.title;
  const combinedMemory = (() => {
    const place = memoryPlace.trim();
    const action = memoryAction.trim();
    if (place && action) return `${place}で、${action}。`;
    if (place) return `${place}で。`;
    if (action) return `${action}。`;
    return "";
  })();

  const load = useCallback(async (text: string, showOpening = false) => {
    const parsed = parseSessionCode(text);
    setCamera(false);
    setError("");
    if (!parsed) { setError("受付コードを確認してください。"); setBusy(false); return; }
    const { code } = parsed;
    setBusy(true);

    async function loadExternalVisitor() {
      const data = await chapterRequest<{ visitor: ExternalVisitorProfile }>(`/api/external-visitors/${encodeURIComponent(code)}`);
      setExternalVisitor(data.visitor);
      setVisit(null);
      setPoem(null);
      setCandidates([]);
      setInput(displayCode(code));
      setStage("external-id");
    }

    try {
      if (parsed.visitorApp) {
        await loadExternalVisitor();
        return;
      }
      const data = await chapterRequest<{ visit: Visit; poem: PoemWork | null }>(`/api/visits/${code}/poem`);
      setExternalVisitor(null);
      setVisit(data.visit);
      setPoem(data.poem);
      setInput(displayCode(code));
      if (data.poem?.status === "ready") setStage("result");
      else if (data.poem?.status === "generating") setStage("loading");
      else {
        if (data.poem?.message) setError(data.poem.message);
        setStage(showOpening && !data.poem ? "opening" : "id-pass");
      }
    } catch (cause) {
      if (cause instanceof ChapterRequestError && cause.status === 404 && !parsed.visitorApp) {
        try {
          await loadExternalVisitor();
        } catch (externalCause) {
          setStage("scan");
          setError(externalCause instanceof Error ? externalCause.message : "IDを読み取れませんでした。");
        }
      } else {
        setStage("scan");
        setError(cause instanceof Error ? cause.message : "IDを読み取れませんでした。");
      }
    } finally { setBusy(false); }
  }, []);

  useEffect(() => {
    if (!incomingCode || initialRead.current) return;
    initialRead.current = true;
    window.history.replaceState(null, "", "/?view=second");
    void load(incomingCode, true);
  }, [incomingCode, load]);

  useEffect(() => {
    if (stage === "external-id" || stage === "id-pass") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [stage]);

  useEffect(() => {
    if (!base || poem?.status !== "generating") return;
    let active = true;
    const timer = window.setInterval(() => {
      void chapterRequest<{ poem: PoemWork | null }>(base).then((result) => {
        if (!active || !result.poem) return;
        setPoem(result.poem);
        if (result.poem.status === "ready") { setError(""); setStage("result"); }
        if (result.poem.status === "failed") {
          setError(result.poem.message || "詩を生成できませんでした。");
          setStage("id-pass");
        }
      }).catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "詩の状態を確認できませんでした。");
      });
    }, 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [base, poem?.status]);

  async function recommend(useDemo = demo) {
    setBusy(true); setError(""); setCandidates([]); setSelected("");
    try {
      const data = await chapterRequest<{ candidates: Candidate[] }>(`${base}?recommend=1${useDemo ? "&demo=1" : ""}`);
      setCandidates(data.candidates);
      setStage("students");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "学生を探せませんでした。");
    } finally { setBusy(false); }
  }

  async function continueExternalVisitor() {
    if (!externalVisitor || busy) return;
    setBusy(true); setError("");
    try {
      const data = await chapterRequest<{ visit: Visit; poem: PoemWork | null }>(
        `/api/visits/${encodeURIComponent(externalVisitor.code)}/poem`
      );
      setVisit(data.visit);
      setPoem(data.poem);
      if (data.poem?.status === "ready") {
        setStage("result");
        return;
      }
      if (data.poem?.status === "generating") {
        setStage("loading");
        return;
      }
      const recommendation = await chapterRequest<{ candidates: Candidate[] }>(
        `/api/visits/${encodeURIComponent(externalVisitor.code)}/poem?recommend=1${demo ? "&demo=1" : ""}`
      );
      setCandidates(recommendation.candidates);
      setSelected("");
      setStage("students");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "次の画面を開けませんでした。");
    } finally { setBusy(false); }
  }

  async function generate() {
    if (!selected || busy) return;
    setBusy(true); setError(""); setCopied(false); setShowReceipt(false); setStage("loading");
    try {
      const data = await chapterRequest<{ poem: PoemWork }>(base, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentCode: selected, demo, memory: combinedMemory })
      });
      setPoem(data.poem);
      if (data.poem.status === "ready") setStage("result");
      else if (data.poem.status === "failed") {
        setError(data.poem.message || "詩を生成できませんでした。");
        setStage("memory");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "詩を生成できませんでした。");
      setStage(cause instanceof ChapterRequestError && cause.status === 409 ? "id-pass" : "memory");
    } finally { setBusy(false); }
  }

  function reset() {
    setVisit(null); setExternalVisitor(null); setInput(""); setCandidates([]); setSelected(""); setPoem(null);
    setMemoryPlace(""); setMemoryAction(""); setDemo(false); setError(""); setCopied(false); setShowReceipt(false); setReplayKey(0); setStage("scan");
  }

  async function copyPoem() {
    if (!poem?.text) return;
    setError("");
    try {
      await navigator.clipboard.writeText(poem.text);
      setCopied(true);
    } catch {
      setError("詩をコピーできませんでした。");
    }
  }

  const poemLines = poem?.text?.split("\n") ?? [];
  const poemRevealDuration = poemLines.reduce((duration, line, lineIndex) =>
    Math.max(duration, 650 + lineIndex * 700 + Math.max(0, Array.from(line).length - 1) * 70 + 420), 0);

  return <div className="poem-experience" data-stage={stage}>
    {stage === "opening" && <section className="poem-opening">
      <p className="poem-opening-note">内容が決まっていないためUI未定</p>
      <h1>[文章生成システムタイトル]</h1>
      <button className="poem-pill-button" type="button" disabled={busy}
        onClick={() => setStage(visit ? "id-pass" : "explanation")}>はじめる</button>
    </section>}
    {stage === "explanation" && <section className="poem-explanation">
      <header className="poem-explanation-intro">
        <h1>INTRODUCTION</h1>
        <p>文章ができるまで</p>
      </header>
      <div className="poem-step-cards">
        <div className="poem-step-card">
          <h2>1. 学生を選ぶ</h2>
          <p>あなたと少し異なる個性を持つ学生を最大3人ピックアップします。どの学生を選ぶかによって、生まれる文章が変わります。</p>
        </div>
        <div className="poem-step-card">
          <h2>2. 思い出を入力する</h2>
          <p>学生時代の思い出をひとつ教えてください。思い出も加えて、文章を生成します。</p>
        </div>
        <div className="poem-step-card">
          <h2>3. 文章が生まれる</h2>
          <p>あなたと学生、それぞれの個性から言葉を組み合わせて、思いがけない文章が生まれます。</p>
        </div>
      </div>
      <button className="poem-pill-button" type="button" disabled={busy}
        onClick={() => setStage(visit ? "id-pass" : "scan")}>次に進む</button>
    </section>}
    {stage === "scan" && <section className="poem-scan">
      <h1>QRコードをカメラにかざしてください。</h1>
      {camera ? <div className="poem-camera-frame"><CameraScanner onRead={(text) => void load(text)} onClose={() => setCamera(false)}/></div> :
        <div className="poem-camera-frame">
          <button className="poem-pill-button" type="button" disabled={busy} onClick={() => setCamera(true)}>カメラを起動</button>
        </div>}
      <form className="code-form poem-scan-form" onSubmit={(event) => { event.preventDefault(); void load(input); }}>
        <label htmlFor="poem-code">または受付コードを入力</label>
        <div className="poem-scan-input-row">
          <input id="poem-code" value={input} onChange={(event) => setInput(event.currentTarget.value)}
            autoCapitalize="characters" autoComplete="off" placeholder="例：37VP4-VTKT6"/>
          <button className="button button-secondary" disabled={busy} type="submit">{busy ? "読み込み中" : "進む →"}</button>
        </div>
      </form>
      <div className="poem-scan-links">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="text-button" href="/?view=poem-gallery">ギャラリーを見る</a>
      </div>
    </section>}
    {stage === "external-id" && externalVisitor && <ExternalVisitorResult visitor={externalVisitor}
      onReset={reset} onNext={() => void continueExternalVisitor()} busy={busy}/>}
    {stage === "id-pass" && visit && <section className="poem-id-result">
      <h1 className="poem-id-heading">{visit.name}さんのID</h1>
      <div className="poem-id-layout">
        <div className="poem-id-result-flower">
          <div className="poem-id-flower"><OfficialVisitorFlower visitorCode={visit.code} alt={`${visit.name} flower`}/></div>
        </div>
        <div className="poem-id-result-content">
          <p className="poem-id-label">花言葉</p>
          <h2 className="poem-id-hanakotaba">{visitorMeaning.title || "選定中..."}</h2>
          {visitorMeaning.description && <p className="poem-id-description">{visitorMeaning.description}</p>}
          <div className="poem-id-traits">
            {categories.map(({ id, label, choices }) => {
              const value = choices.find(([key]) => key === visit.selections[id])?.[1] ?? "—";
              return <div className="poem-id-trait" key={id}>
                <span className="poem-id-trait-label">{label}</span>
                <span className="poem-id-trait-line" aria-hidden="true"/>
                <span className="poem-id-trait-value">{value}</span>
              </div>;
            })}
          </div>
        </div>
      </div>
      <div className="poem-id-footer">
        <div className="poem-id-footer-left">
          <label className="poem-demo"><input type="checkbox" checked={demo} disabled={busy}
            onChange={(event) => setDemo(event.currentTarget.checked)}/> デモモード：仮の学生を含める</label>
          <button className="text-button" type="button" onClick={reset}>別のIDを読み取る</button>
        </div>
        <button className="poem-circle-next" type="button" disabled={busy} onClick={() => void recommend()}>
          <span>{busy ? "読み込み中…" : "次へ"}</span>
          <span className="poem-circle-arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </section>}
    {stage === "students" && visit && <section className="poem-students">
      <h1>STUDENT SELECT</h1>
      <p>{visit.name}さんと少し異なる個性を持つ、{candidates.length}人の学生が集まりました。</p>
      <div className="poem-candidates">{candidates.map((item) => <StudentCandidate key={item.studentCode}
        item={item} selected={selected === item.studentCode} onSelect={() => setSelected(item.studentCode)}/>)}</div>
      <button className="poem-pill-button" type="button" disabled={!selected} onClick={() => { setError(""); setStage("memory"); }}>
        この学生にする</button>
      <button className="text-button poem-back-link" type="button" onClick={() => setStage("id-pass")}>← 戻る</button>
    </section>}
    {stage === "memory" && <section className="poem-question">
      <h1>YOUR MEMORY</h1>
      <p>学生時代の思い出を教えてください。<br/>あの頃の思い出が、今の自分につながる何かを見つけるきっかけになるかもしれません。</p>
      <form onSubmit={(event) => { event.preventDefault(); void generate(); }}>
        <div className="poem-memory-fields">
          <label className="poem-memory-row">
            <span className="sr-only">思い出の場所や場面（60文字以内）</span>
            <input type="text" maxLength={60} value={memoryPlace}
              placeholder="例: 放課後の教室" onChange={(event) => setMemoryPlace(event.currentTarget.value)}/>
            <span>で、</span>
          </label>
          <label className="poem-memory-row">
            <span className="sr-only">思い出の出来事（60文字以内）</span>
            <input type="text" maxLength={60} value={memoryAction}
              placeholder="例: 友達とくだらない話をした" onChange={(event) => setMemoryAction(event.currentTarget.value)}/>
            <span>。</span>
          </label>
        </div>
        <p className="poem-privacy">入力は任意です。名前などの個人情報は書かないでください。完成した詩と呼び名はギャラリーに公開されます。</p>
        <button className="poem-pill-button" type="submit" disabled={busy}>次に進む</button>
        <button className="text-button poem-back-link" type="button" onClick={() => { setError(""); setStage("students"); }}>← 戻る</button>
      </form>
    </section>}
    {stage === "loading" && visit && <section className="poem-loading" aria-live="polite">
      <h1>GENERATING</h1>
      <p>それぞれの個性に思い出を加えて、文章をつくっています。</p>
      <div className="poem-pair">
        <div>
          <div className="poem-large-flower"><OfficialVisitorFlower visitorCode={visit.code} alt={`${visit.name} flower`}/></div>
          <strong>{visit.name} <span>さん</span></strong>
          <p>{visitorSummary}</p>
        </div>
        <span aria-hidden="true">×</span>
        {student && <div>
          <div className="poem-large-flower"><PoemFlower picks={student.picks} student/></div>
          <strong>{student.name}</strong>
          <p>{student.hanakotaba || student.description}</p>
        </div>}
      </div>
    </section>}
    {stage === "result" && visit && poem?.status === "ready" && poem.text && <section className="poem-result" key={replayKey}>
      <div className="poem-result-people">
        <PoemPerson name={`${visit.name}さん`} picks={visit.selections} description={visitorSummary}
          visitorCode={visit.code}/>
        <span aria-hidden="true">×</span>
        <PoemPerson name={poem.studentName} picks={poem.studentSelections}
          description={candidate?.hanakotaba || `${studentChoice("action", poem.studentSelections.action)}・${studentChoice("quality", poem.studentSelections.quality)}`} student/>
      </div>
      <div className="poem-result-body"><h1>{poem.title || "題名を準備中"}</h1>
        <div className="poem-vertical">{poemLines.map((line, lineIndex) =>
          <p key={lineIndex}>{Array.from(line).map((character, characterIndex) =>
            <span key={characterIndex} style={{ animationDelay: `${650 + lineIndex * 700 + characterIndex * 70}ms` }}>
              {character}
            </span>
          )}</p>
        )}</div>
      </div>
      <p className="poem-result-booth">{poem.studentName}さんのところに行ってみてください。
        {poem.studentBooth ? `ブース番号は${poem.studentBooth}です。` : "ブース番号はスタッフにお尋ねください。"}</p>
      {poem.temporary && <p>仮の学生プロフィールを使った詩です。</p>}
      <p className="poem-result-note">この詩と呼び名はギャラリーに公開されています。</p>
      <div className="poem-result-actions" style={{ animationDelay: `${poemRevealDuration}ms` }}>
        <button className="button button-secondary" type="button" disabled={!mounted} onClick={() => void copyPoem()}>
          {copied ? "コピーしました" : "詩をコピー"}
        </button>
        <button className="button button-secondary" type="button" onClick={() => setShowReceipt((visible) => !visible)}>
          {showReceipt ? "レシートを閉じる" : "レシートを発行"}
        </button>
        <button className="button button-secondary" type="button" disabled={!mounted} onClick={() => window.print()}>詩を印刷する</button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="button button-primary" href="/?view=poem-gallery">ギャラリーに送る</a>
        <button className="text-button" type="button" onClick={() => setReplayKey((key) => key + 1)}>↺ もう一度見る</button>
        <button className="text-button" type="button" onClick={reset}>別のIDを読み取る</button>
      </div>
      {copied && <p className="poem-copy-status" role="status">コピーしました</p>}
      {showReceipt && <article className="poem-receipt-preview" aria-label="詩のレシート">
        <div className="poem-receipt-tags"><span>● 来場者×学生</span><span>● 詩</span><span>● QR</span></div>
        {combinedMemory && <p className="poem-receipt-memory">{combinedMemory}</p>}
        <h2>{poem.title || "題名を準備中"}</h2>
        <p className="poem-receipt-poem">{poem.text}</p>
        <QrCode query={`/?view=second&code=${visit.code}`} label={`${visit.name}さんの詩のQRコード`}/>
      </article>}
      {mounted && createPortal(<div className="poem-print-root"><PoemReceipt text={poem.text} title={poem.title || "題名を準備中"}/></div>, document.body)}
    </section>}
    {error && <p className="feedback" role="alert">{error}</p>}
  </div>;
}
