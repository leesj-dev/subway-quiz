import { App } from "@/components/App";

/**
 * 앱은 페이지가 아니라 레이아웃에 둔다. 페이지는 주소가 바뀌면 새로 만들어지지만
 * 레이아웃은 그대로 남아서, 뒤로 가기를 눌러도 하던 게임이 사라지지 않는다.
 */
export default function GameLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <App />
      {children}
    </>
  );
}
