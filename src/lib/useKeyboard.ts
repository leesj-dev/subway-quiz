"use client";

import { useEffect, useRef, type RefObject } from "react";

export type KeyboardState = {
  /** 화면 아래쪽에서 키보드가 덮은 높이(px). 없으면 0. */
  height: number;
  /** 브라우저가 화면을 밀어 올린 만큼(px). 보통 0이다. */
  offsetTop: number;
};

/** 이보다 조금 가려진 것은 키보드가 아니라 주소창 따위다. */
const THRESHOLD = 60;
/** 예상한 높이로 먼저 움직인 뒤, 키보드가 정말 올라오기를 기다려 주는 시간. */
const GRACE_MS = 700;
const MEMORY_KEY = "sq:keyboard";

/**
 * 휴대폰 키보드가 덮은 높이를 알려 준다.
 *
 * 키보드는 페이지를 줄이지 않고 그 위를 덮으므로 visualViewport를 읽어야 한다. 그런데
 * 브라우저는 키보드가 다 올라온 뒤에야 바뀐 크기를 알려 주기도 해서, 그때 움직이면 늘
 * 한 박자 늦는다. 지난번 높이를 기억해 두었다가 포커스가 가는 순간 같이 움직이고,
 * 실제 값이 오면 거기에 맞춘다.
 *
 * 리액트 상태로 두지 않고 콜백으로 알린다. 키보드가 움직이는 동안 화면을 다시 그리지 않는다.
 */
export function useKeyboard(
  rootRef: RefObject<HTMLElement | null>,
  onChange: (state: KeyboardState) => void,
) {
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const root = rootRef.current;
    const viewport = window.visualViewport;
    if (!root || !viewport) return;

    const touch = window.matchMedia("(pointer: coarse)").matches;
    let sent: KeyboardState = { height: 0, offsetTop: 0 };
    let waiting: number | undefined;

    const isField = (target: EventTarget | null) => target instanceof HTMLInputElement;

    const send = (next: KeyboardState) => {
      if (next.height === sent.height && next.offsetTop === sent.offsetTop) return;
      sent = next;
      onChangeRef.current(next);
    };

    const measure = () => {
      // 두 손가락으로 페이지를 확대한 동안에는 따라 움직이지 않는다.
      if (viewport.scale > 1.01) return;
      // 포커스를 따라 페이지가 밀렸으면 되돌린다. 게임 화면은 스크롤할 것이 없다.
      if (window.scrollY) window.scrollTo({ top: 0, behavior: "instant" });
      const offsetTop = Math.max(0, Math.round(viewport.offsetTop));
      // 화면에 고정된 우리 상자를 기준으로 잰다. 키보드가 페이지 자체를 줄이는
      // 브라우저에서는 상자도 같이 줄어들어 저절로 0이 된다.
      const covered = Math.round(root.clientHeight - offsetTop - viewport.height);
      // 입력을 마친 뒤 키보드가 내려가는 중에 오는 값은 무시한다. 이미 내려간 셈 쳤다.
      const height = covered > THRESHOLD && isField(document.activeElement) ? covered : 0;
      if (height) {
        window.clearTimeout(waiting);
        waiting = undefined;
        localStorage.setItem(MEMORY_KEY, `${window.innerWidth}:${height}`);
      } else if (waiting !== undefined) {
        return;
      }
      send({ height, offsetTop });
    };

    const onFocusIn = (e: FocusEvent) => {
      if (!touch || sent.height || !isField(e.target)) return;
      const [width, remembered] = (localStorage.getItem(MEMORY_KEY) ?? "").split(":").map(Number);
      // 화면을 돌리면 키보드 높이도 달라진다. 아는 값이 없으면 대강 어림한다.
      const height =
        width === window.innerWidth ? remembered : Math.round(window.innerHeight * 0.4);
      send({ height, offsetTop: 0 });
      // 외장 키보드를 쓰면 화면 키보드가 올라오지 않는다. 그때는 제자리로 돌아온다.
      waiting = window.setTimeout(() => {
        waiting = undefined;
        measure();
      }, GRACE_MS);
    };

    const onFocusOut = (e: FocusEvent) => {
      if (!isField(e.target) || isField(e.relatedTarget)) return;
      window.clearTimeout(waiting);
      waiting = undefined;
      if (touch) send({ height: 0, offsetTop: 0 });
    };

    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    root.addEventListener("focusin", onFocusIn);
    root.addEventListener("focusout", onFocusOut);
    return () => {
      window.clearTimeout(waiting);
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
    };
  }, [rootRef]);
}
