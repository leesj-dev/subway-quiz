/** 주소로 쓰는 화면들. 무엇을 그릴지는 레이아웃에 있는 App이 정한다. */
export const dynamicParams = false;

export function generateStaticParams() {
  return [[], ["setup"], ["play"], ["multi"], ["room"]].map((screen) => ({ screen }));
}

export default function Page() {
  return null;
}
