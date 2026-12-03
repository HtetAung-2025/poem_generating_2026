"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal, flushSync } from "react-dom";
import { categories } from "@/lib/story-data.mjs";
import { studentCategories } from "@/lib/student-profiles.mjs";
import type { Visit } from "@/lib/visit-types";
import { CameraScanner, displayCode, readCode } from "./scanning";
import { IdFigure } from "./visual";
import { Bookshelf } from "./bookshelf";

type Candidate = {
  studentCode: string; studentName: string; selections: Record<string, string>;
  temporary: boolean; reason: string; profileIntroduction: string;
};
type Opening = { title: string; sections: string[] };
const foodSuggestions = ["カレーライス", "寿司", "ラーメン"];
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
  studentCategories.find(({ id }) => id === categoryId)?.choices.find(([key]) => key === value)?.[1] ?? "";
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

export function PoemReceipt({ text }: { text: string }) {
  return <article className="chapter-receipt" aria-label="詩のレシート">
    <h3>思い出の詩</h3>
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

export function SecondChapterBooth({ incomingCode = "" }: { incomingCode?: string }) {
  const [input, setInput] = useState(incomingCode ? displayCode(incomingCode) : "");
  const [camera, setCamera] = useState(false);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [studentCode, setStudentCode] = useState("");
  const [demo, setDemo] = useState(false);
  const [food, setFood] = useState("");
  const [opening, setOpening] = useState<Opening | null>(null);
  const [stage, setStage] = useState<"favorites" | "students">("favorites");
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
  async function recommend() {
    setCandidates([]);
    setStudentCode("");
    setError("");
    setBusy(true);
    try {
      const result = await chapterRequest<{ candidates: Candidate[] }>(`${base}?recommend=1${demo ? "&demo=1" : ""}`);
      setCandidates(result.candidates);
      setStudentCode(result.candidates[0]?.studentCode ?? "");
      setStage("students");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "推薦を取得できませんでした。");
    } finally { setBusy(false); }
  }
  async function generateOpening() {
    setCandidates([]);
    setStudentCode("");
    setOpening(null);
    setError("");
    setBusy(true);
    try {
      const result = await chapterRequest<{ opening: Opening }>(base, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: "opening", food })
      });
      setOpening(result.opening);
      setStage("students");
      try {
        const recommendations = await chapterRequest<{ candidates: Candidate[] }>(
          `${base}?recommend=1${demo ? "&demo=1" : ""}`
        );
        setCandidates(recommendations.candidates);
        setStudentCode(recommendations.candidates[0]?.studentCode ?? "");
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "推薦を取得できませんでした。");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "導入を生成できませんでした。");
    } finally { setBusy(false); }
  }
  async function create() {
    setBusy(true);
    setError("");
    try {
      const result = await chapterRequest<{ chapter: Chapter }>(base, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage: "complete", studentCode, demo, food, opening })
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
    setVisit(null); setChapter(null); setCandidates([]); setStudentCode(""); setInput(""); setError(""); setDemo(false);
    setFood(""); setOpening(null); setStage("favorites");
    setPoemError(""); setPoemBusy(false); setMemoryChoice(""); setMemoryText("");
  }

  return <div className="chapter-booth">
    <header className="chapter-heading">
      <p className="eyebrow">第二章 <span>/</span> CHAPTER TWO</p>
      <h1>出会いから、<br/>小さな物語を。</h1>
      <p>あなたのIDをひらいて、学生との新しい出会いを始めましょう。</p>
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
        <p className="chapter-flow-note">IDをひらく　→　好きな食べ物から起承を生成　→　学生との出会いで完成</p>
      </div>
    </div> : <>
      <section className="chapter-id">
        <IdFigure picks={visit.selections}/><div className="chapter-id-content"><h2>{visit.name}さんのID</h2>
          <ul>{categories.map(({ id, label, choices }) => <li key={id}><span>{label}</span>
            <strong>{choices.find(([key]) => key === visit.selections[id])?.[1]}</strong></li>)}</ul>
        </div>
      </section>
      {!chapter ? <>
        <nav className="chapter-progress" aria-label="小説をつくる手順">
          <button type="button" className={stage === "favorites" ? "is-current" : ""} onClick={() => setStage("favorites")}>01　好きな食べ物を入力</button>
          <button type="button" className={stage === "students" ? "is-current" : ""} disabled={!candidates.length}
            onClick={() => setStage("students")}>02　学生と出会う</button>
          <span>03　小説を持ち帰る</span>
        </nav>
        {stage === "favorites" ? <section className="chapter-preferences">
          <header className="chapter-section-heading">
            <p className="eyebrow">第二章 <span>/</span> あなたを知る</p>
            <h2>あなたの「好き」を、<br/>物語のきっかけに。</h2>
            <p>好きな食べ物を一つ教えてください。その言葉から、Geminiが物語の起承を書きます。</p>
          </header>
          <form onSubmit={(event) => { event.preventDefault(); void generateOpening(); }}>
            <div className="chapter-preference-fields">
              <div className="chapter-preference-field">
                <span className="chapter-step-number">01</span>
                <label htmlFor="chapter-favorite-food"><strong>好きな食べ物</strong></label>
                <input id="chapter-favorite-food" value={food} maxLength={40} autoComplete="off"
                  placeholder="例：カレーライス"
                  onChange={(event) => {
                    setFood(event.currentTarget.value);
                    setOpening(null);
                    setCandidates([]);
                    setStudentCode("");
                    setStage("favorites");
                  }}/>
                <div className="chapter-preference-options" role="group" aria-label="好きな食べ物の候補">
                  {foodSuggestions.map((suggestion) => <button className="chapter-preference-option" type="button" key={suggestion}
                    aria-pressed={food === suggestion}
                    onClick={() => {
                      setFood(suggestion);
                      setOpening(null);
                      setCandidates([]);
                      setStudentCode("");
                      setStage("favorites");
                    }}>{suggestion}</button>)}
                </div>
              </div>
            </div>
            <p className="chapter-preference-note">入力した食べ物が物語の出来事を動かすきっかけになります。</p>
            <label className="chapter-demo-toggle"><input type="checkbox" checked={demo} disabled={busy} onChange={(event) => {
              setDemo(event.currentTarget.checked); setCandidates([]); setStudentCode(""); setError("");
            }}/> デモモード：仮の学生プロフィールを推薦に含める</label>
            <div className="chapter-step-actions">
              <button className="text-button" type="button" onClick={reset}>← IDを読み込み直す</button>
              <button className="button button-primary" type="submit" disabled={busy || !food.trim()}>
                {busy ? "Geminiが導入を書いています" : "導入を読んで学生と出会う　→"}
              </button>
            </div>
          </form>
        </section> : <section className="chapter-students">
          <header className="chapter-section-heading">
            <p className="eyebrow">第二章 <span>/</span> 学生と出会う</p>
            <h2>誰かの個性と、<br/>あなたの物語が出会う。</h2>
            <p>まず、好きな食べ物からGeminiが書いた起承を読み、学生のプロフィール紹介を見て一人選んでください。</p>
          </header>
          <section className="chapter-preview">
            <div className="chapter-preview-heading"><p>Geminiが書いた起承</p><h3>{opening?.title}</h3>
              <span>好きな食べ物「{food}」から生まれた物語の導入</span></div>
            <div className="chapter-preview-story">
              {opening?.sections.map((section, index) => <p key={index}>{section}</p>)}
            </div>
          </section>
          <h2 className="chapter-list-heading">おすすめ学生</h2>
          <p className="chapter-section-caption">思考行動パターンと持ち味など、プロフィールをもとに紹介します。</p>
          {candidates.length ? <div className="chapter-candidates">{candidates.map((candidate, index) =>
            <label key={candidate.studentCode} className="chapter-candidate">
              <span className="chapter-candidate-meta">学生 {String(index + 1).padStart(2, "0")}
                <span>{studentCode === candidate.studentCode ? "● 選択中" : "○ 選ぶ"}</span></span>
              <input type="radio" name="student" value={candidate.studentCode}
                checked={studentCode === candidate.studentCode} onChange={() => setStudentCode(candidate.studentCode)}/>
              <strong>{studentChoice("motivation", candidate.selections.motivation)}から、
                {studentChoice("interest", candidate.selections.interest)}へ。</strong>
              <p>{studentChoice("action", candidate.selections.action)} / {studentChoice("quality", candidate.selections.quality)}</p>
              <p>{candidate.profileIntroduction}</p>
              <p>{candidate.reason}　{candidate.studentName}（{candidate.studentCode}）{candidate.temporary && "［仮データ］"}</p>
            </label>)}</div>
            : busy ? <p role="status">学生のプロフィールを照合しています。</p>
            : <div className="chapter-step-actions">
              <p>おすすめ学生を読み込めませんでした。</p>
              <button className="button button-secondary" type="button" disabled={busy} onClick={() => void recommend()}>
                {busy ? "学生を探しています" : "学生をもう一度探す"}
              </button>
            </div>}
          <div className="chapter-step-actions">
            <button className="text-button" type="button" onClick={() => setStage("favorites")}>← 好きな食べ物を編集する</button>
            <button className="button button-primary" type="button" disabled={!studentCode || !opening || busy}
              onClick={() => void create()}>{busy ? "小説をつくっています" : "この学生と小説を作り始める　→"}</button>
          </div>
        </section>}
      </> : <>
        <nav className="chapter-progress" aria-label="小説をつくる手順">
          <span>01　好きなものを答える</span><span>02　学生と出会う</span><span className="is-current">03　小説を持ち帰る</span>
        </nav>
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
        <p className="chapter-student-visit">別の学生と、もうひとつの物語を。 <button className="text-button" type="button" disabled={busy} onClick={reset}>学生を選び直す　→</button></p>
        <p>{chapter.studentName}さんのところに行ってみてください。</p>
      </>}
      <button className="text-button" type="button" disabled={busy} onClick={reset}>別のIDを読み取る</button>
    </>}
    {error && <p className="feedback" role="alert">{error}</p>}
  </div>;
}
