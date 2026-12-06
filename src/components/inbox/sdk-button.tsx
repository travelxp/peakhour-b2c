"use client";

import type { ComponentProps } from "react";
import { Button as SdkButton } from "@ui-sdk/react/button";
import type { VariantProps } from "class-variance-authority";
import { buttonVariants } from "@/components/ui/button";

/** ui-sdk's Button, with the Console's button look. Same `variant` and `size` names as `components/ui/button`; every other prop is ui-sdk's. */
export function Button({ variant, size, className, ...props }: ComponentProps<typeof SdkButton> & VariantProps<typeof buttonVariants>) {
  return <SdkButton {...props} className={buttonVariants({ variant, size, className: typeof className === "string" ? className : undefined })} />;
}
