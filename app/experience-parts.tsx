"use client";

import { useEffect, useRef, useState } from "react";
import { categories } from "@/lib/story-data.mjs";
import { studentCategories } from "@/lib/student-profiles.mjs";
import type { Selections, Student, Visit } from "@/lib/visit-types";
import { createVisit } from "./client";
import { useStudents } from "./use-students";
import { displayCode, QrCode } from "./scanning";
import { BrandMark, FlowerArtwork, HeroArtwork, Icon, IdFigure } from "./visual";
import { describeQuizResults, quizCategories, quizQuestions, type QuizOption } from "./id-quiz";
import { visitorQr } from "@/lib/visitor-qr.mjs";

export const visitorKey = "kakushin:visitor";
const pendingKey = "kakushin:pending";

export function Entrance({ onCreate, remember = true }: { onCreate: (visit: Visit) => void; remember?: boolean }) {
  const [screen, setScreen] = useState<"opening" | "name" | "question" | "review">("opening");
  const [history, setHistory] = useState<{ question: string; picks: Selections }[]>([
    { question: "motivation-1", picks: {} }
  ]);
  const [picks, setPicks] = useState<Selections>({});
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [createdVisit, setCreatedVisit] = useState<Visit | null>(null);
  const requestKey = useRef("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const count = Object.keys(picks).length;
  const current = history[history.length - 1];
  const question = quizQuestions[current.question];

  function updateName(value: string) {
    requestKey.current = "";
    setCreatedVisit(null);
    if (remember) clearCreation();
    setFeedback("");
    setName(value);
  }

  useEffect(() => {
    if (screen === "opening") return;
    window.scrollTo({ top: 0, behavior: "instant" });
    headingRef.current?.focus({ preventScroll: true });
  }, [screen, current.question]);

  function answer(option: QuizOption) {
    const nextPicks = option.result ? { ...current.picks, [question.category]: option.result } : current.picks;
    requestKey.current = "";
    setCreatedVisit(null);
    if (remember) clearCreation();
    setFeedback("");
    if (option.next) {
      setHistory((previous) => [...previous, { question: option.next, picks: nextPicks }]);
      return;
    }
    const nextCategory = quizCategories[quizCategories.indexOf(question.category) + 1];
    if (nextCategory) {
      setHistory((previous) => [...previous, { question: `${nextCategory}-1`, picks: nextPicks }]);
    } else {
      setPicks(nextPicks);
      setScreen("review");
      void prepare(nextPicks);
    }
  }

  function back() {
    setFeedback("");
    if (screen === "review") {
      setScreen("question");
    } else if (history.length > 1) {
      setHistory((previous) => previous.slice(0, -1));
    } else if (screen === "question") {
      setScreen("name");
    } else {
      setScreen("opening");
    }
  }

  async function prepare(selections: Selections) {
    if (busy || !name.trim()) return;
    setBusy(true);
    setFeedback("");
    try {
      if (!requestKey.current) requestKey.current = crypto.randomUUID();
      if (remember) localStorage.setItem(pendingKey, JSON.stringify({ selections, name, requestKey: requestKey.current }));
      const { visit } = await createVisit(selections, requestKey.current, name);
      if (!visit.hanakotaba) throw new Error("花言葉を確認できませんでした。もう一度お試しください。");
      if (!visit.flowers) throw new Error("花を確認できませんでした。もう一度お試しください。");
      setCreatedVisit(visit);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "IDをつくれませんでした。");
    } finally { setBusy(false); }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!createdVisit || busy) return;
    if (remember) {
      localStorage.setItem(visitorKey, createdVisit.code);
      localStorage.removeItem(pendingKey);
    }
    onCreate(createdVisit);
  }

  if (screen === "opening" || screen === "name") return <>
    <section className="hero">
      <HeroArtwork/>
      <div className="hero-copy">
        <h1 ref={screen === "name" ? headingRef : undefined} tabIndex={screen === "name" ? -1 : undefined}>
          いくつかの質問から、あなたらしいIDができあがります。<br/>
          さて、どんなかたちが生まれるでしょうか。</h1>
        {screen === "opening" ? <button className="hero-start" type="button" onClick={() => {
          setHistory([{ question: "motivation-1", picks: {} }]);
          setScreen("name");
        }}>はじめる</button> : <form className="hero-name-form" onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) setScreen("question");
        }}>
          <label className="sr-only" htmlFor="opening-visitor-name">お名前を記入</label>
          <input id="opening-visitor-name" type="text" autoComplete="off" maxLength={16}
            placeholder="お名前を記入" value={name} onChange={(event) => updateName(event.currentTarget.value)} required/>
          <p>質問の回答は花と花言葉の作成のためGeminiに送信されます。</p>
          <button className="hero-name-next" type="submit" disabled={!name.trim()}>次へ</button>
          <button className="id-quiz-back" type="button" onClick={back}>← 戻る</button>
        </form>}
      </div>
    </section>
  </>;

  if (screen === "question") {
    const categoryIndex = quizCategories.indexOf(question.category);
    const progress = (categoryIndex + (current.question.endsWith("-1") ? .25 : .75)) * 25;
    return <section className="id-quiz" aria-labelledby="quiz-title">
      <div className="id-quiz-inner">
        <div className="id-quiz-progress" role="progressbar" aria-label="ID作成の進み具合"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <span style={{ width: `${progress}%` }}/>
        </div>
        <p className="id-quiz-number">Q{history.length}</p>
        <h1 id="quiz-title" ref={headingRef} tabIndex={-1}>{question.prompt}</h1>
        <p className="id-quiz-instruction">直感で「自分に近い」ものを1つ選んでください。</p>
        <div className="id-quiz-options">
          {question.options.map((option) => <button key={option.label} type="button" onClick={() => answer(option)}>
            {option.label}
          </button>)}
        </div>
        <button className="id-quiz-back" type="button" onClick={back}>← 戻る</button>
      </div>
    </section>;
  }

  const results = describeQuizResults(picks);
  return <section className="id-result" id="id-builder" aria-labelledby="builder-title">
      <div className="id-result-intro">
        <div>
          <p>花言葉</p>
          <h1 id="builder-title" ref={headingRef} tabIndex={-1}>{createdVisit?.hanakotaba?.replace("、", "、\n") || (busy ? "花言葉を作っています…" : "花言葉を作れませんでした")}</h1>
          {createdVisit?.flowers && <p>あなたの花：{createdVisit.flowers}</p>}
        </div>
        <div className="id-result-about">
          <h2>あなたは…</h2>
          <p>{name.trim()}さんは、「{results[0].label}」を原動力に、「{results[1].label}」に興味を持つ人。</p>
          <p>「{results[2].label}」という行動パターンと、「{results[3].label}」という持ち味が選ばれました。</p>
        </div>
      </div>
      <div className="id-result-diagram">
        <div className="id-result-flower"><FlowerArtwork/></div>
        {results.map((result) => <div key={result.id} className={`id-result-trait id-result-trait-${result.id}`}>
          <span>{result.category}</span>
          <strong>{result.label}</strong>
          <p>{result.answer}</p>
        </div>)}
      </div>
      <div className="id-result-confirm">
        <form className="builder-form" onSubmit={submit}>
          <div className="builder-actions">
            {feedback && <p className="feedback" role="alert">{feedback}</p>}
            {feedback && <button className="button button-secondary" type="button" disabled={busy} onClick={() => void prepare(picks)}>花と花言葉をもう一度作る</button>}
            <button className="button button-primary" type="submit" disabled={count !== categories.length || !name.trim() || busy || !createdVisit}>
              <Icon name="spark" size={18}/>{busy ? "花言葉を作っています" : "IDのQRを発行する"}
            </button>
            <button className="id-quiz-back" type="button" disabled={busy} onClick={back}>← 回答に戻る</button>
          </div>
        </form>
      </div>
    </section>;
}

