"use client";

import { Play } from "lucide-react";

import { LinePicker, RuleOptions } from "@/components/GameOptions";
import { MapPreview } from "@/components/MapPreview";
import { PreviewArea, ScreenFrame, ScreenTitle } from "@/components/screens/ScreenFrame";
import { Button } from "@/components/ui/button";
import type { GameSettings } from "@/lib/game";
import { countStations, REGIONS } from "@/lib/regions";

/** 싱글플레이 설정. 지역은 처음 화면에서 골라 온다. */
export function SetupScreen({
  settings,
  onChange,
  onStart,
  onBack,
}: {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onStart: () => void;
  onBack: () => void;
}) {
  const region = REGIONS[settings.region];
  const ready = settings.lines.length > 0;

  return (
    <ScreenFrame
      backLabel="처음으로"
      onBack={onBack}
      aside={
        <PreviewArea>
          <MapPreview
            region={settings.region}
            lines={settings.lines}
            className="size-full"
          />
        </PreviewArea>
      }
      footer={
        <Button size="xl" className="w-full" disabled={!ready} onClick={onStart}>
          {ready ? (
            <>
              <Play fill="currentColor" />
              시작
            </>
          ) : (
            "노선을 선택하세요"
          )}
        </Button>
      }
    >
      <div className="mt-4 flex flex-col gap-2 lg:mt-[2.6cqw] lg:flex-row lg:items-baseline lg:gap-[3.3cqw]">
        <ScreenTitle>{region.label}</ScreenTitle>
        <p className="tnum text-[34px] leading-[1.1] font-bold tracking-tight lg:text-[8.2cqw]">
          {countStations(region, settings.lines)}역
        </p>
      </div>
      <div className="mt-5 lg:mt-[4.4cqw]">
        <LinePicker settings={settings} onChange={onChange} />
      </div>
      <div className="mt-6 lg:mt-[5.6cqw]">
        <RuleOptions settings={settings} onChange={onChange} />
      </div>
    </ScreenFrame>
  );
}
