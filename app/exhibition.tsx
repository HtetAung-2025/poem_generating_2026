"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { categories } from "@/lib/story-data.mjs";
import { genreArtworkStyle } from "@/lib/genre-artwork";
import type { Visit } from "@/lib/visit-types";
import { action, createVisit, visitRequest } from "./client";
import { BlankState, clearCreation, Entrance, FinishPass, Journey, recoverCreation, ScanStudent, StudentBooths, VisitPass, visitorKey } from "./experience-parts";
import { CameraScanner, displayCode, Modal, readCode } from "./scanning";
import { FinalComposition, Reading } from "./scene";
import { Bookshelf } from "./bookshelf";
import { BrandMark, Icon, IdFigure } from "./visual";
import { useGenres } from "./use-genres";
import { useStudents } from "./use-students";
import { SecondChapterBooth } from "./second-chapter";

const nav = [
  { view: "visitor", href: "/", label: "受付・来場者" },
  { view: "second", href: "/?view=second", label: "第二章" }
];

function Header({ view }: { view: string }) {
  return <header className="site-header">
    <div className="site-header-inner">
      <a href="/" className="brand" aria-label="克×進 受付・来場者"><BrandMark/><span>克<span>×</span>進</span></a>
      <nav className="site-nav" aria-label="展示の画面">
        {nav.map((entry) => <a key={entry.view} href={entry.href} aria-current={view === entry.view ? "page" : undefined}>{entry.label}</a>)}
      </nav>
    </div>
  </header>;
}

function useSession() {
  const [visit, setVisit] = useState<Visit | null>(null);
  const accept = useCallback((next: Visit) => {
    setVisit((current) => current?.code === next.code && current.revision > next.revision ? current : next);
  }, []);
  const code = visit?.code;
  useEffect(() => {
    if (!code) return;
    let current = true;
    let busy = false;
    async function sync() {
      if (!current || busy || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const result = await visitRequest(`/${code}`);
        if (current) accept(result.visit);
      } catch { /* Keep the last complete edition visible while reconnecting. */ }
      finally { busy = false; }
    }
    const timer = window.setInterval(() => void sync(), 1700);
    document.addEventListener("visibilitychange", sync);
    return () => { current = false; clearInterval(timer); document.removeEventListener("visibilitychange", sync); };
  }, [code, accept]);
  return { visit, accept, setVisit };
}

function top() { window.scrollTo({ top: 0, behavior: "instant" }); }

const draftLabel = (lines: number) => lines === 1 ? "はじまりの一文" : `書きかけの小説　${lines}文`;

function FirstStory({ visit, screen, children }: { visit: Visit; screen: "visitor" | "booth"; children: ReactNode }) {
  const genres = useGenres();
  const genre = visit.genreId ? genres?.[visit.genreId] : undefined;
  const [showStory, setShowStory] = useState(false);
  const key = `kakushin:genre:${screen}:${visit.code}`;
  useEffect(() => {
    if (sessionStorage.getItem(key)) { setShowStory(true); return; }
    const timer = window.setTimeout(() => {
      sessionStorage.setItem(key, "1");
      setShowStory(true);
    }, 2350);
    return () => window.clearTimeout(timer);
  }, [key]);

  if (showStory || visit.encounters.length || visit.final) return children;
  return <section className="genre-reveal" data-genre={visit.genreId ?? undefined}
    style={genreArtworkStyle(visit.genreId, visit.code, genre?.backgrounds)} aria-live="polite">
    <Icon name="spark" size={30}/>
    <p>{visit.name}さんの小説のジャンルは</p>
    <h1>{genre?.label ?? visit.genre}</h1>
    {(genre?.description ?? visit.genreDescription) && <p>{genre?.description ?? visit.genreDescription}</p>}
    <button className="button button-secondary" type="button" onClick={() => {
      sessionStorage.setItem(key, "1");
      setShowStory(true);
    }}>小説を読む</button>
  </section>;
}

