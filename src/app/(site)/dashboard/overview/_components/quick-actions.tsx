import Link from "next/link";
import { JobIcon } from "@/components/console/do-next-list";
import type { QuickAction } from "@/lib/home-v2";

/** Four shortcuts under the Ask box. They start as first steps and later follow what this business does most. */
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  return (
    <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2.5 max-[1100px]:grid-cols-2">
      {actions.map((a) => (
        <Link key={a.href + a.title} href={a.href} className="flex min-w-0 items-center gap-2.5 rounded-lg border bg-card px-3 py-2.5 hover:border-muted-foreground focus-visible:outline-2 focus-visible:outline-ring max-[560px]:flex-col max-[560px]:items-start max-[560px]:gap-1.5">
          <JobIcon icon={a.icon} />
          <span className="min-w-0">
            <b className="block text-[0.84rem] font-semibold">{a.title}</b>
            <span className="block text-micro text-muted-foreground max-[560px]:hidden">{a.text}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
