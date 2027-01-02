import { useCallback, useEffect, useRef } from "react";

import type { MapEngineHandle } from "@/lib/mapEngine";
import { useKeyboard, type KeyboardState } from "@/lib/useKeyboard";

/** 키보드와 함께 입력칸이 움직이는 시간. 입력칸의 transition과 같아야 한다. */
const DOCK_MS = 320;
/** 키보드 바로 위에 띄울 때 남기는 틈. */
const DOCK_GAP = 8;

/**
 * 키보드가 올라와도 화면을 다시 짜지 않는다. 입력칸 묶음(dock)만 키보드 위로 밀어 올리고,
 * 노선도에는 가려진 폭을 알려 주어 보던 자리를 남은 영역으로 옮기게 한다.
 * transform만 바뀌므로 움직이는 동안 레이아웃 계산도 리액트 렌더도 없다.
 */
export function useDock(engine: MapEngineHandle | null) {
  const rootRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const keyboard = useRef<KeyboardState>({ height: 0, offsetTop: 0 });

  const arrange = useCallback(
    (duration: number) => {
      const [root, header, dock] = [rootRef.current, headerRef.current, dockRef.current];
      if (!root || !header || !dock) return;
      const { height, offsetTop } = keyboard.current;
      const wide = window.matchMedia("(min-width: 1024px)").matches;

      // 입력칸 아래에 원래 있던 여백(홈 표시줄 자리 등)은 키보드가 대신 채운다.
      const below =
        root.clientHeight -
        (dock.offsetTop + dock.offsetHeight) +
        parseFloat(getComputedStyle(dock).paddingBottom);
      const lift = (height ? Math.max(0, height - below + DOCK_GAP) : 0) - offsetTop;
      dock.style.transform = lift ? `translateY(${-lift}px)` : "";
      header.style.transform = offsetTop ? `translateY(${offsetTop}px)` : "";

      const covered = root.clientHeight - dock.offsetTop + Math.max(0, lift);
      engine?.setInsets(
        wide
          ? { top: 12, right: 72, bottom: covered + 8, left: 0 }
          : { top: header.offsetHeight + offsetTop, right: 0, bottom: covered + 12, left: 0 },
        duration,
        height > 0,
      );
    },
    [engine],
  );

  useEffect(() => {
    arrange(0);
    const observer = new ResizeObserver(() => arrange(0));
    for (const { current } of [rootRef, headerRef, dockRef]) {
      if (current) observer.observe(current);
    }
    return () => observer.disconnect();
  }, [arrange]);

  useKeyboard(rootRef, (next) => {
    keyboard.current = next;
    arrange(DOCK_MS);
  });

  return { rootRef, headerRef, dockRef };
}
