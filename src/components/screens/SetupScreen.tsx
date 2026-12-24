"use client";

import { Play } from "lucide-react";

import { LineOptions, RuleOptions } from "@/components/GameOptions";
import { MapPreview } from "@/components/MapPreview";
import { PreviewArea, ScreenFrame } from "@/components/screens/ScreenFrame";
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
      title={region.label}
      meta={`${countStations(region, settings.lines)}역`}
      asideFirst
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
        <Button size="lg" className="w-full" disabled={!ready} onClick={onStart}>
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
      <div className="flex flex-col gap-3">
        <LineOptions settings={settings} onChange={onChange} />
        <RuleOptions settings={settings} onChange={onChange} />
      </div>
    </ScreenFrame>
  );
}
