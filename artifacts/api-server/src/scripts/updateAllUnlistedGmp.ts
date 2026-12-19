import "../loadEnv";
import { db, iposTable, ipoGmpHistoryTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import * as cheerio from "cheerio";
import { parsePriceBandHigh, normalizeGmpValue } from "../collectors/gmpCollector";
import { computeLiveStatus } from "../lib/ipoDateUtils";

function cleanCompName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(limited|ltd|private|pvt|ipo|public issue|jewellers|jewels|labs|solutions|technologies|corp|corporation|industries|finance|services|holdings)\b/gi, "")
    .replace(/[^a-z0-9]/gi, "")
    .trim();
}

async function updateAllUnlistedGmp() {
  console.log("========================================================");
  console.log("SYNCING LIVE GMP FOR ALL UNLISTED / UPCOMING IPOS");
  console.log("========================================================");

  const ipos = await db.select().from(iposTable);
  const unlistedIpos = ipos.filter((i) => {
    const status = computeLiveStatus(i.openDate, i.closeDate, i.listingDate);
    return status === "upcoming" || status === "live" || i.status === "upcoming" || i.status === "live";
  });

  console.log(`Found ${unlistedIpos.length} unlisted / live IPOs to check for live GMP.`);

  // 1. Fetch live table from InvestorGain
  let igMap = new Map<string, { gmp: number; raw: string }>();
  try {
    const res = await fetch("https://www.investorgain.com/report/live-ipo-gmp/331/", {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      $("tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length >= 3) {
          const compName = $(cells[0]).text().trim();
          const rawGmpStr = $(cells[2]).text().trim();
          const norm = normalizeGmpValue(rawGmpStr);
          if (norm != null && compName) {
            const key = cleanCompName(compName);
            if (key) igMap.set(key, { gmp: norm, raw: rawGmpStr });
          }
        }
      });
    }
  } catch (err: any) {
    console.log("InvestorGain fetch warning:", err.message);
  }

  // 2. Fetch live table from IPOWatch
  let iwMap = new Map<string, { gmp: number; raw: string }>();
  try {
    const res = await fetch("https://www.ipowatch.in/ipo-gmp-top-listed-ipo-gmp/", {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);
      $("table tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length >= 2) {
          const compName = $(cells[0]).text().trim();
          const rawGmpStr = $(cells[1]).text().trim() || $(cells[2]).text().trim();
          const norm = normalizeGmpValue(rawGmpStr);
          if (norm != null && compName) {
            const key = cleanCompName(compName);
            if (key) iwMap.set(key, { gmp: norm, raw: rawGmpStr });
          }
        }
      });
    }
  } catch (err: any) {
    console.log("IPOWatch fetch warning:", err.message);
  }

  let updatedCount = 0;

  for (const ipo of unlistedIpos) {
    const cleanLocal = cleanCompName(ipo.name);
    if (!cleanLocal) continue;

    let foundGmp: number | null = null;
    let sourceName = "";

    // Search in InvestorGain map
    for (const [key, val] of igMap.entries()) {
      if (key.includes(cleanLocal.slice(0, 5)) || cleanLocal.includes(key.slice(0, 5))) {
        foundGmp = val.gmp;
        sourceName = "InvestorGain Indicator Feed";
        break;
      }
    }

    // Search in IPOWatch map if not found
    if (foundGmp == null) {
      for (const [key, val] of iwMap.entries()) {
        if (key.includes(cleanLocal.slice(0, 5)) || cleanLocal.includes(key.slice(0, 5))) {
          foundGmp = val.gmp;
          sourceName = "IPOWatch Indicator Feed";
          break;
        }
      }
    }

    if (foundGmp != null) {
      const priceBandHigh = parsePriceBandHigh(ipo.priceBand);
      let gmpPercent: number | null = null;
      let estListingPrice: number | null = null;

      if (priceBandHigh && priceBandHigh > 0) {
        gmpPercent = parseFloat(((foundGmp / priceBandHigh) * 100).toFixed(2));
        estListingPrice = priceBandHigh + foundGmp;
      }

      await db
        .update(iposTable)
        .set({
          gmp: foundGmp,
          gmpPercent: gmpPercent,
          updatedAt: new Date(),
        })
        .where(eq(iposTable.id, ipo.id));

      await db.insert(ipoGmpHistoryTable).values({
        id: `${ipo.id}-gmp-${Date.now()}`,
        ipoId: ipo.id,
        gmp: foundGmp,
        gmpPercent: gmpPercent,
        estimatedListingPrice: estListingPrice,
        source: sourceName,
        recordedAt: new Date(),
      });

      console.log(`[UPDATED GMP] ${ipo.name} (${ipo.id}): ₹${foundGmp} (${gmpPercent ?? "N/A"}%) via ${sourceName}`);
      updatedCount++;
    }
  }

  console.log(`\nFinished live GMP sync for unlisted IPOs. Total updated: ${updatedCount}`);
  process.exit(0);
}

updateAllUnlistedGmp().catch(err => console.error(err));
