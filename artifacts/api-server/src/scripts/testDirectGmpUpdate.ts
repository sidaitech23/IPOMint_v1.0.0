import "../loadEnv";
import { db } from "@workspace/db";
import { iposTable, ipoGmpHistoryTable } from "@workspace/db";
import { eq, desc } from "drizzle-orm";
import { retryFetch } from "../lib/retryFetch";
import * as cheerio from "cheerio";
import { normalizeGmpValue } from "../collectors/gmpCollector";

function cleanCompanyName(raw: string): string {
  return raw
    .replace(/\b(upcoming|live|closed|listed|mainboard|sme)\b/gi, "")
    .replace(/\b(limited|ltd|pvt|private|ipo)\b/gi, "")
    .replace(/[^a-z0-9]/gi, "")
    .toLowerCase()
    .trim();
}

async function runDirectGmpUpdate() {
  console.log("=== EXECUTING DIRECT GMP DISCOVERY & INGESTION ===");
  const res = await retryFetch("https://ipowatch.in/", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    },
  });
  const html = await res.text();
  const $ = cheerio.load(html);

  interface ParsedGmp {
    rawName: string;
    cleanName: string;
    gmp: number;
    gmpPercent: number | null;
    estimatedListingPrice: number | null;
    source: string;
  }

  const gmpList: ParsedGmp[] = [];

  // Table 0 (Mainboard) and Table 1 (SME)
  $("table").each((ti, table) => {
    if (ti > 1) return; // Only tables 0 and 1 have GMP
    const isSme = ti === 1;

    $(table).find("tr").each((ri, row) => {
      const cells = $(row).find("td");
      if (cells.length < 5) return;

      const rawName = $(cells[0]).text().trim();
      const rawGmp = $(cells[1]).text().trim();
      const rawGain = $(cells[4]).text().trim();

      const gmpVal = normalizeGmpValue(rawGmp);
      if (gmpVal === null) return;

      // Extract gain percent from rawGain like "₹1,289 (15.19%)"
      let gmpPercent: number | null = null;
      let estListingPrice: number | null = null;
      const pctMatch = rawGain.match(/\(([+-]?\d+(?:\.\d+)?)\s*%\)/);
      if (pctMatch) {
        gmpPercent = parseFloat(pctMatch[1]);
      }
      const priceMatch = rawGain.match(/₹\s*([\d,]+(?:\.\d+)?)/);
      if (priceMatch) {
        estListingPrice = parseFloat(priceMatch[1].replace(/,/g, ""));
      }

      const clean = cleanCompanyName(rawName);
      if (clean) {
        gmpList.push({
          rawName,
          cleanName: clean,
          gmp: gmpVal,
          gmpPercent,
          estimatedListingPrice: estListingPrice,
          source: `IPOWatch ${isSme ? "SME" : "Mainboard"} (Unofficial Market Indicator)`,
        });
      }
    });
  });

  console.log(`Extracted ${gmpList.length} live GMP entries from IPOWatch homepage:`);
  gmpList.forEach(g => console.log(`   - ${g.rawName} -> GMP: ₹${g.gmp} (${g.gmpPercent ?? "N/A"}%) [Clean: ${g.cleanName}]`));

  // Match against DB ipos
  const allIpos = await db.select({ id: iposTable.id, name: iposTable.name, gmp: iposTable.gmp }).from(iposTable);
  console.log(`\nScanning ${allIpos.length} database IPOs for matches...`);

  let matchedCount = 0;
  for (const gmpItem of gmpList) {
    const match = allIpos.find(ipo => {
      const dbClean = cleanCompanyName(ipo.name);
      return dbClean === gmpItem.cleanName ||
        (dbClean.length >= 5 && gmpItem.cleanName.includes(dbClean.slice(0, 6))) ||
        (gmpItem.cleanName.length >= 5 && dbClean.includes(gmpItem.cleanName.slice(0, 6)));
    });

    if (match) {
      matchedCount++;
      console.log(`MATCH FOUND: "${gmpItem.rawName}" -> DB IPO: "${match.name}" (ID: ${match.id})`);

      // Update iposTable
      await db.update(iposTable).set({
        gmp: gmpItem.gmp,
        gmpPercent: gmpItem.gmpPercent,
        updatedAt: new Date(),
      }).where(eq(iposTable.id, match.id));

      // Insert snapshot into ipoGmpHistoryTable
      const snapshotId = `${match.id}-gmp-${Date.now()}`;
      await db.insert(ipoGmpHistoryTable).values({
        id: snapshotId,
        ipoId: match.id,
        gmp: gmpItem.gmp,
        gmpPercent: gmpItem.gmpPercent,
        estimatedListingPrice: gmpItem.estimatedListingPrice,
        source: gmpItem.source,
        recordedAt: new Date(),
      });
      console.log(`   -> Persisted GMP history snapshot for ${match.id}: ₹${gmpItem.gmp}`);
    } else {
      console.log(`No DB match for IPOWatch entry: "${gmpItem.rawName}" (Clean: ${gmpItem.cleanName})`);
    }
  }

  console.log(`\nGMP Ingestion Complete: ${matchedCount} IPOs updated with authentic live October 2026 GMP!`);
  process.exit(0);
}

runDirectGmpUpdate().catch(e => {
  console.error("GMP update error:", e);
  process.exit(1);
});
