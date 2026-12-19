import "../loadEnv";
import { db, iposTable, ipoDocumentsTable, companiesTable } from "@workspace/db";
import { sql, eq } from "drizzle-orm";
import fs from "fs";
import path from "path";

async function main() {
  const docs = await db.select().from(ipoDocumentsTable);
  console.log("Total docs in DB:", docs.length);
  const byIpo = new Map<string, any[]>();
  for (const d of docs) {
    if (!byIpo.has(d.ipoId)) byIpo.set(d.ipoId, []);
    byIpo.get(d.ipoId)!.push(d);
  }
  console.log(`Unique IPOs in ipo_documents: ${byIpo.size}`);

  const storageDir1 = path.resolve(process.cwd(), "artifacts/api-server/storage/sebi_pdfs");
  const storageDir2 = path.resolve(process.cwd(), "storage/sebi_pdfs");
  const files1 = fs.existsSync(storageDir1) ? fs.readdirSync(storageDir1) : [];
  const files2 = fs.existsSync(storageDir2) ? fs.readdirSync(storageDir2) : [];
  console.log(`Files in artifacts/api-server/storage/sebi_pdfs: ${files1.length}`);
  console.log(`Files in storage/sebi_pdfs: ${files2.length}`);

  console.log("\nSample IPO Documents in DB:");
  for (const [ipoId, ipoDocs] of Array.from(byIpo.entries())) {
    console.log(`\nIPO ID: ${ipoId} (${ipoDocs.length} docs):`);
    for (const d of ipoDocs) {
      const hashFile1 = d.documentHash ? fs.existsSync(path.join(storageDir1, `${d.documentHash}.pdf`)) : false;
      const hashFile2 = d.documentHash ? fs.existsSync(path.join(storageDir2, `${d.documentHash}.pdf`)) : false;
      console.log(`  - Doc ID: ${d.id}, Type: ${d.documentType}, Name: ${d.documentName}`);
      console.log(`    URL: ${d.documentUrl}`);
      console.log(`    Hash: ${d.documentHash || "NONE"}, FileExists: ${hashFile1 || hashFile2 ? "YES" : "NO"}, DownloadStatus: ${d.downloadStatus}, ParseStatus: ${d.parseStatus}`);
    }
  }

  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

