import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { ViewSettings } from "@/lib/game";

/**
 * 게임 중에도 언제든 바꿀 수 있는 화면 설정.
 * 점수에 영향을 주지 않으므로 판 설정(SetupPanel)과 분리해 둔다.
 */
export function ViewSettingsPanel({
  value,
  hasLineMap,
  onChange,
}: {
  value: ViewSettings;
  /** 한 노선만 하는 중이라 그 노선만 그린 노선도를 쓸 수 있는지. */
  hasLineMap: boolean;
  onChange: (next: ViewSettings) => void;
}) {
  return (
    <div className="divide-y">
      {hasLineMap ? (
        <SettingRow
          label="이 노선만 크게 보기"
          control={
            <Switch
              checked={value.lineMap}
              aria-label="이 노선만 크게 보기"
              onCheckedChange={(v) => onChange({ ...value, lineMap: v })}
            />
          }
        />
      ) : null}
      <div className="flex items-center gap-3 py-1">
        <div className="w-16 shrink-0 text-[15px] font-bold">투명도</div>
        <Slider
          value={value.dim}
          aria-label="선택하지 않은 노선의 투명도"
          onValueChange={(dim) => onChange({ ...value, dim })}
        />
        <div className="tnum w-9 shrink-0 text-right text-sm text-muted-foreground">
          {value.dim}%
        </div>
      </div>

      <SettingRow
        label="환승역에 다른 노선 색 표시"
        control={
          <Switch
            checked={value.transferColors}
            aria-label="환승역에 다른 노선 색 표시"
            onCheckedChange={(v) => onChange({ ...value, transferColors: v })}
          />
        }
      />
      {hasLineMap && value.lineMap ? null : (
        <SettingRow
          label="노선 선택 시 확대"
          control={
            <Switch
              checked={value.zoomOnSelect}
              aria-label="노선 선택 시 확대"
              onCheckedChange={(v) => onChange({ ...value, zoomOnSelect: v })}
            />
          }
        />
      )}
    </div>
  );
}

function SettingRow({ label, control }: { label: string; control: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="text-[15px] font-bold">{label}</div>
      {control}
    </div>
  );
}
