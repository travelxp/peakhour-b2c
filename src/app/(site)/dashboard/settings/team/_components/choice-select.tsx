"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface Choice {
  value: string;
  label: string;
  note?: string;
}

type Common = { label: string; items: readonly Choice[]; placeholder?: string; disabled?: boolean; className?: string };

/**
 * One value from a short list (a select), or several (`multiple`: a row of toggle buttons, so no popup code is loaded for the Team page). The label is read by screen readers and agents.
 * Example: `<ChoiceSelect label="Role of Asha" items={ROLE_CHOICES} value="admin" onChange={setRole} />`
 */
export function ChoiceSelect(props: Common & { multiple?: false; value: string; onChange: (v: string) => void }): React.ReactElement;
export function ChoiceSelect(props: Common & { multiple: true; value: string[]; onChange: (v: string[]) => void }): React.ReactElement;
export function ChoiceSelect(props: Common & { multiple?: boolean; value: string | string[]; onChange: (v: never) => void }): React.ReactElement {
  const { label, items, placeholder, disabled, className } = props;
  if (props.multiple) {
    const value = props.value as string[];
    const toggle = (v: string) => props.onChange((value.includes(v) ? value.filter((x) => x !== v) : items.map((i) => i.value).filter((x) => x === v || value.includes(x))) as never);
    return (
      <div role="group" aria-label={label} className={className ?? "flex flex-wrap gap-1"}>
        {items.map((i) => {
          const on = value.includes(i.value);
          return (
            <button
              key={i.value}
              type="button"
              aria-pressed={on}
              disabled={disabled}
              title={i.note}
              onClick={() => toggle(i.value)}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${on ? "border-primary bg-primary/10 text-foreground" : "bg-background text-muted-foreground hover:bg-accent"}`}
            >
              {i.label}
            </button>
          );
        })}
        {value.length === 0 && placeholder ? <span className="self-center text-xs text-muted-foreground">{placeholder}</span> : null}
      </div>
    );
  }
  return (
    <Select value={props.value as string} disabled={disabled} onValueChange={(v) => props.onChange(v as never)}>
      <SelectTrigger size="sm" aria-label={label} className={className ?? "min-w-28"}>
        <SelectValue placeholder={placeholder ?? "Choose"} />
      </SelectTrigger>
      <SelectContent>
        {items.map((i) => (
          <SelectItem key={i.value} value={i.value}>
            {i.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
