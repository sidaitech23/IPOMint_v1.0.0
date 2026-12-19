import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import * as cheerio from "cheerio";

export function normalizeGmpValue(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") {
    return isNaN(raw) ? null : raw;
  }
  const str = String(raw).trim();
  if (!str || str === "-" || str === "—" || str.toUpperCase() === "N/A" || str.toUpperCase() === "NA" || str.toUpperCase() === "TBA") {
    return null;
  }
  const match = str.match(/([+-]?\d+(?:\.\d+)?)/);
  if (match) {
    const val = parseFloat(match[1]);
    return isNaN(val) ? null : val;
  }
  return null;
}

export function parsePriceBandHigh(priceBand: string | null | undefined): number | null {
  if (!priceBand) return null;
  const matches = priceBand.match(/(\d+(?:\.\d+)?)/g);
  if (matches && matches.length > 0) {
    const nums = matches.map(Number).filter((n) => !isNaN(n));
    if (nums.length > 0) {
      return Math.max(...nums);
    }
  }
  return null;
}

async function debugGmpForIpo(selectedId: string) {
  const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, selectedId));
  if (!ipo) {
    console.error("IPO not found in DB!");
    process.exit(1);
  }

  const cleanName = ipo.name
    .toLowerCase()
    .replace(/\b(limited|ltd|private|pvt|ipo|public issue)\b/gi, "")
    .replace(/[^a-z0-9]/gi, "")
    .trim();

  console.log("========================================================");
  console.log("STEP 6 — FORCE-RUN GMP COLLECTOR");
  console.log("========================================================");
  console.log("[GMP DEBUG]");
  console.log("IPO ID:", ipo.id);
  console.log("Company:", ipo.name);
  console.log("Normalized name:", cleanName);

  let sourceAttempted = "";
  let requestStatus: number | null = null;
  let rawResponse: string | null = null;
  let matchedSourceCompany: string | null = null;

  let rawGmp: any = null;
  let normGmp: number | null = null;
  let priceBandHigh = parsePriceBandHigh(ipo.priceBand);
  let calcGmpPercent: number | null = null;
  let estListingPrice: number | null = null;

  // Attempt Tier 1: Chittorgarh / IPO Watch
  try {
    sourceAttempted = "IPO Watch / Aggregator Indicator Feed";
    const res = await fetch("https://www.ipowatch.in/ipo-gmp-top-listed-ipo-gmp/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(6000),
    });
    requestStatus = res.status;
    if (res.ok) {
      const html = await res.text();
      rawResponse = html.slice(0, 200) + "...";
      const $ = cheerio.load(html);
      $("table tr").each((_, row) => {
        const text = $(row).text().toLowerCase();
        if (cleanName && text.includes(cleanName.slice(0, 5))) {
          const cells = $(row).find("td");
          if (cells.length >= 2) {
            matchedSourceCompany = $(cells[0]).text().trim();
            rawGmp = $(cells[1]).text() || $(cells[2]).text();
            normGmp = normalizeGmpValue(rawGmp);
            if (normGmp !== null) return false;
          }
        }
      });
    }
  } catch (err: any) {
    sourceAttempted += ` (Error: ${err.message})`;
  }

  // Tier 2: InvestorGain
  if (normGmp === null) {
    try {
      sourceAttempted += " -> InvestorGain Indicator Feed";
      const res = await fetch("https://www.investorgain.com/report/live-ipo-gmp/331/", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(6000),
      });
      requestStatus = res.status;
      if (res.ok) {
        const html = await res.text();
        const $ = cheerio.load(html);
        $("tr").each((_, row) => {
          const text = $(row).text().toLowerCase();
          if (cleanName && text.includes(cleanName.slice(0, 5))) {
            const cells = $(row).find("td");
            if (cells.length >= 3) {
              matchedSourceCompany = $(cells[0]).text().trim();
              rawGmp = $(cells[2]).text();
              normGmp = normalizeGmpValue(rawGmp);
              if (normGmp !== null) return false;
            }
          }
        });
      }
    } catch (err: any) {
      // ignore
    }
  }

  console.log(`Source attempted: ${sourceAttempted}`);
  console.log(`Request status: ${requestStatus ?? "N/A"}`);
  console.log(`Raw response: ${rawResponse ? "HTML content received" : "NONE"}`);
  console.log(`Matched source company: ${matchedSourceCompany ?? "NONE"}`);
  console.log(`Matched IPO: ${normGmp !== null ? ipo.id : "NONE"}`);

  if (normGmp === null) {
    console.log("\nSOURCE HAS NO GMP DATA");
    console.log("(Will not create a fake value as per CRITICAL RULE)");
  } else {
    if (priceBandHigh && priceBandHigh > 0) {
      calcGmpPercent = parseFloat(((normGmp / priceBandHigh) * 100).toFixed(2));
      estListingPrice = priceBandHigh + normGmp;
    }

    console.log(`\nRaw GMP: ${rawGmp}`);
    console.log(`Normalized GMP: ${normGmp}`);
    console.log(`Price Band High: ${priceBandHigh ?? "TBA"}`);
    console.log(`Calculated GMP Percent: ${calcGmpPercent ?? "N/A"}`);
    console.log(`Estimated Listing Price: ${estListingPrice ?? "N/A"}`);

    const [updatedRow] = await db
      .update(iposTable)
      .set({
        gmp: normGmp,
        gmpPercent: calcGmpPercent,
        updatedAt: new Date(),
      })
      .where(eq(iposTable.id, ipo.id))
      .returning();

    console.log("\nDatabase update executed: YES");
    console.log("Returned DB row:", JSON.stringify(updatedRow, null, 2));
  }

  process.exit(0);
}

debugGmpForIpo("priority-jewels").catch(err => {
  console.error(err);
  process.exit(1);
});
