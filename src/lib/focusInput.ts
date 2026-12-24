/*
  iOS는 입력칸에 포커스가 가는 순간, 키보드에 가려질 자리에 있으면 페이지를 통째로 밀어 올린다.
  입력칸은 우리가 키보드 위로 옮기므로 이 동작까지 겹치면 화면이 두 번 튄다.

  포커스를 주는 그 순간에만 입력칸이 화면 위쪽에 있는 것처럼 보이게 해서 밀어 올릴 이유를
  없앤다. 그려지기 전에 되돌리므로 눈에는 보이지 않는다. Base UI의
  Drawer.VirtualKeyboardProvider(MIT)가 쓰는 방법이다.
*/
export function focusWithoutScroll(input: HTMLElement) {
  if (document.activeElement === input) return;
  const { opacity, transform, transition } = input.style;
  Object.assign(input.style, {
    transition: "none",
    opacity: "0",
    transform: "translateY(-2000px)",
  });
  try {
    input.focus({ preventScroll: true });
  } finally {
    Object.assign(input.style, { opacity, transform, transition });
  }
}
