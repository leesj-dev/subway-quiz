"use client";

import { Moon, Sun } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * 현재 테마를 리액트 상태로 들고 있지 않는다.
 * 아이콘은 CSS(dark:)로 갈리고 버튼은 html 클래스만 뒤집는다 —
 * 그래야 서버 렌더와 어긋날 여지가 없다.
 */
export function toggleTheme() {
  const dark = document.documentElement.classList.toggle("dark");
  localStorage.setItem("sq:theme", dark ? "dark" : "light");
}

export function ThemeIcon({ className }: { className?: string }) {
  return (
    <>
      <Moon className={cn("size-5 dark:hidden", className)} />
      <Sun className={cn("hidden size-5 dark:block", className)} />
    </>
  );
}

/**
 * 화면 구석에 떠 있는 버튼. 게임 화면은 자기 버튼 묶음 안에 테마 버튼이 있으므로
 * `data-own-theme`를 달아 이 버튼을 감춘다.
 */
export function ThemeToggle() {
  return (
    <button
      type="button"
      aria-label="테마 전환"
      onClick={toggleTheme}
      className="fixed top-2.5 right-2.5 z-30 grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [body:has([data-own-theme])_&]:hidden"
    >
      <ThemeIcon className="size-4" />
    </button>
  );
}
