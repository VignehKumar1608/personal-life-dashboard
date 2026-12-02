import ExcelJS from "exceljs";
import mammoth from "mammoth";
import { extractText as pdfText, getDocumentProxy } from "unpdf";

export const MAX_TEXT_CHARS = 400_000;

const clean = (s: string) => s.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, MAX_TEXT_CHARS);

/**
 * Plain text from a stored file, for search. PDFs, Word, Excel, text and CSV are read; images return ""
 * (no OCR). Throws if a file claims a type it cannot be read as.
 */
export async function extractDocumentText(mime: string, data: Buffer): Promise<string> {
  if (mime === "text/plain" || mime === "text/csv") return clean(data.toString("utf8"));
  if (mime === "application/pdf") {
    const pdf = await getDocumentProxy(new Uint8Array(data));
    const { text } = await pdfText(pdf, { mergePages: true });
    return clean(text);
  }
  if (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    return clean((await mammoth.extractRawText({ buffer: data })).value);
  }
  if (mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet") {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(data as unknown as ArrayBuffer);
    const lines: string[] = [];
    wb.eachSheet((ws) => {
      lines.push(ws.name);
      ws.eachRow((row) => {
        const cells: string[] = [];
        row.eachCell((c) => { const t = c.text; if (t) cells.push(t); });
        if (cells.length) lines.push(cells.join(" "));
      });
    });
    return clean(lines.join("\n"));
  }
  return "";
}

/** A short piece of text around the first match. */
export function matchSnippet(text: string, q: string, width = 70): string | null {
  const flat = text.replace(/\s+/g, " ");
  const at = flat.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return null;
  const start = Math.max(0, at - width);
  const end = Math.min(flat.length, at + q.length + width);
  return (start > 0 ? "…" : "") + flat.slice(start, end) + (end < flat.length ? "…" : "");
}
