import { cn } from "@/lib/utils";

/** 노선도 위에 떠 있는 버튼 묶음. 그림자 없이 흰 면과 옅은 실선으로만 지도와 구분한다. */
export function MapTools({
  vertical,
  className,
  children,
}: {
  vertical?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex rounded-full bg-card p-[3px] ring-1 ring-foreground/13",
        vertical && "flex-col",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function MapTool({
  label,
  className,
  ...props
}: { label: string } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        "grid size-11 place-items-center rounded-full transition-colors hover:bg-accent active:bg-accent",
        className,
      )}
      {...props}
    />
  );
}
