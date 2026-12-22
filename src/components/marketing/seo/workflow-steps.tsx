import { KitSteps } from "@/components/concept/kit";
import type { StepItem } from "./content-types";

/** Numbered steps, drawn by the concept kit: a row from 900px for three or four steps, a list otherwise. A server component with no client JS. */
export function WorkflowSteps({ steps }: { steps: StepItem[] }) {
  return <KitSteps steps={steps} />;
}
