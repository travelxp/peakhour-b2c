import type { LucideIcon } from "lucide-react";
import { Lock } from "lucide-react";
import { SidebarMenuItem } from "@/components/ui/sidebar";

/** A menu entry support cannot open: it stays in its place, says so, and is not a link. */
export function ClosedNavItem({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  return (
    <SidebarMenuItem>
      <span className="flex h-8 items-center gap-2 px-2 text-sm text-muted-foreground group-data-[collapsible=icon]:justify-center" title={`${label}: closed to staff`}>
        <Icon aria-hidden className="size-4 shrink-0" />
        <span className="min-w-0 truncate group-data-[collapsible=icon]:sr-only">{label}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1 text-micro group-data-[collapsible=icon]:sr-only">
          <Lock aria-hidden className="size-3" />
          Closed to staff
        </span>
      </span>
    </SidebarMenuItem>
  );
}
