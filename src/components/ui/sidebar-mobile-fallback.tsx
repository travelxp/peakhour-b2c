"use client"

import * as React from "react"
import { XIcon } from "lucide-react"

/**
 * The phone drawer when its code could not be loaded (a deploy under an open tab). Plain markup, no Radix, so it needs nothing that
 * failed: the sidebar's own children (already loaded) in a fixed panel, a close button, Escape, a tap on the dim area, and a Reload link.
 */
export function MobileSidebarFallback({
  open,
  onOpenChange,
  side = "left",
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  side?: "left" | "right"
  children?: React.ReactNode
}) {
  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onOpenChange])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50" data-slot="sidebar-fallback">
      <button
        type="button"
        aria-label="Close menu"
        className="absolute inset-0 bg-black/50"
        onClick={() => onOpenChange(false)}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        data-sidebar="sidebar"
        data-mobile="true"
        className={`absolute inset-y-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-sidebar text-sidebar-foreground shadow-lg ${side === "right" ? "right-0" : "left-0"}`}
      >
        <div className="flex items-center justify-between gap-2 border-b p-2 text-sm">
          <span>Some of this page could not load.</span>
          <button
            type="button"
            aria-label="Close menu"
            className="rounded-md p-1.5 hover:bg-sidebar-accent"
            onClick={() => onOpenChange(false)}
          >
            <XIcon className="size-4" aria-hidden />
          </button>
        </div>
        <a href="" className="px-3 py-2 text-sm underline" onClick={(e) => { e.preventDefault(); window.location.reload() }}>
          Reload
        </a>
        <div className="flex h-full w-full flex-col">{children}</div>
      </div>
    </div>
  )
}
