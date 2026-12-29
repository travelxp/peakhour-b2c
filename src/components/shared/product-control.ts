"use client";

/**
 * The product field as the page agent sees it: one named control with a value, its choices, a search and a set. It draws nothing of its own (the field's chips
 * and button are its children). Without it Ask could no longer fill products, as it could with the Combobox this replaced.
 */
import { createChange, definePrimitive, type ChangeDetails } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";

export type ProductChoice = { value: string; label: string };

type Options = {
  value?: string[];
  items?: ProductChoice[];
  disabled?: boolean;
  max?: number;
  onValueChange?: (ids: string[], details: ChangeDetails<"agent">) => void;
  onSearch?: (query: string) => void;
};

const productControl = definePrimitive({
  name: "product-field",
  options: { value: "list", items: "list", disabled: "boolean", max: "number", onValueChange: "callback", onSearch: "callback" },
  controlled: ["value"],
  state: (options: Options) => ({ value: options.value ?? [], items: options.items ?? [] }),
  sync: (options) => ({ value: options.value ?? [], items: options.items ?? [] }),
  api: (context) => {
    const change = createChange(context);
    const set = (ids: string[]) => {
      const { disabled, max } = context.options();
      if (disabled) throw new Error("This field is off.");
      if (max !== undefined && ids.length > max) throw new Error(`At most ${max} products can be chosen.`);
      change("value", ids, { reason: "agent" });
    };
    return {
      /** Asks the catalogue; the choices then list what matched. */
      setQuery: (query: string) => context.options().onSearch?.(String(query)),
      setValue: (ids: string[] | string) => set(Array.isArray(ids) ? ids : [ids]),
      clear: () => set([]),
    };
  },
  slots: (slot) => ({
    root: slot({ attrs: () => ({ role: "group" }) }),
  }),
  agent: { actions: ["setQuery", "setValue", "clear"], closed: true },
});

export const { Root: ProductControl } = createParts(productControl, { root: "div" });
