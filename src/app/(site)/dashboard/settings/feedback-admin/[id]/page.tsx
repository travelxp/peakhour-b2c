import { redirect } from "next/navigation";
import { oldTicketsRedirect } from "@/lib/support/redirects";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  redirect(oldTicketsRedirect((await params).id));
}
