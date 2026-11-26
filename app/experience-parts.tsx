"use client";

import { useRef, useState } from "react";
import { categories } from "@/lib/story-data.mjs";
import type { Selections, Student, Visit } from "@/lib/visit-types";
import { createVisit } from "./client";
import { useStudents } from "./use-students";
import { CameraScanner, displayCode, Modal, QrCode, readCode } from "./scanning";
import { BrandMark, HeroArtwork, Icon, IdFigure } from "./visual";

export const visitorKey = "kakushin:visitor";
const pendingKey = "kakushin:pending";

const steps = [
  { label: "IDをつくる", icon: "id" },
  { label: "学生と出会う", icon: "people" },
  { label: "小説を仕上げる", icon: "book" }
];

export function Journey({ step }: { step: number }) {
  return <ol className="journey" aria-label="体験の流れ">
    {steps.map(({ label, icon }, index) => (
      <li key={label} className={index === step ? "journey-active" : index < step ? "journey-done" : ""} aria-current={index === step ? "step" : undefined}>
        <span className="journey-symbol"><Icon name={index < step ? "check" : icon} size={18}/></span>
        <span>{label}</span>
      </li>
    ))}
  </ol>;
}

export function Entrance({ onCreate }: { onCreate: (visit: Visit) => void }) {
  const [picks, setPicks] = useState<Selections>({});
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const requestKey = useRef("");
  const count = Object.keys(picks).length;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || count !== categories.length || !name.trim()) return;
    setBusy(true);
    setFeedback("");
    try {
      if (!requestKey.current) requestKey.current = crypto.randomUUID();
      localStorage.setItem(pendingKey, JSON.stringify({ selections: picks, name, requestKey: requestKey.current }));
      const { visit } = await createVisit(picks, requestKey.current, name);
      localStorage.setItem(visitorKey, visit.code);
      localStorage.removeItem(pendingKey);
      onCreate(visit);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "IDをつくれませんでした。");
    } finally { setBusy(false); }
  }

  return <>
    <section className="hero">
      <div className="hero-copy">
        <p className="hero-kicker"><span/>Webデザイン学生展示「克×進」</p>
        <h1>出会うたび、<br/><em>小説が生まれ変わる</em></h1>
        <p className="hero-description">受付でつくったIDを、出会いブースで小説に。<br className="hero-break"/>
          学生との出会いで一文ずつ育て、完成した小説と12秒のAI動画を持ち帰ります。</p>
      </div>
      <HeroArtwork/>
    </section>
    <Journey step={0}/>
    <section className="builder" id="id-builder" aria-labelledby="builder-title">
      <div className="section-heading">
        <h2 id="builder-title">あなたのIDをつくる</h2>
        <p>小説に登場する呼び名と、今のあなたを表す4つの言葉を選んでください。</p>
      </div>
      <div className="builder-grid">
        <aside className="id-preview" aria-label="IDのプレビュー">
          <div className="id-preview-head"><Icon name="id" size={19}/><h3>あなたのID</h3><span className="id-counter">{count}<span> / 4</span></span></div>
          <IdFigure picks={picks}/>
          <dl className="id-words" aria-live="polite">
            {categories.map(({ id, label, choices }) => (
              <div key={id}><dt>{label}</dt><dd>{choices.find(([key]) => key === picks[id])?.[1] || "未選択"}</dd></div>
            ))}
          </dl>
        </aside>
        <form className="builder-form" onSubmit={submit}>
          <div className="name-field">
            <label htmlFor="visitor-name">小説に登場する呼び名</label>
            <input id="visitor-name" type="text" autoComplete="off" value={name} maxLength={16}
              placeholder="例　遥"
              disabled={busy} onChange={(event) => {
                requestKey.current = "";
                setFeedback("");
                setName(event.currentTarget.value);
              }} required/>
          </div>
          {categories.map(({ id, label, part, icon, choices }) => (
            <fieldset key={id} className="choice-group" disabled={busy}>
              <legend className="sr-only">{label}</legend>
              <div className="choice-heading">
                <span className={`choice-icon choice-icon-${id}`}><Icon name={icon} size={20}/></span>
                <div><h3>{label}</h3><p>{part}</p></div>
              </div>
              <div className="choice-options">
                {choices.map(([key, label, shape]) => <label className="choice" key={key}>
                  <input type="radio" name={id} value={key} checked={picks[id] === key} onChange={() => {
                    requestKey.current = "";
                    setFeedback("");
                    setPicks((current) => ({ ...current, [id]: key }));
                  }}/>
                  <span className="choice-inner"><i aria-hidden="true" className={`shape shape-${shape}`}/>{label}</span>
                </label>)}
              </div>
            </fieldset>
          ))}
          <div className="builder-actions">
            {feedback && <p className="feedback" role="alert">{feedback}</p>}
            <button className="button button-primary" type="submit" disabled={count !== categories.length || !name.trim() || busy}>
              <Icon name="spark" size={18}/>{busy ? "IDをつくっています" : "このIDにする"}
            </button>
          </div>
        </form>
      </div>
    </section>
  </>;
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
            {student.booth}{student.project ? "　" + student.name : ""}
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
        {student.project !== null && <><span>{student.name}</span><span className="demo-note">作品サンプル</span></>}
      </div>
      <h2>{student.project ?? student.name}</h2>
      {student.project !== null ? <>
        <p>{student.presentation}</p>
        <details className="student-source">
          <summary>学生の原典を読む</summary>
          <h3>{student.source.title}</h3>
          <div className="vertical-scroll student-reading" tabIndex={0} aria-label="学生の原典の本文"><p className="vertical-type">{student.source.body}</p></div>
        </details>
      </> : <p>発表を聞いたあと、来場者の「学生と出会う」画面からQRコードを読み取ってください。</p>}
    </div>
    <div className={student.selections ? "student-pass" : "student-pass student-pass-qr"}>
      {student.selections && <IdFigure picks={student.selections} className="student-figure"/>}
      <div className="student-qr"><QrCode query={`/?student=${student.code}`} label={`${student.name}の学生IDのQRコード`}/>
        <span>学生ID <strong>{student.code}</strong></span></div>
    </div>
  </article>;
}

