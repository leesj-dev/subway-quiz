/**
 * 처음 화면 열차의 모양. 카카오맵 초정밀 지하철의 열차처럼, 위에서 비스듬히 내려다본
 * 흰 차체에 노선 색 띠를 두른다. (0, 0)이 열차 가운데다.
 */
export const TRAIN = {
  length: 28,
  /** 차체 아래로 살짝 보이는 옆면(노선 색)의 두께. */
  side: 1.3,
  glassColor: "#25262b",
};

const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/** 창문 넷의 가운데 위치. 앞머리 쪽이 비어 있다. */
const WINDOWS = [-10.5, -6.3, 2.4, 6.4];

/**
 * facing은 앞머리 방향(1이면 오른쪽, -1이면 왼쪽), side는 창문이 보이는 쪽(1이면 아래, -1이면 위).
 * 그 사이 값이면 차체는 제자리에 있고 앞머리·창문만 옮겨 가는 중간 모양이 된다.
 */
export function shapeTrain(facing: number, side = 1) {
  const y = -0.5 * side;
  /** 양 끝이 앞머리인 정도(0~1). 0이면 모서리만 둥근 뒤쪽이다. */
  const [left, right] = [(1 - facing) / 2, (1 + facing) / 2];

  const corner = (nose: number) => ({
    x: mix(11.4, 7.6, nose),
    bendX: mix(13.13, 11.6, nose),
    bendY: mix(3.63, 2.4, nose),
    y: mix(1.9, 0, nose),
  });
  const [l, r] = [corner(left), corner(right)];
  const body =
    `M${-l.x} ${y - 4.5}H${r.x}` +
    `C${r.bendX} ${y - 4.5} 14 ${y - r.bendY} 14 ${y - r.y}V${y + r.y}` +
    `C14 ${y + r.bendY} ${r.bendX} ${y + 4.5} ${r.x} ${y + 4.5}H${-l.x}` +
    `C${-l.bendX} ${y + 4.5} -14 ${y + l.bendY} -14 ${y + l.y}V${y - l.y}` +
    `C-14 ${y - l.bendY} ${-l.bendX} ${y - 4.5} ${-l.x} ${y - 4.5}Z`;

  const [back, front] = [-1.6 * facing - 1.4, -1.6 * facing + 1.4];
  const tip = 0.9 * facing;
  const band =
    `M${back} ${y - 4.5}H${front}L${front + tip} ${y + 2 * side} ${front} ${y + 4.5}` +
    `H${back}L${back + tip} ${y + 2 * side}Z`;

  const below = side < 0 ? -1 : 1;
  const slant = 0.3 * facing;
  const windows = WINDOWS.map((at, i) => {
    const x = mix(-WINDOWS[WINDOWS.length - 1 - i], at, right);
    const [outer, inner] = [y + 3.8 * below, y + 2.7 * below];
    return (
      `M${x - 1.5} ${outer}L${x - 1.5 + 2 * slant} ${inner}` +
      `H${x + 1.45 + 2 * slant}L${x + 1.45} ${outer}Z`
    );
  }).join("");

  const windshield = (end: 1 | -1) =>
    `M${9.5 * end} ${y - 3}Q${12.9 * end} ${y - 2.4} ${12.9 * end} ${y}` +
    `T${9.5 * end} ${y + 3}Q${10.9 * end} ${y} ${9.5 * end} ${y - 3}Z`;

  return {
    body,
    band,
    /** 유리는 옮겨 가는 동안 한쪽이 옅어지고 다른 쪽이 짙어진다. */
    glass: [
      { path: windows, opacity: Math.abs(side) },
      { path: windshield(-1), opacity: left },
      { path: windshield(1), opacity: right },
    ],
  };
}