function Visitor({ incomingStudent, reception = false }: { incomingStudent: string; reception?: boolean }) {
  const { visit, accept, setVisit } = useSession();
  const { students } = useStudents();
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [scanFeedback, setScanFeedback] = useState("");
  const [dialog, setDialog] = useState<"scan" | "finish" | null>(null);
  const [selectedDraft, setSelectedDraft] = useState<number | null>(null);
  const incomingProcessed = useRef(false);

  const restore = useCallback(async () => {
    let code = localStorage.getItem(visitorKey);
    const pending = !code && recoverCreation();
    if (!code && !pending) return;
    setLoading(true);
    setLoadError("");
    try {
      if (pending) {
        const result = await createVisit(pending.selections, pending.requestKey, pending.name);
        code = result.visit.code;
        localStorage.setItem(visitorKey, code);
        clearCreation();
        accept(result.visit);
      } else {
        accept((await visitRequest(`/${code}`)).visit);
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "物語を開けませんでした。");
    } finally { setLoading(false); }
  }, [accept]);
  useEffect(() => { void restore(); }, [restore]);

  async function encounter(code: string, studentCode: string) {
    const result = await action(code, "encounter", { studentCode });
    accept(result.visit);
    if (result.result === "encounter") {
      const student = result.visit.encounters.find((item) => item.code === studentCode);
      setSelectedDraft(null);
      setScanFeedback(student ? `${student.name}さんとの出会いで、一文が加わりました。` : "小説に一文が加わりました。");
      top();
    }
    return result.result !== "duplicate";
  }

  const currentCode = visit?.code;
  const canScan = Boolean(visit?.story && !visit.final);
  useEffect(() => {
    if (reception || !currentCode || !canScan || !incomingStudent || incomingProcessed.current) return;
    incomingProcessed.current = true;
    const code = readCode(incomingStudent, "student");
    window.history.replaceState(null, "", "/?view=legacy");
    if (!code) { setScanFeedback("学生IDを確認してください。"); return; }
    void encounter(currentCode, code).then((added) => {
      if (!added) setScanFeedback("この学生との出会いは、すでに物語に入っています。");
    }).catch((err: Error) => setScanFeedback(err.message));
  }, [currentCode, canScan, incomingStudent, reception]); // A student QR is applied once, after the first manuscript exists.

  function restart() {
    localStorage.removeItem(visitorKey);
    clearCreation();
    setVisit(null);
    setLoadError("");
    setScanFeedback("");
    setSelectedDraft(null);
    setDialog(null);
    top();
  }

  if (!visit && (loading || loadError)) return <>
    <BlankState onRetry={() => void restore()} error={loadError}/>
    {loadError && <button className="text-button centered" type="button" onClick={restart}>新しいIDをつくる</button>}
  </>;
  if (!visit) return <Entrance onCreate={(newVisit) => { accept(newVisit); top(); }}/>;

  if (reception) return <div className="visit-page">
    <div className="subpage-heading">
      <p className="eyebrow"><Icon name="id" size={17}/>受付</p>
      <h1>{visit.name}さんの来場者ID</h1>
      <p>受付はこれで完了です。QRコードを撮影するか受付コードを控えて、第二章ブースでお見せください。</p>
    </div>
    <section className="visitor-pass-panel" aria-label="第二章ブースに見せるQRコード"><VisitPass visit={visit} destination="second"/></section>
    <button className="text-button centered" type="button" onClick={restart}>別の来場者のIDをつくる</button>
  </div>;

  if (visit.final) return <div className="visit-page">
    <Journey step={2}/>
    <div className="subpage-heading final-heading">
      <p className="eyebrow"><Icon name="spark" size={17}/>出会いブース</p>
      <h1>{visit.name}さんの小説が完成しました</h1>
    </div>
    <FinalComposition visit={visit} onUpdate={accept}
      after={<div className="ending-actions">
        <a className="button button-secondary" href="/?view=booth"><Icon name="book" size={18}/>出会いの本棚へ</a>
        <button className="text-button" type="button" onClick={restart}>新しいIDをつくる</button>
      </div>}/>
  </div>;

  if (!visit.story) return <div className="visit-page">
    <Journey step={0}/>
    <div className="subpage-heading">
      <p className="eyebrow"><Icon name="id" size={17}/>受付</p>
      <h1>{visit.name}さんの来場者ID</h1>
      <p>出会いブースでこのQRコードを見せると、ジャンルが決まり、最初の一文が現れます。</p>
    </div>
    <section className="visitor-pass-panel" aria-label="出会いブースに見せるQRコード"><VisitPass visit={visit}/></section>
  </div>;

  const previous = visit.drafts.find(({ number }) => number === selectedDraft);
  const draftNumber = previous?.number ?? visit.encounters.length + 1;
  return <div className="visit-page">
    <Journey step={1}/>
    <FirstStory visit={visit} screen="visitor" key={visit.code}>
      <div className="visit-heading">
        <div className="subpage-heading">
          <p className="eyebrow"><Icon name="book" size={17}/>{visit.name}さんの小説のジャンル</p>
          <h1>{visit.genre}</h1>
          <p>発表を聞いたら学生のIDを読み取ってください。出会いのたびに、物語の続きが一文ずつ加わります。</p>
        </div>
        <button className="button button-primary" type="button" onClick={() => { setScanFeedback(""); setDialog("scan"); }}><Icon name="people"/>学生と出会う</button>
      </div>
      <p className={`scan-feedback${!scanFeedback ? " sr-only" : ""}`} role="status">{scanFeedback}</p>
      {visit.drafts.length > 1 && <label className="draft-picker">
        読むところ
        <select value={draftNumber} onChange={(event) => setSelectedDraft(Number(event.currentTarget.value))}>
          {visit.drafts.map(({ number }) => <option key={number} value={number}>{number === 1 ? "はじまりの一文" : `${number}文目まで`}</option>)}
        </select>
      </label>}
      <div className="visit-grid">
        <Reading story={previous?.story ?? visit.story} visit={visit} stage={draftLabel(draftNumber)}
          revealScope="visitor" encounterCount={visit.encounters.length}
          isLatest={draftNumber === visit.encounters.length + 1}/>
        <aside className="visit-sidebar">
          <div className="visit-card">
            <div className="side-heading"><Icon name="id" size={19}/><h2>あなたのID</h2></div>
            <IdFigure picks={visit.selections}/>
            <ul className="id-tags" aria-label="IDに選んだ言葉">
              {categories.map(({ id, choices }) => <li key={id}>{choices.find(([key]) => key === visit.selections[id])?.[1]}</li>)}
            </ul>
          </div>
          <div className="visit-card encounter-card">
            <div className="side-heading"><Icon name="people" size={19}/><h2>出会った学生</h2><span>{visit.encounters.length}人</span></div>
            {visit.encounters.length ? <ul className="encounter-list">
              {visit.encounters.map((student) => <li key={student.code}><span>{student.booth}</span><div><strong>{student.name}</strong><small>{student.source?.motif}</small></div><Icon name="check" size={16}/></li>)}
            </ul> : <p>どのブースからでも始められます。</p>}
            <button className="button button-secondary full-width finish-button" type="button" onClick={() => setDialog("finish")}>
              <Icon name="book" size={18}/>出会いブースで仕上げる
            </button>
          </div>
        </aside>
      </div>
    </FirstStory>
    {dialog === "scan" && <ScanStudent visits={visit.encounters} students={students}
      onScan={(code) => encounter(visit.code, code)} onClose={() => setDialog(null)}/>}
    {dialog === "finish" && <FinishPass visit={visit} onClose={() => setDialog(null)}/>}
  </div>;
}

