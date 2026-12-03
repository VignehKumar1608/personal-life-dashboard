export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Accepts what a person types ("my-server.example.com") and returns a clean base URL, or null. */
export function normaliseServerUrl(input: string, allowHttp = false): string | null {
  let v = input.trim();
  if (!v) return null;
  if (!/^[a-z]+:\/\//i.test(v)) v = `https://${v}`;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return null;
  }
  if (u.protocol === "http:" && !allowHttp) return null; // the session token must never cross the network in clear text
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  return `${u.protocol}//${u.host}${u.pathname === "/" ? "" : u.pathname.replace(/\/+$/, "")}`;
}

export interface ClientConfig {
  getBaseUrl: () => string | null;
  getToken: () => string | null;
  /** Called when the server says the session is over (expired, revoked). */
  onUnauthorized?: () => void;
  fetch?: typeof fetch;
}

/**
 * Sends a form (file upload) with XMLHttpRequest. React Native turns a { uri, name, type } form part into the file
 * natively there, while newer fetch implementations can refuse that part and fail with a network error.
 */
function sendForm(url: string, method: string, headers: Record<string, string>, body: FormData): Promise<{ status: number; ok: boolean; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.onload = () => resolve({ status: xhr.status, ok: xhr.status >= 200 && xhr.status < 300, text: xhr.responseText ?? "" });
    xhr.onerror = () => reject(new Error("network"));
    xhr.ontimeout = () => reject(new Error("timeout"));
    xhr.timeout = 120_000; // a big file on a slow link, or a server waking up
    xhr.send(body);
  });
}

export function createClient(cfg: ClientConfig) {
  const f = cfg.fetch ?? fetch;
  return async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; auth?: boolean } = {}): Promise<T> {
    const base = cfg.getBaseUrl();
    if (!base) throw new ApiError(0, "Set the server address first");
    const token = cfg.getToken();
    const headers: Record<string, string> = {};
    // A form upload sets its own content type (with the boundary); everything else is JSON.
    const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
    if (init.body !== undefined && !isForm) headers["content-type"] = "application/json";
    if (token && init.auth !== false) headers.authorization = `Bearer ${token}`;
    let res: { status: number; ok: boolean; text(): Promise<string> };
    try {
      if (isForm && !cfg.fetch && typeof XMLHttpRequest !== "undefined") {
        const r = await sendForm(`${base}${path}`, init.method ?? "POST", headers, init.body as FormData);
        res = { status: r.status, ok: r.ok, text: async () => r.text };
      } else
      res = await f(`${base}${path}`, { method: init.method ?? "GET", headers, body: init.body === undefined ? undefined : isForm ? (init.body as FormData) : JSON.stringify(init.body) });
    } catch {
      throw new ApiError(0, "Could not reach the server. Check your connection and the server address.");
    }
    const text = await res.text();
    let body: { error?: string } | null = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    if (res.status === 401 && init.auth !== false) cfg.onUnauthorized?.();
    if (!res.ok) throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`);
    return body as T;
  };
}
export type Api = ReturnType<typeof createClient>;
