import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

import { ErrorScreen } from "./ErrorScreen";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

test("그리다가 오류가 나면 흰 화면 대신 다시 불러오기를 보여 준다", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const Broken = () => {
    throw new Error("고장");
  };
  render(
    <ErrorScreen>
      <Broken />
    </ErrorScreen>,
  );
  expect(screen.getByRole("button", { name: "다시 불러오기" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "처음으로" })).toBeTruthy();
});

test("오류가 없으면 그대로 보여 준다", () => {
  render(<ErrorScreen>게임</ErrorScreen>);
  expect(screen.getByText("게임")).toBeTruthy();
});
