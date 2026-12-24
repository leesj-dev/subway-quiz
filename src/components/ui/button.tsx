import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/** 그림자와 테두리 없이 면 색으로만 구분한다. 주된 버튼은 진한 면, 나머지는 옅은 회색 면. */
const buttonVariants = cva(
  "inline-flex items-center justify-center rounded-full font-bold tracking-tight whitespace-nowrap " +
    "transition-[background-color,opacity,transform] duration-150 active:scale-[0.98] " +
    "disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-foreground text-background hover:bg-foreground/85 disabled:bg-foreground/55",
        secondary:
          "bg-secondary text-foreground hover:bg-accent disabled:text-muted-foreground",
      },
      size: {
        default: "h-12 gap-2 px-5 text-base [&_svg]:size-[18px]",
        /** 화면마다 하나씩 있는 큰 버튼. 넓은 화면에서는 담긴 단의 너비를 따라 커진다. */
        xl:
          "h-[68px] gap-2.5 px-5 text-[23px] max-[359px]:gap-2 max-[359px]:px-2 max-[359px]:text-xl [&_svg]:size-6 " +
          "lg:h-[15.6cqw] lg:gap-[2.2cqw] lg:text-[5.6cqw] lg:[&_svg]:size-[5.4cqw]",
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
