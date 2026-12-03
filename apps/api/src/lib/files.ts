import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

/** What the vault accepts: extension → stored content type. */
export const FILE_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  txt: "text/plain",
  csv: "text/csv",
  md: "text/plain",
};

const starts = (b: Buffer, sig: number[], at = 0) => sig.every((x, i) => b[at + i] === x);

/** Checks the bytes really are what the extension says. Returns an error message, or null when fine. */
export function checkFileContent(ext: string, b: Buffer): string | null {
  if (b.length === 0) return "The file is empty";
  const ok =
    ext === "pdf" ? starts(b, [0x25, 0x50, 0x44, 0x46])
    : ext === "png" ? starts(b, [0x89, 0x50, 0x4e, 0x47])
    : ext === "jpg" || ext === "jpeg" ? starts(b, [0xff, 0xd8, 0xff])
    : ext === "webp" ? starts(b, [0x52, 0x49, 0x46, 0x46]) && starts(b, [0x57, 0x45, 0x42, 0x50], 8)
    : ext === "docx" || ext === "xlsx" ? starts(b, [0x50, 0x4b, 0x03, 0x04])
    : !b.subarray(0, 8192).includes(0); // text files must not contain NUL bytes
  return ok ? null : `This does not look like a real .${ext} file`;
}

export function extensionOf(name: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(name);
  return m ? m[1]!.toLowerCase() : "";
}

/** Keeps only the file name, without folders or control characters. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "file";
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, "_").trim().slice(0, 200);
  return cleaned || "file";
}

/** Where the encrypted bytes live. Keys are random paths such as "ab/ab12….bin". */
export interface BlobBackend {
  put(key: string, data: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

/** Plain folder on disk (local use and tests). */
export class DiskBackend implements BlobBackend {
  private readonly root: string;
  constructor(root: string) {
    this.root = resolve(root);
  }
  private path(key: string): string {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root + sep)) throw new Error("Bad storage key");
    return p;
  }
  async put(key: string, data: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data, { mode: 0o600 });
  }
  async get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }
  async remove(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}

/** Encrypted files, on disk or in an S3-compatible bucket (Cloudflare R2, Backblaze B2). */
export class FileStore {
  constructor(private readonly backend: BlobBackend, private readonly encrypt: (b: Buffer) => Buffer, private readonly decrypt: (b: Buffer) => Buffer) {}
  async put(data: Buffer): Promise<string> {
    const id = randomUUID();
    const key = `${id.slice(0, 2)}/${id}.bin`;
    await this.backend.put(key, this.encrypt(data));
    return key;
  }
  async get(key: string): Promise<Buffer> {
    return this.decrypt(await this.backend.get(key));
  }
  async remove(key: string): Promise<void> {
    await this.backend.remove(key);
  }
}
