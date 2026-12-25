import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { AnswerPlate } from "./AnswerPlate";
import { REGIONS } from "@/lib/regions";

/*
  한글을 치고 Enter를 누르면 브라우저마다 이벤트가 다른 순서로 온다.
  어떤 순서로 와도 답은 정확히 한 번 나가고 입력칸은 비어야 한다.
*/
const onSubmit = vi.fn();
const field = () => screen.getByRole<HTMLInputElement>("searchbox");
const pass = (ms: number) => {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers();
  onSubmit.mockReset();
  // 처음 한 답이 '방금 낸 답'으로 여겨지지 않게 페이지가 열린 뒤 시간이 좀 흐른 것으로 둔다.
  vi.advanceTimersByTime(5_000);
  render(
    <AnswerPlate
      ref={null}
      line={REGIONS.busan.lines[0]}
      solved={0}
      disabled={false}
      onSubmit={onSubmit}
      onPickLine={() => {}}
    />,
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const type = (value: string) => fireEvent.input(field(), { target: { value } });
const enter = (isComposing: boolean) => fireEvent.keyDown(field(), { key: "Enter", isComposing });

test("조합이 끝난 글자에 Enter를 누르면 바로 한 번 낸다", () => {
  type("서면");
  enter(false);
  expect(onSubmit.mock.calls).toEqual([["서면"]]);
  expect(field().value).toBe("");
});

test("조합 중에 Enter를 누르면 조합이 끝난 뒤에 한 번 낸다", () => {
  fireEvent.compositionStart(field());
  type("서면");
  enter(true);
  expect(onSubmit).not.toHaveBeenCalled();
  fireEvent.compositionEnd(field());
  pass(500);
  expect(onSubmit.mock.calls).toEqual([["서면"]]);
  expect(field().value).toBe("");
});

test("조합이 끝났다고 알려 주지 않는 키보드에서도 낸다", () => {
  type("서면");
  enter(true);
  pass(100);
  expect(onSubmit.mock.calls).toEqual([["서면"]]);
});

test("Enter 뒤에 마지막 글자가 되살아나도 두 번 내지 않는다", () => {
  type("서면");
  enter(true);
  fireEvent.compositionEnd(field());
  type("면");
  enter(false);
  pass(500);
  expect(onSubmit.mock.calls).toEqual([["서면"]]);
  expect(field().value).toBe("");
});

test("빈칸은 내지 않는다", () => {
  type("  ");
  enter(false);
  expect(onSubmit).not.toHaveBeenCalled();
});

test("같은 답을 다시 내는 것은 막지 않는다", () => {
  type("서면");
  enter(false);
  pass(400);
  type("서면");
  enter(false);
  expect(onSubmit).toHaveBeenCalledTimes(2);
});
