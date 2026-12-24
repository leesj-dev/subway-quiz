import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { useCountdown } from "./useCountdown";

beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => vi.useRealTimers());

const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

test("초가 바뀔 때만 다시 그리고, 끝나면 한 번 알린 뒤 멈춘다", () => {
  const onEnd = vi.fn();
  let renders = 0;
  const { result } = renderHook(() => {
    renders += 1;
    return useCountdown(1_003_000, onEnd);
  });
  expect(result.current).toBe(3);

  pass(3_250);
  expect(result.current).toBe(0);
  expect(onEnd).toHaveBeenCalledOnce();
  expect(renders).toBeLessThanOrEqual(5);

  // 멀티플레이는 시작한 뒤에도 이 훅이 살아 있다. 판 내내 화면을 다시 그리면 안 된다.
  const settled = renders;
  pass(60_000);
  expect(renders).toBe(settled);
  expect(vi.getTimerCount()).toBe(0);
  expect(onEnd).toHaveBeenCalledOnce();
});

test("탭이 잠들었다 깨어나면 지난 시간을 한꺼번에 따라잡는다", () => {
  const { result } = renderHook(() => useCountdown(1_060_000));
  act(() => {
    vi.setSystemTime(1_045_000);
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(result.current).toBe(15);
});

test("끝나는 시각이 뒤로 밀리면 다시 센다", () => {
  const { result, rerender } = renderHook(({ at }) => useCountdown(at), {
    initialProps: { at: 1_000_000 },
  });
  expect(result.current).toBe(0);
  rerender({ at: 1_010_000 });
  expect(result.current).toBe(10);
  pass(4_000);
  expect(result.current).toBe(6);
});
