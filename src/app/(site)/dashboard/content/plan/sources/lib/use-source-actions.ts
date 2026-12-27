"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { applySourceFix, patchSource } from "../api";
import type { PatchSourceInput, TrustedSource } from "../types";

/**
 * Everything a person can do to one source, each with its own words on success and on failure.
 * Pause and Remove used to be two buttons that did the same thing; there is one now (pause), and a paused source is turned back on, never "removed".
 */
export function useSourceActions(source: Pick<TrustedSource, "_id" | "displayName">) {
  const qc = useQueryClient();
  const name = source.displayName;
  const refresh = () => qc.invalidateQueries({ queryKey: ["trusted-sources"] });
  const failed = (fallback: string) => (e: unknown) => toast.error(e instanceof ApiError ? e.message : fallback);

  const usePatch = (body: PatchSourceInput, done: string, fallback: string) =>
    useMutation({
      mutationFn: () => patchSource(source._id, body),
      onSuccess: () => {
        toast.success(done);
        void refresh();
      },
      onError: failed(fallback),
    });

  const pause = usePatch({ status: "inactive" }, `${name} paused`, `Couldn't pause ${name}. Nothing was changed.`);
  const turnOn = usePatch({ status: "active" }, `${name} is on. Peakhour will read it shortly.`, `Couldn't turn ${name} on. Nothing was changed.`);
  const add = usePatch({ status: "active" }, `${name} added`, `Couldn't add ${name}. Nothing was changed.`);
  const bringBack = usePatch({ status: "active" }, `${name} is back in use`, `Couldn't bring ${name} back. Nothing was changed.`);

  const turnDown = useMutation({
    mutationFn: (reason: string) => patchSource(source._id, { status: "rejected", rejectionReason: reason }),
    onSuccess: () => {
      toast.success(`${name} turned down`);
      void refresh();
    },
    onError: failed(`Couldn't turn ${name} down. Nothing was changed.`),
  });

  const useNewAddress = useMutation({
    mutationFn: () => applySourceFix(source._id),
    onSuccess: () => {
      toast.success(`${name} is on its new address. Peakhour will read it shortly.`);
      void refresh();
    },
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) {
        toast.error("That new address is no longer available. Reloading.");
        void refresh();
      } else toast.error(e instanceof ApiError ? e.message : "Couldn't switch to the new address. Nothing was changed.");
    },
  });

  const save = useMutation({
    mutationFn: (body: PatchSourceInput) => patchSource(source._id, body),
    onSuccess: () => {
      toast.success(`${name} saved`);
      void refresh();
    },
    onError: failed(`Couldn't save ${name}. Nothing was changed.`),
  });

  const busy = [pause, turnOn, add, bringBack, turnDown, useNewAddress, save].some((m) => m.isPending);
  return { pause, turnOn, add, bringBack, turnDown, useNewAddress, save, busy };
}
