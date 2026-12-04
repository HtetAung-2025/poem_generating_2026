"use client";

import { useCallback, useEffect, useState } from "react";
import type { Visit } from "@/lib/visit-types";
import { createVisit, visitRequest } from "./client";
import { BlankState, clearCreation, Entrance, recoverCreation, StudentBooths, VisitPass, visitorKey } from "./experience-parts";
import { BrandMark, Icon } from "./visual";
import { SecondChapterBooth } from "./second-chapter";
import { PoemGallery } from "./poem-gallery";

const nav = [
  { view: "visitor", href: "/", label: "受付・来場者" },
  { view: "second", href: "/?view=second", label: "第二章" },
  { view: "poem-gallery", href: "/?view=poem-gallery", label: "詩のギャラリー" }
];

function Header({ view }: { view: string }) {
  return <header className="site-header">
    <div className="site-header-inner">
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="brand" aria-label="克×進 受付・来場者"><BrandMark/><span>克<span>×</span>進</span></a>
      <nav className="site-nav" aria-label="展示の画面">
        {nav.map((entry) => <a key={entry.view} href={entry.href} aria-current={view === entry.view ? "page" : undefined}>{entry.label}</a>)}
      </nav>
    </div>
  </header>;
}

function Visitor() {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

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
        setVisit(result.visit);
      } else {
        setVisit((await visitRequest(`/${code}`)).visit);
      }
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "IDを開けませんでした。");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void restore(), 0);
    return () => window.clearTimeout(timer);
  }, [restore]);

  function restart() {
    localStorage.removeItem(visitorKey);
    clearCreation();
    setVisit(null);
    setLoadError("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  if (!visit && (loading || loadError)) return <>
    <BlankState onRetry={() => void restore()} error={loadError}/>
    {loadError && <button className="text-button centered" type="button" onClick={restart}>新しいIDをつくる</button>}
  </>;
  if (!visit) return <Entrance onCreate={(created) => {
    setVisit(created);
    window.scrollTo({ top: 0, behavior: "instant" });
  }}/>;

  return <div className="visit-page">
    <div className="subpage-heading">
      <p className="eyebrow"><Icon name="id" size={17}/>受付</p>
      <h1>{visit.name}さんの来場者ID</h1>
      <p>受付はこれで完了です。QRコードを撮影するか受付コードを控えて、第二章ブースでお見せください。</p>
    </div>
    <section className="visitor-pass-panel" aria-label="第二章ブースに見せるQRコード"><VisitPass visit={visit} destination="second"/></section>
    <button className="text-button centered" type="button" onClick={restart}>別の来場者のIDをつくる</button>
  </div>;
}

export function Exhibition({ view, studentCode, boothCode }: { view: string; studentCode: string; boothCode: string }) {
  const student = /^K\d{2}$/i.test(studentCode) ? studentCode.toUpperCase() : "";
  return <>
    <Header view={view}/>
    <main className={`site-main${view === "booth" ? " booth-main" : view === "students" ? " site-main-subpage" : ""}`} id="main">
      {view === "second" ? <SecondChapterBooth incomingCode={boothCode}/> : view === "poem-gallery" || view === "booth" ? <PoemGallery/> : view === "students" || (view === "legacy" && student) ?
        <StudentBooths studentCode={student}/> : <Visitor/>}
    </main>
    {view !== "booth" && <footer className="site-footer">
      <div><BrandMark small/><span>克×進</span><span className="site-footer-caption">Webデザイン学生展示</span></div>
    </footer>}
  </>;
}