function Booth({ incomingCode }: { incomingCode: string }) {
  const { students } = useStudents();
  const [input, setInput] = useState(incomingCode ? displayCode(incomingCode) : "");
  const [camera, setCamera] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [encounterDialog, setEncounterDialog] = useState<"scan" | "phone" | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(Boolean(incomingCode));
  const initialRead = useRef(false);
  const locked = useRef(false);
  const { visit, accept, setVisit } = useSession();

  const lookup = useCallback(async (text: string) => {
    if (locked.current) return;
    const code = readCode(text, "session");
    setCamera(false);
    setError("");
    if (!code) { setError("受付コードを確認してください。"); setBusy(false); return; }
    locked.current = true;
    setInput(displayCode(code));
    setBusy(true);
    try {
      const { visit: found } = await visitRequest(`/${code}`);
      accept(found.original ? found : (await action(code, "start")).visit);
      window.history.replaceState(null, "", `/?view=booth&code=${code}`);
      setDialog(false);
      top();
    } catch (err) {
      setError(err instanceof Error ? err.message : "受付コードを読み取れませんでした。");
      setDialog(true);
    } finally { locked.current = false; setBusy(false); }
  }, [accept]);

  useEffect(() => {
    if (incomingCode && !initialRead.current) { initialRead.current = true; void lookup(incomingCode); }
  }, [incomingCode, lookup]);

  async function finish() {
    if (!visit || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      accept((await action(visit.code, "finish")).visit);
      top();
    } catch (err) {
      setError(err instanceof Error ? err.message : "物語を仕上げられませんでした。");
    } finally { locked.current = false; setBusy(false); }
  }

  function clear() {
    window.history.replaceState(null, "", "/?view=booth");
    setVisit(null);
    setInput("");
    setError("");
    setEncounterDialog(null);
    top();
  }

  const controls = visit && <div className="booth-actions">
    {!visit.final && <button className="button button-primary" type="button" disabled={busy}
      onClick={() => setEncounterDialog(localStorage.getItem(visitorKey) === visit.code ? "scan" : "phone")}>
      <Icon name="people"/>学生と出会う
    </button>}
    <button className="button button-secondary" type="button" disabled={busy} onClick={clear}>本棚に戻る</button>
    {!visit.final && <button className="button button-secondary" type="button" disabled={busy} onClick={() => void finish()}>
      <Icon name="spark"/>{busy ? "仕上げています" : "この物語を仕上げる"}
    </button>}
  </div>;

  return <>
    {visit?.final ? <>
      <header className="booth-toolbar">
        <div><p className="eyebrow">出会いブース</p><h1>{visit.name}さんの完成した小説</h1></div>
        {controls}
      </header>
      <FinalComposition visit={visit} onUpdate={accept}/>
    </> : visit?.story ? <FirstStory visit={visit} screen="booth" key={visit.code}>
      <header className="booth-toolbar">
        <div><p className="eyebrow">出会いブース · 出会った学生 {visit.encounters.length}人</p><h1>{visit.name}さんの小説</h1></div>
        {controls}
      </header>
      {error && <p className="feedback" role="alert">{error}</p>}
      <Reading story={visit.story} visit={visit} stage={draftLabel(visit.encounters.length + 1)}
        revealScope="booth" encounterCount={visit.encounters.length}/>
    </FirstStory> : <>
      <div className="shelf-toolbar">
        <button className="button button-primary" type="button" onClick={() => { setError(""); setDialog(true); }} disabled={busy}>
          <Icon name="scan"/>{busy ? "来場者の小説を開いています" : "来場者のIDを読み取る"}
        </button>
      </div>
      <Bookshelf/>
    </>}
    {encounterDialog === "scan" && visit && !visit.final && <ScanStudent
      visits={visit.encounters} students={students} onClose={() => setEncounterDialog(null)}
      onScan={async (studentCode) => {
        const result = await action(visit.code, "encounter", { studentCode });
        accept(result.visit);
        return result.result !== "duplicate";
      }}/>}
    {encounterDialog === "phone" && visit && !visit.final && <Modal title="学生と出会う" onClose={() => setEncounterDialog(null)}>
      <p className="modal-intro">来場者のスマホで「受付・来場者」を開き、「学生と出会う」を押します。発表を聞いたあと、学生のQRコードを読み取ってください。</p>
      <button className="button button-secondary full-width" type="button" onClick={() => setEncounterDialog(null)}>小説に戻る</button>
    </Modal>}
    {dialog && <Modal title="来場者のIDを読み取る" onClose={() => { setDialog(false); setCamera(false); }}>
      <p className="modal-intro">受付でつくった来場者のQRコードを読み取ってください。受付コードでも開けます。</p>
      {camera ? <CameraScanner onRead={(text) => void lookup(text)} onClose={() => setCamera(false)}/> :
        <button className="button button-primary full-width" type="button" disabled={busy} onClick={() => setCamera(true)}>
          <Icon name="camera"/>カメラを開く
        </button>}
      <form className="code-form" onSubmit={(event) => { event.preventDefault(); void lookup(input); }}>
        <label htmlFor="booth-code">受付コードを入力</label>
        <div className="code-input-row">
          <input id="booth-code" type="text" autoCapitalize="characters" spellCheck={false} autoComplete="off" maxLength={14}
            value={input} onChange={(event) => setInput(event.currentTarget.value)} placeholder="5文字−5文字"/>
          <button className="button button-secondary" type="submit" disabled={busy || !input.trim()}>{busy ? "読み取り中" : "小説を開く"}</button>
        </div>
      </form>
      {error && <p className="feedback" role="alert">{error}</p>}
    </Modal>}
  </>;
}

export function Exhibition({ view, studentCode, boothCode }: { view: string; studentCode: string; boothCode: string }) {
  const student = /^K\d{2}$/i.test(studentCode) ? studentCode.toUpperCase() : "";
  return <>
    <Header view={view}/>
    <main className={`site-main${view === "booth" ? " booth-main" : view === "students" ? " site-main-subpage" : ""}`} id="main">
      {view === "second" ? <SecondChapterBooth incomingCode={boothCode}/> : view === "booth" ? <Booth incomingCode={boothCode}/> : view === "students" ?
        <StudentBooths studentCode={student}/> : <Visitor incomingStudent={studentCode} reception={view !== "legacy"}/>}
    </main>
    {view !== "booth" && <footer className="site-footer">
      <div><BrandMark small/><span>克×進</span><span className="site-footer-caption">Webデザイン学生展示</span></div>
    </footer>}
  </>;
}
