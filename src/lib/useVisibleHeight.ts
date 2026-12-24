"use client";

import { useSyncExternalStore } from "react";

/**
 * 실제로 눈에 보이는 영역의 높이와 위치.
 *
 * 휴대폰 키보드는 페이지를 줄이지 않고 그 위를 덮는다. svh·dvh로는 가려진 만큼을
 * 알 수 없어서 visualViewport를 직접 읽는다.
 */
function subscribe(onChange: () => void) {
  const vv = window.visualViewport;
  const target: EventTarget = vv ?? window;
  target.addEventListener("resize", onChange);
  target.addEventListener("scroll", onChange);
  return () => {
    target.removeEventListener("resize", onChange);
    target.removeEventListener("scroll", onChange);
  };
}

// 스냅샷은 값이 같으면 같은 참조여야 하므로 문자열로 주고받는다.
let last = "0:0";
function snapshot() {
  const vv = window.visualViewport;
  if (!vv) return `${window.innerHeight}:0`;
  // 두 손가락으로 페이지를 확대한 동안에는 화면을 따라 줄이지 않는다.
  if (vv.scale > 1.01) return last;
  last = `${Math.round(vv.height)}:${Math.round(vv.offsetTop)}`;
  return last;
}

export function useVisibleHeight() {
  const [height, top] = useSyncExternalStore(subscribe, snapshot, () => "0:0")
    .split(":")
    .map(Number);
  return { height, top };
}
