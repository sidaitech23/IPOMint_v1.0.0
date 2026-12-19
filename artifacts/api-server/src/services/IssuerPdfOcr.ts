import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const exec = promisify(execFile);

/** Bounded OCR fallback. Requires Poppler and Tesseract on the worker PATH. */
export async function ocrIssuerPdf(buffer: Buffer): Promise<string> {
  const requested = Number(process.env.ISSUER_OCR_PAGES || 10);
  const pages = Number.isInteger(requested) ? Math.max(1, Math.min(100, requested)) : 10;
  const dir = await mkdtemp(path.join(tmpdir(), "ipo-issuer-ocr-"));
  try {
    const pdf = path.join(dir, "issuer.pdf");
    await writeFile(pdf, buffer);
    await exec("pdftoppm", ["-f", "1", "-l", String(pages), "-scale-to", "3000", "-png", pdf, path.join(dir, "page")],
      { timeout: 120000, maxBuffer: 1024 * 1024 });
    const files = (await readdir(dir)).filter(f => /^page-\d+\.png$/.test(f))
      .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]));
    const chunks: string[] = [];
    for (const file of files) {
      const result = await exec("tesseract", [path.join(dir, file), "stdout", "-l", "eng", "--psm", "6"],
        { timeout: 20000, maxBuffer: 2 * 1024 * 1024 });
      chunks.push(`\n[OCR PDF page ${Number(file.match(/\d+/)?.[0])}]\n${result.stdout}`);
    }
    return chunks.join("\n");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
