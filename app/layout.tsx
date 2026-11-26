import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "出会うたび、小説が生まれ変わる｜克×進",
  description: "4つのかたちでIDをつくり、学生との出会いを一編の小説と12秒のAI動画に。",
  referrer: "no-referrer",
  icons: { icon: "/favicon.svg" }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ja"><body>{children}</body></html>;
}
