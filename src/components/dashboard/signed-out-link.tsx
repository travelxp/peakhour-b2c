"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";

/**
 * The signed-out dashboard panel's "Sign in". It is the bare /auth, except on a "Raise a ticket" link (/dashboard/support?raise=…, from the
 * WordPress plugin; owner yes 2026-12-27), where sign-in must end on the form and not on the home page.
 * ★THE DESTINATION IS WRITTEN HERE. Only the values of `raise` and `about` are read from the address, and they stay encoded values.
 */
export function SignInLink() {
  const pathname = usePathname();
  const params = useSearchParams();
  let href = "/auth";
  if (pathname === "/dashboard/support" && params.has("raise")) {
    const kept = new URLSearchParams();
    for (const key of ["raise", "about"]) {
      const value = params.get(key);
      if (value !== null) kept.set(key, value);
    }
    href = `/auth?next=${encodeURIComponent(`/dashboard/support?${kept}`)}`;
  }
  return (
    <Button asChild>
      <Link href={href}>Sign in</Link>
    </Button>
  );
}
