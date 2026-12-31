"use client";

import { Button } from "@/components/ui/button";

/**
 * Renders nothing. ★It keeps Button and its helpers in the root layout's chunk, where every route reuses them. They got there
 * through AuthProvider until it left the root layout (audit 2026-12-31); without this each dashboard route shipped another copy
 * (about 6 KB, over the bundle budget on three of them).
 */
export function RootChunk({ keep = false }: { keep?: boolean }) {
  return keep ? <Button /> : null;
}
