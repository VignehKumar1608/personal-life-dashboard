import { useCallback, useState } from "react";
import { ApiError } from "./client";

/** Runs a save or delete, keeps the error message for display, and reloads on success. */
export function useActions(reload: () => Promise<unknown> | void) {
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (fn: () => Promise<unknown>) => {
    try {
      await fn();
      setError(null);
      await reload();
      return true;
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : "Something went wrong");
      return false;
    }
  }, [reload]);
  return { error, setError, run };
}