export function recoverCreation() {
  try {
    return JSON.parse(localStorage.getItem(pendingKey) || "null") as { selections: Selections; requestKey: string; name?: string } | null;
  } catch { return null; }
}
export const clearCreation = () => localStorage.removeItem(pendingKey);

export function StudentBooths({ studentCode }: { studentCode: string }) {
  const { students, loading, error } = useStudents();
  const [code, setCode] = useState(studentCode);
  const selected = students.find((student) => student.code === code) ?? students[0];

  function selectBooth(next: string) {
    setCode(next);
    window.history.replaceState(null, "", "?view=students&student=" + next);
  }

  return <>
    <div className="subpage-heading">
      <p className="eyebrow"><Icon name="people" size={17}/>Webデザイン学生展示</p>
      <h1>学生ブース</h1>
      <p>{loading ? "学生ブースを読み込んでいます。" :
        `${students.length}人分のブースから、発表を聞いた学生のQRコードを開けます。`}</p>
    </div>
    {error ? <p className="feedback" role="alert">{error}</p> : selected ? <>
      <label className="booth-picker">
        ブースを選ぶ
        <select value={selected.code} onChange={(event) => selectBooth(event.currentTarget.value)}>
          {students.map((student) => <option key={student.code} value={student.code}>
            {student.booth}　{student.name}
          </option>)}
        </select>
      </label>
      <StudentCard key={selected.code} student={selected}/>
    </> : !loading && <p className="feedback" role="status">学生ブースが登録されていません。</p>}
  </>;
}

