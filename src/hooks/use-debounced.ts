import { useEffect, useState } from "react";

/** A value that follows `value` after `ms` of quiet, so typing does not ask the network on every key. Its own file so a caller does not load a whole api hook module for it. */
export function useDebounced<T>(value: T, ms = 350): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
