"use client";

import { useQuery } from "@tanstack/react-query";
import { useAutoWrite } from "@/components/content/auto-write-card";
import { planApi, planKeys } from "./plan-api";
import { ideasCadence } from "./plan-view";

/** "New ideas every Tuesday" or "New ideas when you ask": the weekly plan's own switch and weekday, never a fixed day. */
export function usePlanCadence(): string {
  const week = useQuery({ queryKey: planKeys.week, queryFn: planApi.week, staleTime: 30_000, retry: false });
  const write = useAutoWrite();
  return ideasCadence(week.data?.weeklyPlanOn, write.data?.weeklyPlan?.weekday);
}