function StudentCard({ student }: { student: Student }) {
  return <article className="student-card" id={student.code}>
    <div className="student-info">
      <div className="student-meta">
        <span className="pill">ブース {student.booth}</span>
        {student.selectionsTemporary && <span className="demo-note">仮データ</span>}
      </div>
      <h2>{student.name}</h2>
      {student.selections && <ul>{studentCategories.map(({ id, label, choices }) =>
        <li key={id}>{label}：{choices.find(([key]) => key === student.selections?.[id])?.[1]}</li>)}</ul>}
    </div>
    <div className={student.selections ? "student-pass" : "student-pass student-pass-qr"}>
      {student.selections && <IdFigure picks={student.selections} className="student-figure" student/>}
      <div className="student-qr"><QrCode query={`/?view=students&student=${student.code}`} label={`${student.name}の学生IDのQRコード`}/>
        <span>学生ID <strong>{student.code}</strong></span></div>
    </div>
  </article>;
}

export function VisitPass({ visit, destination = "booth" }: { visit: Visit; destination?: "booth" | "second" }) {
  const query = `/?view=${destination}&code=${visit.code}`;
  return <>
    <div className="finish-pass">
      <div className="id-figure finish-pass-flower" aria-hidden="true">
        <span className="id-cross id-cross-top">+</span><span className="id-cross id-cross-bottom">+</span>
        <FlowerArtwork/>
      </div>
      <QrCode query={visitorQr(visit)} label="来場者IDのQRコード" raw/>
    </div>
    <div className="pass-code"><span>受付コード</span><strong>{displayCode(visit.code)}</strong></div>
    <p>QRコードには呼び名と質問の回答が含まれます。取り扱いにご注意ください。</p>
    <a className="button button-secondary full-width" href={query}><Icon name="window" size={17}/>この端末で{destination === "second" ? "第二章" : "出会いブース"}を開く</a>
  </>;
}

export function BlankState({ onRetry, error }: { onRetry: () => void; error: string }) {
  return <section className="blank-state">
    <BrandMark/>
    <h1>{error ? "IDを開けませんでした" : "IDを開いています"}</h1>
    {error && <><p role="alert">{error}</p><button className="button button-primary" type="button" onClick={onRetry}>もう一度開く</button></>}
  </section>;
}
