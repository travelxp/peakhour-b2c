"use client";

import { useMutation } from "@tanstack/react-query";
import { growthApi } from "@/lib/api/growth";

/** "Send a test order": free, and it creates nothing (the api only checks where a real order would be stopped). */
export function useTestOrder() {
  return useMutation({ mutationFn: () => growthApi.testOrder() });
}
