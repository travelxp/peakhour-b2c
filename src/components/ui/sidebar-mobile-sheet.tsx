"use client"

import * as React from "react"

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"

const SIDEBAR_WIDTH_MOBILE = "18rem"

/**
 * The phone sidebar drawer. Its own file so the dialog machinery under Sheet (dialog, focus scope, scroll lock, dismissable layer)
 * is a chunk fetched when a phone mounts the sidebar, not part of the dashboard's first-load JS on every screen. See `Sidebar`.
 */
export function MobileSidebarSheet({
  open,
  onOpenChange,
  side,
  children,
  ...props
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  side?: "left" | "right"
  children?: React.ReactNode
} & Omit<React.ComponentProps<"div">, "children">) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} {...props}>
      <SheetContent
        data-sidebar="sidebar"
        data-slot="sidebar"
        data-mobile="true"
        className="w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden"
        style={
          {
            "--sidebar-width": SIDEBAR_WIDTH_MOBILE,
          } as React.CSSProperties
        }
        side={side}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Sidebar</SheetTitle>
          <SheetDescription>Displays the mobile sidebar.</SheetDescription>
        </SheetHeader>
        <div className="flex h-full w-full flex-col">{children}</div>
      </SheetContent>
    </Sheet>
  )
}
