import fs from "fs";
import path from "path";
import { PDFParse } from "pdf-parse";

async function main() {
  const pdfPath = path.resolve(__dirname, "../../storage/sebi_pdfs/dfeba003779884f1cd843d4ec564ef853c6668bd5b23fff524f4469e879f84ce.pdf");
  if (!fs.existsSync(pdfPath)) {
    console.log("PDF not found at", pdfPath);
    return;
  }
  const buffer = fs.readFileSync(pdfPath);
  console.log("Buffer length:", buffer.length);
  const parser = new PDFParse({ data: buffer });
  const res = await parser.getText({ first: 15 });
  console.log("Text length:", res.text?.length);
  console.log("First 1500 chars:");
  console.log(res.text?.slice(0, 1500));

  // Search for website / url
  const urls = res.text?.match(/(https?:\/\/[^\s]+|www\.[^\s]+|[a-zA-Z0-9.-]+\.(?:com|in|co\.in|org|net))/gi);
  console.log("Found domains/URLs in first 15 pages:", urls?.slice(0, 20));
}

main().catch(console.error);
