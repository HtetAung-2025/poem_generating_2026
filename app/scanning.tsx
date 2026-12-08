"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "./visual";
import { visitorQrCode } from "@/lib/visitor-qr.mjs";

export function Modal({ title, onClose, children, wide = false }: {
  title: string; onClose: () => void; children: ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog
    ref={ref} className={wide ? "modal modal-wide" : "modal"} aria-labelledby={heading}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.currentTarget === event.target) onClose(); }}
  >
    <div className="modal-inner">
      <div className="modal-heading">
        <h2 id={heading}>{title}</h2>
        <button type="button" className="icon-button" aria-label="閉じる" onClick={onClose}><Icon name="close"/></button>
      </div>
      {children}
    </div>
  </dialog>;
}

export function QrCode({ query, label, raw = false }: { query: string; label: string; raw?: boolean }) {
  const [data, setData] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    import("qrcode").then(async ({ toDataURL }) => {
      const value = raw ? query : new URL(query, window.location.origin).href;
      const encoded = await toDataURL(value, {
        width: 256, margin: 4, errorCorrectionLevel: "M",
        color: { dark: "#1A1A1A", light: "#ffffff" }
      });
      if (active) { setData(encoded); setFailed(false); }
    }).catch(() => { if (active) { setData(""); setFailed(true); } });
    return () => { active = false; };
  }, [query, raw]);
  return <div className="qr-frame">
    {data ? <img src={data} width={176} height={176} alt={label}/> : failed
      ? <span role="alert">QRコードを作成できませんでした。</span>
      : <span aria-hidden="true"><Icon name="scan" size={44}/></span>}
  </div>;
}

export function CameraScanner({ onRead, onClose }: { onRead: (text: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const read = useRef(onRead);
  read.current = onRead;
  const [status, setStatus] = useState("カメラを準備しています");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    let stream: MediaStream | null = null;
    let animation = 0;
    let last = 0;
    const element = video.current!;
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { willReadFrequently: true });
    async function start() {
      try {
        if (!context || !navigator.mediaDevices?.getUserMedia) throw new Error("camera");
        const { default: decode } = await import("jsqr");
        if (!alive) return;
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (!alive) { stream.getTracks().forEach((track) => track.stop()); return; }
        element.srcObject = stream;
        await element.play();
        if (!alive) return;
        setReady(true);
        setStatus("枠にQRコードを合わせてください");
        function detect(time: number) {
          if (!alive) return;
          if (time - last > 140 && element.videoWidth && context) {
            last = time;
            const scale = Math.min(1, 680 / Math.max(element.videoWidth, element.videoHeight));
            const w = Math.round(element.videoWidth * scale);
            const h = Math.round(element.videoHeight * scale);
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            context.drawImage(element, 0, 0, w, h);
            const code = decode(context.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" });
            if (code) {
              read.current(code.data);
              return;
            }
          }
          animation = requestAnimationFrame(detect);
        }
        animation = requestAnimationFrame(detect);
      } catch {
        stream?.getTracks().forEach((track) => track.stop());
        if (alive) setStatus("カメラを使えませんでした。コード入力でも読み取れます。");
      }
    }
    void start();
    return () => {
      alive = false;
      cancelAnimationFrame(animation);
      stream?.getTracks().forEach((track) => track.stop());
      element.srcObject = null;
    };
  }, []);

  return <div className="camera-box">
    <div className={`camera-frame${ready ? " camera-frame-ready" : ""}`}>
      <video ref={video} muted playsInline aria-label="QRコード読み取り用カメラ"/>
      {ready && <span className="camera-target"/>}
    </div>
    <p role="status">{status}</p>
    <button className="text-button" type="button" onClick={onClose}>カメラを閉じる</button>
  </div>;
}

export function readCode(text: string, kind: "student" | "session") {
  let value = text.trim();
  if (kind === "session" && value.startsWith("{")) value = visitorQrCode(value);
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      if (url.origin !== window.location.origin) return "";
      value = url.searchParams.get(kind === "student" ? "student" : "code") || "";
    } catch { return ""; }
  }
  value = value.toUpperCase().replace(/[-\s]/g, "");
  return (kind === "student" ? /^K\d{2}$/ : /^[A-Z0-9]{10,12}$/).test(value) ? value : "";
}

export const displayCode = (code: string) => code.length === 10 ? `${code.slice(0, 5)}-${code.slice(5)}` : code.length === 12 ? `${code.slice(0, 6)}-${code.slice(6)}` : code;
