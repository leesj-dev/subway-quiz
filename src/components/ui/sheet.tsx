"use client";

import * as React from "react";
import { Drawer } from "@base-ui/react/drawer";

/** 휴대폰에서 아래에서 올라오는 창. 끌어내리거나 바깥을 눌러 닫는다. */
export function Sheet({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Backdrop
          className={
            "fixed inset-0 z-50 bg-black/40 opacity-[calc(1-var(--drawer-swipe-progress,0))] transition-opacity duration-400 ease-sheet " +
            "data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0"
          }
        />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center">
          <Drawer.Popup
            className={
              // 끝까지 끌어올려도 아래가 비지 않게 화면 밖으로 3rem 더 이어 둔다.
              "-mb-12 max-h-[calc(85svh+3rem)] w-full max-w-[520px] overflow-y-auto overscroll-contain rounded-t-3xl bg-popover outline-none " +
              "px-5 pt-2.5 pb-[calc(3rem+max(1rem,env(safe-area-inset-bottom)))] " +
              "[transform:translateY(var(--drawer-swipe-movement-y,0px))] transition-transform duration-400 ease-sheet data-swiping:duration-0 " +
              "data-ending-style:[transform:translateY(calc(100%-3rem))] data-starting-style:[transform:translateY(calc(100%-3rem))] " +
              "data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*320ms)]"
            }
          >
            <div aria-hidden className="mx-auto mb-3 h-1 w-9 rounded-full bg-foreground/20" />
            <Drawer.Content>
              <Drawer.Title className="mb-1 text-[17px] font-bold tracking-tight">
                {title}
              </Drawer.Title>
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
