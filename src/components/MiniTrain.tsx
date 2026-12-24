import { shapeTrain, TRAIN } from "@/lib/train";

const { body, band, glass } = shapeTrain(1);

/** 오른쪽으로 달리는 작은 열차. 처음 화면을 다니는 것과 같은 모양이다. */
export function MiniTrain({
  color,
  className,
  style,
}: {
  color: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <svg viewBox="-15 -7 30 14" aria-hidden className={className} style={style}>
      <path d={body} fill={color} transform={`translate(0 ${TRAIN.side})`} />
      <path d={body} fill="#fff" stroke="#000" strokeOpacity="0.3" strokeWidth="0.6" />
      <path d={band} fill={color} />
      {glass.map(({ path, opacity }, i) => (
        <path key={i} d={path} fill={TRAIN.glassColor} opacity={opacity} />
      ))}
    </svg>
  );
}
