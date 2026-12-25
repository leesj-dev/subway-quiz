import { Component, type ReactNode } from "react";
import { House, RotateCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { writeCurrentMatch } from "@/lib/storage";

/** 그리다가 예상 못 한 오류가 나면 흰 화면 대신 이 화면을 보여 준다. */
export class ErrorScreen extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="flex min-h-[100svh] animate-rise-in flex-col items-start justify-center gap-5 px-5 lg:px-14">
        <h1 className="text-[28px] leading-tight font-bold tracking-[-0.03em] lg:text-4xl">
          화면을 표시하지 못했습니다
        </h1>
        <div className="flex gap-2">
          <Button size="lg" onClick={() => window.location.reload()}>
            <RotateCw />
            다시 불러오기
          </Button>
          <Button
            size="lg"
            variant="secondary"
            onClick={() => {
              // 하던 방에서 난 오류면 돌아가자마자 또 난다. 방을 잊고 처음부터 연다.
              try {
                writeCurrentMatch(null);
              } finally {
                window.location.assign("/");
              }
            }}
          >
            <House />
            처음으로
          </Button>
        </div>
      </main>
    );
  }
}
