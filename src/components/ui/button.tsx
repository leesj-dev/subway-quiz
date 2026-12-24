import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/** 그림자와 테두리 없이 면 색으로만 구분한다. 주된 버튼은 진한 면, 나머지는 옅은 회색 면. */
const buttonVariants = cva(
  "inline-flex touch-manipulation items-center justify-center gap-2 rounded-full font-bold tracking-tight whitespace-nowrap select-none " +
    "transition-[background-color,color,opacity] duration-150 " +
    "disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-foreground text-background hover:bg-foreground/85 active:bg-foreground/75 disabled:bg-secondary disabled:text-muted-foreground",
        secondary:
          "bg-secondary text-foreground hover:bg-accent active:bg-foreground/15 disabled:text-muted-foreground",
        destructive: "bg-destructive text-white hover:opacity-90 active:opacity-80",
      },
      size: {
        default: "h-11 px-4.5 text-[15px] [&_svg]:size-[17px]",
        /** 화면마다 하나씩 있는 주된 버튼. */
        lg: "h-13 px-6 text-[17px] [&_svg]:size-[18px]",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export type ButtonProps = React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
