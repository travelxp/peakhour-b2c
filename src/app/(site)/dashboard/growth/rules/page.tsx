import { redirect } from "next/navigation";
import { withQuery } from "@/lib/growth-redirect";

/** The limit and guardrail editors moved to Settings › Autonomy, the one place that owns them. */
export default async function GrowthRulesRedirect({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(withQuery("/dashboard/settings/autonomy", await searchParams));
}
