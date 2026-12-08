"use client";

import { useCallback, useEffect, useState } from "react";
import type { Visit } from "@/lib/visit-types";
import { visitRequest } from "./client";
import { clearCreation, recoverCreation, visitorKey } from "./visitor-utils";
import { StudentBooths } from "./exhibition-components";
import { BrandMark, Icon } from "./visual";
import { SecondChapterBooth } from "./second-chapter";
import { PoemGallery } from "./poem-gallery";

const nav = [
  { view: "second", href: "/?view=second", label: "第二章" },
  { view: "poem-gallery", href: "/?view=poem-gallery", label: "詩のギャラリー" }
];

function Header({ view }: { view: string }) {
  const displayNav = nav;
  
  return <header className="site-header">
    <div className="site-header-inner">
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="brand" aria-label="克×進 受付・来場者"><BrandMark/><span>克<span>×</span>進</span></a>
      <nav className="site-nav" aria-label="展示の画面">
        {displayNav.map((entry) => <a key={entry.view} href={entry.href} aria-current={view === entry.view ? "page" : undefined}>{entry.label}</a>)}
      </nav>
    </div>
  </header>;
}

function Visitor() {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");

  const restore = useCallback(async () => {
    const code = localStorage.getItem(visitorKey);
    if (!code) return;
    setLoading(true);
    setLoadError("");
    try {
      setVisit((await visitRequest(`/${code}`)).visit);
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

  if (!visit) return <div className="visitor-page">
    <div className="subpage-heading">
      <p className="eyebrow"><Icon name="id" size={17}/>受付</p>
      <h1>QRコードをスキャン</h1>
      <p>Visitor ID作成システムで生成されたQRコードをスキャンしてください。</p>
    </div>
    {loadError && <div className="error-message" style={{ padding: "1em", marginBottom: "1em", backgroundColor: "#fee", color: "#c00" }}>
      {loadError}
      <button className="text-button" type="button" onClick={() => setLoadError("")} style={{ marginLeft: "1em" }}>閉じる</button>
    </div>}
    <div style={{ padding: "2em", textAlign: "center" }}>
      <p>QRコードスキャナーは現在開発中です。</p>
      <p><code>app/scanning.tsx</code> を参照してください。</p>
    </div>
  </div>;

  return <div className="visit-page">
    <div className="subpage-heading">
      <p className="eyebrow"><Icon name="id" size={17}/>受付</p>
      <h1>{visit.name}さんの来場者ID</h1>
      <p>受付はこれで完了です。QRコードを撮影するか受付コードを控えて、第二章ブースでお見せください。</p>
    </div>
    <section className="visitor-pass-panel" aria-label="第二章ブースに見せるQRコード">
      <div style={{ padding: "2em", textAlign: "center" }}>
        <p>Visitor ID: <strong>{visit.code}</strong></p>
      </div>
    </section>
    <button className="text-button centered" type="button" onClick={restart}>別のQRコードをスキャンする</button>
  </div>;
}

export function Exhibition({ view, studentCode, boothCode }: { view: string; studentCode: string; boothCode: string }) {
  const student = /^K\d{2}$/i.test(studentCode) ? studentCode.toUpperCase() : "";
  return <>
    <Header view={view}/>
    <main className={`site-main${view === "booth" ? " booth-main" : view === "students" ? " site-main-subpage" : view === "second" ? " poem-main" : ""}`} id="main">
      {view === "second" ? <SecondChapterBooth incomingCode={boothCode}/> : view === "poem-gallery" || view === "booth" ? <PoemGallery/> : view === "students" || (view === "legacy" && student) ?
        <StudentBooths studentCode={student}/> : <Visitor/>}
    </main>
    {view !== "booth" && <footer className="site-footer">
      <div><BrandMark small/><span>克×進</span><span className="site-footer-caption">Webデザイン学生展示</span></div>
    </footer>}
  </>;
}
