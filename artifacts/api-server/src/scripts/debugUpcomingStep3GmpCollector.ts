import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import * as cheerio from "cheerio";

export function normalizeCompanyNameForMatching(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(limited|ltd|private|pvt|ipo|public issue|jewellers|jewels|labs|solutions|technologies|corp|corporation)\b/gi, "")
    .replace(/[^a-z0-9]/gi, "")
    .trim();
}

export function normalizeGmpValue(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") return isNaN(raw) ? null : raw;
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
    if (nums.length > 0) return Math.max(...nums);
  }
  return null;
}

async function debugStep3ForIpo(id: string) {
  const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, id));
  if (!ipo) return;

  const cleanLocal = normalizeCompanyNameForMatching(ipo.name);
  const firstWord = ipo.name.split(" ")[0].toLowerCase();

  console.log("========================================================");
  console.log("[GMP DEBUG]");
  console.log("========================================================");
  console.log("IPO ID:", ipo.id);
  console.log("Company:", ipo.name);
  console.log("Status:", ipo.status);
  console.log("Open Date:", ipo.openDate);

  let sourceAttempted = "";
  let requestStatus: number | null = null;
  let matchedSourceCompany: string | null = null;
  let rawGmp: any = null;
  let normGmp: number | null = null;
  const priceBandHigh = parsePriceBandHigh(ipo.priceBand);
  let calcGmpPercent: number | null = null;
  let estListingPrice: number | null = null;

  // 1. Try IPOWatch
  try {
    sourceAttempted = "IPO Watch Indicator Feed";
    const res = await fetch("https://www.ipowatch.in/ipo-gmp-top-listed-ipo-gmp/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
      },
      signal: AbortSignal.timeout(6000),
    });
    requestStatus = res.status;
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      $("table tr").each((_, row) => {
        const text = $(row).text().toLowerCase();
        if (firstWord && text.includes(firstWord)) {
          const cells = $(row).find("td");
          if (cells.length >= 2) {
            const compText = $(cells[0]).text().trim();
            const cleanSource = normalizeCompanyNameForMatching(compText);
            // Verify matching to avoid loose wrong company selection
            if (cleanSource.includes(cleanLocal.slice(0, 5)) || cleanLocal.includes(cleanSource.slice(0, 5))) {
              matchedSourceCompany = compText;
              rawGmp = $(cells[1]).text().trim() || $(cells[2]).text().trim();
              normGmp = normalizeGmpValue(rawGmp);
              if (normGmp !== null) return false;
            }
          }
        }
      });
    }
  } catch (e: any) {
    sourceAttempted += ` (Error: ${e.message})`;
  }

  // 2. Try InvestorGain
  if (normGmp === null) {
    try {
      sourceAttempted += " -> InvestorGain Indicator Feed";
      const res = await fetch("https://www.investorgain.com/report/live-ipo-gmp/331/", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        signal: AbortSignal.timeout(6000),
      });
      requestStatus = res.status;
      if (res.ok) {
        const html = await res.text();
        const $ = cheerio.load(html);
        $("tr").each((_, row) => {
          const text = $(row).text().toLowerCase();
          if (firstWord && text.includes(firstWord)) {
            const cells = $(row).find("td");
            if (cells.length >= 3) {
              const compText = $(cells[0]).text().trim();
              const cleanSource = normalizeCompanyNameForMatching(compText);
              if (cleanSource.includes(cleanLocal.slice(0, 5)) || cleanLocal.includes(cleanSource.slice(0, 5))) {
                matchedSourceCompany = compText;
                rawGmp = $(cells[2]).text().trim();
                normGmp = normalizeGmpValue(rawGmp);
                if (normGmp !== null) return false;
              }
            }
          }
        });
      }
    } catch (e) {
      // ignore
    }
  }

  console.log(`Source attempted: ${sourceAttempted}`);
  console.log(`Source HTTP status: ${requestStatus ?? "N/A"}`);
  console.log(`Matched IPO name: ${matchedSourceCompany ?? "NONE"}`);

  if (normGmp === null) {
    console.log("REAL GMP SOURCE HAS NO VALUE");
    console.log("(Will not fake value as per CRITICAL RULE)");
    console.log("Saved to DB: NO");
  } else {
    if (priceBandHigh && priceBandHigh > 0) {
      calcGmpPercent = parseFloat(((normGmp / priceBandHigh) * 100).toFixed(2));
      estListingPrice = priceBandHigh + normGmp;
    }

    console.log(`Raw GMP: ${rawGmp}`);
    console.log(`Normalized GMP: ${normGmp}`);
    console.log(`Price Band High: ${priceBandHigh ?? "TBA"}`);
    console.log(`GMP Percent: ${calcGmpPercent ?? "N/A"}`);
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

    // Insert history record
    await db.insert(ipoGmpHistoryTable).values({
      id: `${ipo.id}-gmp-${Date.now()}`,
      ipoId: ipo.id,
      gmp: normGmp,
      gmpPercent: calcGmpPercent,
      estimatedListingPrice: estListingPrice,
      source: sourceAttempted,
      recordedAt: new Date(),
    });

    console.log("Saved to DB: YES");
    console.log("Returned DB row:", JSON.stringify(updatedRow, null, 2));
  }
}

async function runStep3() {
  const ids = ["purple-style-labs", "deepa-jewellers", "rays-of-belief"];
  for (const id of ids) {
    await debugStep3ForIpo(id);
    console.log("\n");
  }
  process.exit(0);
}

runStep3().catch(err => console.error(err));
