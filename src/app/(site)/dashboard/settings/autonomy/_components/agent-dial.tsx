"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DIAL_STEPS, isRaise, type Dial } from "@/lib/autonomy";

/**
 * The four-step dial every agent card uses: Watch, Suggest, Ask me first, On its own.
 * `readOnly` shows the current step without letting it move (Growth earns its level; Content has no step above Suggest).
 * `canRaise` false lets a person lower or keep the step but not raise it (rule E10).
 */
export function AgentDial({
  label,
  value,
  onChange,
  readOnly,
  saved,
  canRaise = true,
  disabled,
  hint,
}: {
  label: string;
  value: Dial;
  onChange?: (d: Dial) => void;
  readOnly?: boolean;
  /** The step now stored: a person who cannot raise may go back down to it, never above it. */
  saved?: Dial;
  canRaise?: boolean;
  disabled?: boolean;
  hint?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <span id={`${label}-dial`} className="text-sm font-medium">How much it does</span>
      <ToggleGroup
        type="single"
        variant="outline"
        size="sm"
        value={value}
        disabled={disabled}
        aria-label={`${label} autonomy`}
        aria-readonly={readOnly || undefined}
        onValueChange={(v) => {
          if (readOnly || !v) return;
          onChange?.(v as Dial);
        }}
        className="flex-wrap justify-start"
      >
        {DIAL_STEPS.map((s) => (
          <ToggleGroupItem
            key={s.value}
            value={s.value}
            className="px-3"
            disabled={readOnly ? s.value !== value : !canRaise && isRaise(saved ?? value, s.value)}
          >
            {s.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {hint ? <p className="text-micro text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
