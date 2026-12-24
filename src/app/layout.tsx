import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { preload } from "react-dom";

import { ThemeToggle } from "@/components/ThemeToggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "지하철 게임",
  description: "지하철 노선도를 보고 역 이름을 맞히는 게임",
  icons: {
    icon: "data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%2210 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🚇</text></svg>",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  // 키보드가 올라와도 페이지 크기는 그대로 둔다. 가려진 만큼은 useKeyboard가 직접 피한다.
  interactiveWidget: "resizes-visual",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
    { media: "(prefers-color-scheme: dark)", color: "#1b1c20" },
  ],
};

/**
 * 테마는 첫 페인트 전에 정해져야 깜빡이지 않는다.
 * 리액트가 붙기 전에 돌도록 head에 인라인으로 넣는다.
 * 직접 고른 적이 없으면 시스템 테마를 따르고, 켜 둔 동안 바뀌어도 바로 반영한다.
 */
const THEME_BOOTSTRAP = `
(function(){try{
  var system = window.matchMedia('(prefers-color-scheme: dark)');
  var apply = function(){
    var saved = localStorage.getItem('sq:theme');
    var dark = saved ? saved === 'dark' : system.matches;
    document.documentElement.classList.toggle('dark', dark);
  };
  apply();
  system.addEventListener('change', apply);
}catch(e){}})();
`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // CSS를 다 읽은 뒤에야 받기 시작하면 시스템 폰트가 보이는 시간이 길어진다.
  preload("/fonts/Pretendard-Bold.woff2", { as: "font", type: "font/woff2", crossOrigin: "" });

  return (
    <html lang="ko" suppressHydrationWarning>
      <body className="antialiased">
        <Script
          id="theme-bootstrap"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: THEME_BOOTSTRAP }}
        />
        {children}
        <ThemeToggle />
      </body>
    </html>
  );
}
