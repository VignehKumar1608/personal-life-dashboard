import { describe, expect, it, vi } from "vitest";
import { ApiError, createClient, normaliseServerUrl } from "./client";
import { formatDate, formatMonth, rupeesShort } from "./format";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("normaliseServerUrl", () => {
  it("adds https and trims slashes", () => {
    expect(normaliseServerUrl(" my-server.example.com/ ")).toBe("https://my-server.example.com");
    expect(normaliseServerUrl("https://x.example.com/api/")).toBe("https://x.example.com/api");
  });
  it("refuses clear-text http unless allowed, and junk", () => {
    expect(normaliseServerUrl("http://x.example.com")).toBeNull();
    expect(normaliseServerUrl("http://10.0.2.2:4000", true)).toBe("http://10.0.2.2:4000");
    expect(normaliseServerUrl("ftp://x")).toBeNull();
    expect(normaliseServerUrl("")).toBeNull();
    expect(normaliseServerUrl("https://")).toBeNull();
  });
});

describe("api client", () => {
  const make = (f: typeof fetch, token: string | null = "tok", onUnauthorized = vi.fn()) =>
    ({ api: createClient({ getBaseUrl: () => "https://s.example.com", getToken: () => token, fetch: f, onUnauthorized }), onUnauthorized });

  it("sends a form upload as is, without a JSON content type", async () => {
    const f = vi.fn(async () => json(201, { id: "d1" }));
    const form = new FormData();
    form.append("title", "Passport");
    await make(f as never).api("/documents", { method: "POST", body: form });
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.body).toBe(form);
    expect(init.headers).not.toHaveProperty("content-type");
  });

  it("sends the bearer token and JSON body", async () => {
    const f = vi.fn(async () => json(200, { ok: true }));
    await make(f as never).api("/x", { method: "POST", body: { a: 1 } });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://s.example.com/x");
    expect(init.headers).toMatchObject({ authorization: "Bearer tok", "content-type": "application/json" });
    expect(init.body).toBe('{"a":1}');
  });

  it("does not send the token on login and does not treat its 401 as a lost session", async () => {
    const f = vi.fn(async () => json(401, { error: "Wrong email, password or code" }));
    const { api, onUnauthorized } = make(f as never);
    await expect(api("/auth/login", { method: "POST", auth: false, body: {} })).rejects.toThrow("Wrong email");
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers).not.toHaveProperty("authorization");
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("signs out on 401 and reports server errors in plain words", async () => {
    const { api, onUnauthorized } = make((async () => json(401, { error: "Not signed in" })) as never);
    await expect(api("/debts")).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledOnce();
    await expect(make((async () => json(500, {})) as never).api("/x")).rejects.toThrow("Request failed (500)");
  });

  it("explains an unreachable server and a missing address", async () => {
    await expect(make((async () => { throw new TypeError("Network request failed"); }) as never).api("/x")).rejects.toThrow("Could not reach the server");
    const err = await createClient({ getBaseUrl: () => null, getToken: () => null }) ("/x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
  });
});

describe("format", () => {
  it("formats Indian units and dates without locale data", () => {
    expect(rupeesShort(258_900_000)).toBe("₹25.89 L");
    expect(rupeesShort(1_250_000_000)).toBe("₹1.25 Cr");
    expect(rupeesShort(null)).toBe("—");
    expect(formatMonth("2027-11")).toBe("Nov 2027");
    expect(formatDate("2026-12-05T00:00:00.000Z")).toBe("5 Dec 2026");
  });
});
