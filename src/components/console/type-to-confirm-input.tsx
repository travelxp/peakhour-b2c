"use client";

import * as React from "react";
import { Input } from "@ui-sdk/react/input";

/** The typed-name box of ConfirmAction. Its own file so the ui-sdk input loads only when a dialog asks for typing: most confirms never do, and every page that has one would otherwise carry it. */
export default function TypeToConfirmInput({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) {
  return <Input aria-label={`Type ${name} to confirm`} autoComplete="off" value={value} onValueChange={onChange} className="h-8 w-full rounded-md border bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />;
}
