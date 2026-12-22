"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  LayoutDashboard,
  FileText,
  Brain,
  Calendar,
  Megaphone,
  TrendingUp,
  Sparkles,
  Plug,
  Settings,
  LineChart,
  Search,
  Building2,
  Lightbulb,
  ShieldCheck,
  Target,
  HardDrive,
  ChevronRight,
} from "lucide-react";
import { PILLAR_COPY, SUB_COPY, type NavCopy } from "@/lib/nav-copy";
import { openAsk } from "@/lib/dashboard-events";

const ASK_HREF = "/dashboard/ask";

// The hand-written list only sets the ORDER and the ICON of the pages a merchant jumps to most; every label comes from nav-copy.
// Ask is first: this menu is the "Ask or go to..." box in the header. Choosing Ask Peakhour (or "Ask: <what you typed>") opens the docked Ask panel.
const PAGES = [
  { label: "Ask Peakhour", href: "/dashboard/ask", icon: Sparkles, group: "Navigation" },
  { label: "Home", href: "/dashboard/overview", icon: LayoutDashboard, group: "Navigation" },
  { label: "Content", href: "/dashboard/content", icon: FileText, group: "Navigation" },
  { label: "Drive", href: "/dashboard/drive", icon: HardDrive, group: "Navigation" },
  { label: "Plan", href: "/dashboard/content/plan", icon: Brain, group: "Navigation" },
  { label: "Calendar", href: "/dashboard/calendar", icon: Calendar, group: "Navigation" },
  // ★THE SECOND NAVIGATION SURFACE: the only way to reach a page that has no sidebar entry.
  { label: "Your Business", href: "/dashboard/growth/campaigns/audiences/business", icon: Building2, group: "Navigation" },
  { label: "Campaigns", href: "/dashboard/growth/campaigns", icon: Megaphone, group: "Navigation" },
  { label: "Growth home", href: "/dashboard/growth", icon: TrendingUp, group: "Navigation" },
  { label: "Decisions", href: "/dashboard/growth/decisions", icon: Sparkles, group: "Navigation" },
  { label: "What's working", href: "/dashboard/growth/working", icon: Lightbulb, group: "Navigation" },
  { label: "Goals", href: "/dashboard/growth/goals", icon: Target, group: "Navigation" },
  { label: "Website traffic", href: "/dashboard/website/traffic", icon: LineChart, group: "Navigation" },
  { label: "Google search", href: "/dashboard/website/search", icon: Search, group: "Navigation" },
  { label: "Connected accounts", href: "/dashboard/integrations", icon: Plug, group: "Settings" },
  { label: "Settings", href: "/dashboard/settings", icon: Settings, group: "Settings" },
  { label: "Autonomy", href: "/dashboard/settings/autonomy", icon: ShieldCheck, group: "Settings" },
] as const;

interface PageEntry {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  group: string;
  description?: string;
  keywords: string[];
}

const copyFor = (href: string): NavCopy | undefined => SUB_COPY[href] ?? PILLAR_COPY[href];

/**
 * The hand-written PAGES above keep their icons and order, but show the
 * plain-language label from nav-copy and keep the old name searchable. Every
 * other sub-page in nav-copy that PAGES does not list (Ledger, News Desk, Win
 * back carts ...) is appended, so searching a name the screen used to carry
 * still finds it.
 */
export const ENTRIES: PageEntry[] = (() => {
  const seen = new Set<string>();
  const listed: PageEntry[] = PAGES.map((p) => {
    seen.add(p.href);
    const c = copyFor(p.href);
    return {
      label: c?.menuLabel ?? c?.label ?? p.label,
      href: p.href,
      icon: p.icon,
      group: p.group,
      description: c?.description,
      keywords: [p.label, ...(PILLAR_COPY[p.href] ? [PILLAR_COPY[p.href].label] : []), ...(c?.label ? [c.label] : []), ...(c?.aliases ?? [])],
    };
  });
  // Every other page in nav-copy, EXCEPT the legacy ones (a page that still renders at its old route: its name is an alias of the
  // new entry, so searching it still finds somewhere to go). The sidebar label wins over the pillar's where both exist at one href.
  const extra: PageEntry[] = Object.keys({ ...PILLAR_COPY, ...SUB_COPY })
    .filter((href) => !seen.has(href))
    .map((href) => {
      const c = copyFor(href)!;
      return { href, c };
    })
    .filter(({ c }) => !c.legacy)
    .map(({ href, c }) => ({
      label: c.menuLabel ?? c.label,
      href,
      icon: ChevronRight,
      group: "Navigation",
      description: c.description,
      keywords: [c.label, ...(PILLAR_COPY[href] ? [PILLAR_COPY[href].label] : []), ...(c.aliases ?? [])],
    }));
  return [...listed, ...extra];
})();

export function CommandMenuDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();

  const [query, setQuery] = useState("");

  const runCommand = (href: string) => {
    onOpenChange(false);
    if (href === ASK_HREF) openAsk();
    else router.push(href);
  };
  const askTyped = () => {
    onOpenChange(false);
    openAsk(query.trim());
  };

  const groups = [...new Set(ENTRIES.map((p) => p.group))];

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange}>
      <CommandInput placeholder="Ask or go to…" value={query} onValueChange={setQuery} />
      <CommandList>
        <CommandEmpty>No page matches. Press Enter to ask Peakhour instead.</CommandEmpty>
        {query.trim().length > 2 && (
          <CommandGroup heading="Ask">
            {/* forceMount keeps it listed whatever the page filter does; it never sends, it fills the Ask box. */}
            <CommandItem forceMount value={`ask-typed ${query}`} onSelect={askTyped}>
              <Sparkles className="mr-2 size-4" />
              <span className="truncate">Ask Peakhour: {query.trim()}</span>
            </CommandItem>
          </CommandGroup>
        )}
        {groups.map((group, idx) => (
          <div key={group}>
            {idx > 0 && <CommandSeparator />}
            <CommandGroup heading={group}>
              {ENTRIES.filter((p) => p.group === group).map((page) => {
                const Icon = page.icon;
                return (
                  <CommandItem
                    key={page.href}
                    value={page.href}
                    keywords={[page.label, ...page.keywords, ...(page.description ? [page.description] : [])]}
                    onSelect={() => runCommand(page.href)}
                  >
                    <Icon className="mr-2 size-4" />
                    <span>{page.label}</span>
                    {page.description && (
                      <span className="ml-2 hidden truncate text-xs text-muted-foreground sm:inline">
                        {page.description}
                      </span>
                    )}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </div>
        ))}
      </CommandList>
    </CommandDialog>
  );
}
