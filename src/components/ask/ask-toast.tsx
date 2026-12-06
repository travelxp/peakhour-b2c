"use client";

import { createToaster, Toast, ToastClose, ToastDescription, ToastRegion, ToastTitle } from "@ui-sdk/react/toast";
import { X } from "lucide-react";

/** Ask has its own toast queue, so its messages never mix with the rest of the Console's. */
export const askToaster = createToaster();

export function askToast(title: string, description?: string) {
  askToaster.error(title, description ? { description } : undefined);
}

export function AskToasts() {
  return (
    <ToastRegion toaster={askToaster} side="bottom" align="end" shortcut={null} className="fixed bottom-4 right-4 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {() => (
        <Toast className="flex items-start gap-2 rounded-lg border bg-card p-3 text-sm shadow-lg data-[type=error]:border-destructive/40">
          <div className="flex-1">
            <ToastTitle className="font-medium" />
            <ToastDescription className="text-micro text-muted-foreground" />
          </div>
          <ToastClose aria-label="Dismiss message" className="rounded p-0.5 hover:bg-muted">
            <X className="size-3.5" aria-hidden />
          </ToastClose>
        </Toast>
      )}
    </ToastRegion>
  );
}
