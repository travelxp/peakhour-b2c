import type { Metadata } from "next";
import { TrafficView } from "@/components/website/traffic-view";

export const metadata: Metadata = { title: "Traffic" };

export default function Page() {
  return <TrafficView />;
}
