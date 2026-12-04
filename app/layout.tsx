import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "詩からはじまる、出会い｜克×進",
  description: "あなたの個性と学生の個性から、詩をつくる体験。",
  referrer: "no-referrer",
  icons: { icon: "/favicon.svg" }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ja"><body>{children}</body></html>;
}
