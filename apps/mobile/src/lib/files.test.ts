import { describe, expect, it, vi } from "vitest";

vi.mock("expo-file-system", () => ({ File: class {}, Paths: {} }));
vi.mock("expo-file-system/legacy", () => ({ getContentUriAsync: async () => "" }));
vi.mock("expo-intent-launcher", () => ({}));
vi.mock("expo-sharing", () => ({}));

import { safeFileName } from "./files";

describe("safeFileName", () => {
  it("keeps normal names and strips path tricks", () => {
    expect(safeFileName("Loan agreement 2026.pdf")).toBe("Loan agreement 2026.pdf");
    expect(safeFileName("../../etc/passwd")).not.toMatch(/[\\/]/);
    expect(safeFileName("../../etc/passwd")).not.toMatch(/^\./);
    expect(safeFileName("...")).toBe("document");
  });
});