export function ScanStudent({ visits, students, onScan, onClose }: {
  visits: Student[]; students: Student[]; onScan: (code: string) => Promise<boolean>; onClose: () => void;
}) {
  const [input, setInput] = useState("");
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const inFlight = useRef(false);

  async function scan(text: string) {
    if (inFlight.current) return;
    setCamera(false);
    setStatus("");
    const code = readCode(text, "student");
    if (!code) { setStatus("学生のQRコード、または学生IDを確認してください。"); return; }
    inFlight.current = true;
    setBusy(true);
    try {
      const added = await onScan(code);
      if (added) onClose();
      else setStatus("この学生との出会いは、すでに物語に入っています。");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "学生IDを読み取れませんでした。");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <Modal title="学生のIDを読み取る" onClose={onClose}>
    <p className="modal-intro">プレゼンを聞いたら、学生ブースのQRコードを読み取ってください。</p>
    {camera ? <CameraScanner onRead={(text) => void scan(text)} onClose={() => setCamera(false)}/> :
      <button className="button button-primary full-width" type="button" onClick={() => setCamera(true)} disabled={busy}><Icon name="camera"/>カメラを開く</button>}
    <form className="code-form" onSubmit={(event) => { event.preventDefault(); void scan(input); }}>
      <label htmlFor="student-code">学生IDを入力</label>
      <div className="code-input-row">
        <input id="student-code" type="text" autoCapitalize="characters" spellCheck={false} autoComplete="off" placeholder="K01"
          value={input} onChange={(event) => setInput(event.currentTarget.value)} maxLength={12}/>
        <button className="button button-secondary" disabled={busy || !input.trim()} type="submit">読み取る</button>
      </div>
    </form>
    {status && <p className="feedback" role="status">{status}</p>}
    <div className="demo-scans">
      <h3>デモで読み取る</h3>
      {students.filter((student) => student.selections).map((student) => {
        const done = visits.some((entry) => entry.code === student.code);
        return <button className="demo-scan" key={student.code} type="button" disabled={done || busy} onClick={() => void scan(student.code)}>
          <span className="demo-booth">{student.booth}</span>
          <span><strong>{student.name}</strong><small>{student.source.motif}</small></span>
          {done ? <span className="demo-done"><Icon name="check" size={16}/>訪問済み</span> : <Icon name="scan" size={18}/>}
        </button>;
      })}
    </div>
  </Modal>;
}

export function VisitPass({ visit }: { visit: Visit }) {
  const query = `/?view=booth&code=${visit.code}`;
  return <>
    <div className="finish-pass">
      <IdFigure picks={visit.selections}/>
      <QrCode query={query} label="来場者IDのQRコード"/>
    </div>
    <div className="pass-code"><span>受付コード</span><strong>{displayCode(visit.code)}</strong></div>
    <a className="button button-secondary full-width" href={query}><Icon name="window" size={17}/>この端末で出会いブースを試す</a>
  </>;
}

export function FinishPass({ visit, onClose }: { visit: Visit; onClose: () => void }) {
  return <Modal title="出会いブースで仕上げる" onClose={onClose}>
    <p className="modal-intro">最初に使ったこのQRコードを、もう一度ブースのスタッフに見せてください。</p>
    <VisitPass visit={visit}/>
  </Modal>;
}

export function BlankState({ onRetry, error }: { onRetry: () => void; error: string }) {
  return <section className="blank-state">
    <BrandMark/>
    <h1>{error ? "物語を開けませんでした" : "物語を開いています"}</h1>
    {error && <><p role="alert">{error}</p><button className="button button-primary" type="button" onClick={onRetry}>もう一度開く</button></>}
  </section>;
}
