"use client";
import { useState } from "react";
import { api, ApiError } from "./api";
import { readForm } from "./forms";

type Spec = { money?: string[]; numbers?: string[]; text?: string[] };

/**
 * Form submit helper: reads the form into an API body, sends it, resets the form and reloads.
 * `tweak` can adjust the body (add ids, convert fields) before it is sent.
 */
export function useSubmit(reload: () => Promise<unknown> | void) {
  const [error, setError] = useState<string | null>(null);
  const submit = (spec: Spec, url: string | (() => string), opts: { method?: string; tweak?: (body: Record<string, unknown>, form: HTMLFormElement) => void; keepOpen?: boolean; onDone?: () => void } = {}) =>
    async (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const { body, errors } = readForm(form, spec);
      if (errors.length) return setError(errors.join(". "));
      opts.tweak?.(body, form);
      try {
        await api(typeof url === "string" ? url : url(), { method: opts.method ?? "POST", body });
        if (!opts.keepOpen) form.reset();
        setError(null);
        opts.onDone?.();
        await reload();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Could not save");
      }
    };
  return { error, setError, submit };
}
