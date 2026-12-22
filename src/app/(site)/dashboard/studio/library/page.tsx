import { redirect } from "next/navigation";

/** Studio Library is retired: what Studio made is Drive's "Made in Studio" filter, so files live in one place. */
export default function StudioLibraryPage() {
  redirect("/dashboard/drive?filter=studio");
}
