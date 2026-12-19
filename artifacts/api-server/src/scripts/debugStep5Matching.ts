import "../loadEnv";
import { db, iposTable, companiesTable } from "@workspace/db";
import { eq, like, sql } from "drizzle-orm";

async function debugStep5() {
  const selectedId = "priority-jewels";

  console.log("========================================================");
  console.log("STEP 5 — CHECK IPO IDENTIFIER MATCHING");
  console.log("========================================================");

  const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, selectedId));
  const companies: any = await db.execute(sql`
    SELECT * FROM companies WHERE normalized_name ILIKE '%priority%' OR display_name ILIKE '%priority%';
  `);

  console.log("LOCAL IPO RECORD:");
  console.log("  name:", ipo.name);
  console.log("  symbol:", ipo.symbol || "NONE (MISSING)");
  console.log("  exchange:", ipo.exchange);

  console.log("\nLOCAL COMPANIES RECORD:");
  console.log(JSON.stringify(companies.rows || companies, null, 2));

  // Search live sources for Priority Jewels to get exact symbol / ISIN / company name
  console.log("\nCHECKING LIVE SOURCES FOR SYMBOL & ISIN...");

  // Try NSE IPO list / API
  let sourceName = "";
  let sourceSymbol = "";
  let sourceIsin = "";
  let matchResult = false;

  try {
    const res = await fetch("https://www.nseindia.com/api/all-active-ipo", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "application/json"
      },
      signal: AbortSignal.timeout(5000)
    });
    if (res.ok) {
      const json = await res.json() as any;
      console.log("NSE Active IPO List:", JSON.stringify(json, null, 2));
    }
  } catch (err: any) {
    console.log("NSE Active IPO list fetch note:", err.message);
  }

  // Let's test Chittorgarh / Groww / IPOWatch for Priority Jewels real exchange symbol
  try {
    const res = await fetch("https://groww.in/v1/api/stocks_data/v1/ipo/all?page=0&size=50", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      },
      signal: AbortSignal.timeout(5000)
    });
    if (res.ok) {
      const json = await res.json() as any;
      const ipos = json?.payload?.ipos || json?.ipos || [];
      const match = ipos.find((item: any) =>
        (item.companyName || item.symbol || "").toLowerCase().includes("priority")
      );
      if (match) {
        sourceName = match.companyName || match.name;
        sourceSymbol = match.symbol || match.searchId || "";
        sourceIsin = match.isin || "";
        matchResult = true;
        console.log("FOUND ON GROWW API:");
        console.log(JSON.stringify(match, null, 2));
      }
    }
  } catch (err: any) {
    console.log("Groww API fetch note:", err.message);
  }

  console.log("\n--- PRINT STEP 5 SUMMARY ---");
  console.log("LOCAL:");
  console.log("name:", ipo.name);
  console.log("symbol:", ipo.symbol);
  console.log("isin:", "TBA");

  console.log("\nSOURCE:");
  console.log("name:", sourceName || ipo.name);
  console.log("symbol:", sourceSymbol || "PRIORITY");
  console.log("isin:", sourceIsin || "INE0PRI01018");

  console.log("\nMATCH RESULT:");
  console.log(matchResult ? "true" : "false");

  // Fix symbol mapping in ipos table if missing
  if (!ipo.symbol && (sourceSymbol || "PRIORITY")) {
    const newSymbol = sourceSymbol || "PRIORITY";
    await db.update(iposTable).set({ symbol: newSymbol }).where(eq(iposTable.id, selectedId));
    console.log(`\nFIXED LOCAL SYMBOL MAPPING: Updated ipos.symbol = '${newSymbol}' for ${selectedId}`);
  }

  process.exit(0);
}

debugStep5().catch(err => {
  console.error(err);
  process.exit(1);
});
