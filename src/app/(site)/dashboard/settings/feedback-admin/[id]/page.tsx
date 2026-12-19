import { redirect } from "next/navigation";
import { staffRedirect } from "@/lib/support/redirects";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  redirect(staffRedirect((await params).id));
}
