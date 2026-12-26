import { AlertDialog } from "@base-ui/react/alert-dialog";

import { Button } from "@/components/ui/button";

/** 되돌릴 수 없는 일을 하기 전에 한 번 묻는 창. */
export function Confirm({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/40 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <AlertDialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[min(340px,calc(100vw-2.5rem))] -translate-1/2 rounded-3xl bg-popover p-5 outline-none transition-[opacity,scale] duration-200 ease-sheet data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
          <AlertDialog.Title className="text-lg font-bold tracking-tight">
            {title}
          </AlertDialog.Title>
          {description ? (
            <AlertDialog.Description className="mt-1 text-[15px] leading-normal text-muted-foreground">
              {description}
            </AlertDialog.Description>
          ) : null}
          <div className="mt-5 flex gap-2">
            <AlertDialog.Close render={<Button variant="secondary" className="flex-1" />}>
              {cancelLabel}
            </AlertDialog.Close>
            <Button variant="destructive" className="flex-1" onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </div>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
