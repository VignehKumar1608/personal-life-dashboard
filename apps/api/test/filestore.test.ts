import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DiskBackend, FileStore } from "../src/lib/files.js";

const xor = (b: Buffer) => Buffer.from(b.map((x) => x ^ 0x5a));

describe("FileStore", () => {
  it("stores bytes encrypted and reads them back", async () => {
    const root = mkdtempSync(join(tmpdir(), "fs-"));
    const store = new FileStore(new DiskBackend(root), xor, xor);
    const key = await store.put(Buffer.from("hello"));
    expect((await store.get(key)).toString()).toBe("hello");
    await store.remove(key);
    await expect(store.get(key)).rejects.toMatchObject({ code: "ENOENT" });
  });
});
