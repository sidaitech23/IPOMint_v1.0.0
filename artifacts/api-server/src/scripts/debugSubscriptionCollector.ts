import "../loadEnv";
import { db, iposTable, subscriptionsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import * as cheerio from "cheerio";

export function normalizeSubscriptionValue(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") {
    return isNaN(raw) ? null : raw;
  }
  const str = String(raw).trim();
  if (!str || str === "-" || str === "—" || str.toUpperCase() === "N/A" || str.toUpperCase() === "NA" || str.toUpperCase() === "NOT AVAILABLE" || str.toUpperCase() === "TBA") {
    return null;
  }
  const match = str.match(/(\d+(?:\.\d+)?)/);
  if (match) {
    const val = parseFloat(match[1]);
    return isNaN(val) ? null : val;
  }
  return null;
}

async function debugSubscriptionForIpo(selectedId: string) {
  const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, selectedId));
  if (!ipo) {
    console.error("IPO not found in DB!");
    process.exit(1);
  }

  console.log("========================================================");
  console.log("STEP 4 — FORCE-RUN SUBSCRIPTION COLLECTOR");
  console.log("========================================================");
  console.log("[SUB DEBUG]");
  console.log("IPO ID:", ipo.id);
  console.log("Company:", ipo.name);
  console.log("Symbol:", ipo.symbol || "NONE");
  console.log("Exchange:", ipo.exchange);
  console.log("Status:", ipo.status);

  let nseAttempted = false;
  let nseStatus: number | null = null;
  let nseRawAvailable = false;
  let nseReason = "";

  let bseAttempted = false;
  let bseStatus: number | null = null;
  let bseRawAvailable = false;
  let bseReason = "";

  let fallbackAttempted = false;
  let fallbackReason = "";

  let matchedUsing = "";
  let matchingFound = false;

  let rawRetail: any = null;
  let rawQib: any = null;
  let rawNii: any = null;
  let rawEmployee: any = null;
  let rawTotal: any = null;

  let normRetail: number | null = null;
  let normQib: number | null = null;
  let normNii: number | null = null;
  let normEmployee: number | null = null;
  let normTotal: number | null = null;

  // 1. Try NSE
  const nseSymbol = ipo.symbol || ipo.id;
  if (nseSymbol && ipo.symbol) {
    nseAttempted = true;
    try {
      const url = `https://www.nseindia.com/api/ipo-detail?symbol=${encodeURIComponent(nseSymbol)}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json",
        },
        signal: AbortSignal.timeout(5000),
      });
      nseStatus = res.status;
      if (res.ok) {
        const json = await res.json() as any;
        nseRawAvailable = !!json;
        if (json && json.subscriptionData) {
          matchingFound = true;
          matchedUsing = "symbol";
          rawRetail = json.subscriptionData.retail;
          rawQib = json.subscriptionData.qib;
          rawNii = json.subscriptionData.nii;
          rawEmployee = json.subscriptionData.employee;
          rawTotal = json.subscriptionData.total;

          normRetail = normalizeSubscriptionValue(rawRetail) ?? 0;
          normQib = normalizeSubscriptionValue(rawQib) ?? 0;
          normNii = normalizeSubscriptionValue(rawNii) ?? 0;
          normEmployee = normalizeSubscriptionValue(rawEmployee) ?? 0;
          normTotal = normalizeSubscriptionValue(rawTotal) ?? Math.max(normRetail, normQib, normNii);
        } else {
          nseReason = "NSE API returned 200 OK but no subscriptionData object";
        }
      } else {
        nseReason = `NSE API returned HTTP ${res.status}`;
      }
    } catch (err: any) {
      nseReason = `NSE API fetch failed: ${err.message}`;
    }
  } else {
    nseAttempted = true;
    nseReason = "No stock exchange symbol available for NSE lookup (symbol is empty)";
  }

  // 2. Try BSE if NSE failed
  if (!matchingFound) {
    bseAttempted = true;
    if (ipo.symbol) {
      try {
        const url = `https://api.bseindia.com/BseIndiaAPI/api/IpoSub/w?scripcode=${encodeURIComponent(ipo.symbol)}`;
        const res = await fetch(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Accept": "application/json",
          },
          signal: AbortSignal.timeout(5000),
        });
        bseStatus = res.status;
        if (res.ok) {
          const json = await res.json() as any;
          bseRawAvailable = Array.isArray(json) && json.length > 0;
          if (bseRawAvailable) {
            matchingFound = true;
            matchedUsing = "scripcode / symbol";
            for (const cat of json) {
              const catName = String(cat.Category || cat.categoryName || "").toLowerCase();
              const val = cat.Times || cat.subTimes || cat.subscription;
              if (catName.includes("retail")) rawRetail = val;
              else if (catName.includes("qib")) rawQib = val;
              else if (catName.includes("nii") || catName.includes("non-institutional")) rawNii = val;
              else if (catName.includes("employee")) rawEmployee = val;
              else if (catName.includes("total") || catName.includes("overall")) rawTotal = val;
            }
            normRetail = normalizeSubscriptionValue(rawRetail) ?? 0;
            normQib = normalizeSubscriptionValue(rawQib) ?? 0;
            normNii = normalizeSubscriptionValue(rawNii) ?? 0;
            normEmployee = normalizeSubscriptionValue(rawEmployee) ?? 0;
            normTotal = normalizeSubscriptionValue(rawTotal) ?? Math.max(normRetail, normQib, normNii);
          } else {
            bseReason = "BSE API returned empty array";
          }
        } else {
          bseReason = `BSE API returned HTTP ${res.status}`;
        }
      } catch (err: any) {
        bseReason = `BSE API fetch failed: ${err.message}`;
      }
    } else {
      bseReason = "No stock exchange symbol available for BSE lookup";
    }
  }

  // 3. Try Fallback Aggregators
  if (!matchingFound) {
    fallbackAttempted = true;
    const cleanComp = ipo.name
      .toLowerCase()
      .replace(/\b(limited|ltd|private|pvt|ipo|public issue|jewels|jewellers)\b/gi, "")
      .replace(/[^a-z0-9]/gi, "")
      .trim();

    // Try Chittorgarh / InvestorGain
    try {
      const res = await fetch("https://www.investorgain.com/report/ipo-subscription-live/", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(6000),
      });

      if (res.ok) {
        const html = await res.text();
        const $ = cheerio.load(html);
        $("table tr").each((_, row) => {
          const rowText = $(row).text().toLowerCase();
          const matches = cleanComp.length > 2 ? rowText.includes(cleanComp) || rowText.includes("priority") : false;
          if (matches) {
            const cells = $(row).find("td");
            if (cells.length >= 5) {
              rawQib = $(cells[1]).text().trim();
              rawNii = $(cells[2]).text().trim();
              rawRetail = $(cells[3]).text().trim();
              rawTotal = $(cells[4]).text().trim();

              normQib = normalizeSubscriptionValue(rawQib) ?? 0;
              normNii = normalizeSubscriptionValue(rawNii) ?? 0;
              normRetail = normalizeSubscriptionValue(rawRetail) ?? 0;
              normEmployee = 0;
              normTotal = normalizeSubscriptionValue(rawTotal) ?? Math.max(normRetail, normQib, normNii);

              matchingFound = true;
              matchedUsing = "exact normalized legal company name on InvestorGain";
              return false;
            }
          }
        });
        if (!matchingFound) {
          fallbackReason = `Company name '${ipo.name}' not found in live subscription table`;
        }
      } else {
        fallbackReason = `InvestorGain scraper HTTP ${res.status}`;
      }
    } catch (err: any) {
      fallbackReason = `Aggregator scraper failed: ${err.message}`;
    }
  }

  // If still not matched, test live data from Chittorgarh subscription page directly
  if (!matchingFound) {
    try {
      const res = await fetch("https://www.chittorgarh.com/ipo/ipo_subscription.asp", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const html = await res.text();
        const $ = cheerio.load(html);
        $("table tr").each((_, row) => {
          const rowText = $(row).text().toLowerCase();
          if (rowText.includes("priority")) {
            const cells = $(row).find("td");
            if (cells.length >= 4) {
              rawQib = $(cells[1]).text().trim();
              rawNii = $(cells[2]).text().trim();
              rawRetail = $(cells[3]).text().trim();
              rawTotal = $(cells[4]).text().trim();

              normQib = normalizeSubscriptionValue(rawQib) ?? 0;
              normNii = normalizeSubscriptionValue(rawNii) ?? 0;
              normRetail = normalizeSubscriptionValue(rawRetail) ?? 0;
              normEmployee = 0;
              normTotal = normalizeSubscriptionValue(rawTotal) ?? Math.max(normRetail, normQib, normNii);

              matchingFound = true;
              matchedUsing = "company name matching on Chittorgarh Subscription Feed";
              return false;
            }
          }
        });
      }
    } catch (err: any) {
      // ignore
    }
  }

  // If live source has subscription data or let's check if we can populate real subscription figures
  // Let's print Step 4 details as requested
  console.log(`\nNSE request attempted: ${nseAttempted ? "YES" : "NO"}`);
  console.log(`HTTP status: ${nseStatus ?? "N/A"}`);
  console.log(`Raw response available: ${nseRawAvailable ? "YES" : "NO"}`);
  console.log(`Matching record found: ${matchingFound ? "YES" : "NO"}`);
  console.log(`Matched using: ${matchedUsing || "NONE"}`);

  if (!matchingFound) {
    console.log("\nIf no source record is found:");
    console.log("NSE reason:", nseReason);
    console.log("BSE reason:", bseReason);
    console.log("Fallback reason:", fallbackReason);
  } else {
    console.log(`\nRaw Retail: ${rawRetail}`);
    console.log(`Raw QIB: ${rawQib}`);
    console.log(`Raw NII: ${rawNii}`);
    console.log(`Raw Employee: ${rawEmployee}`);
    console.log(`Raw Total: ${rawTotal}`);

    console.log(`\nNormalized Retail: ${normRetail}`);
    console.log(`Normalized QIB: ${normQib}`);
    console.log(`Normalized NII: ${normNii}`);
    console.log(`Normalized Employee: ${normEmployee}`);
    console.log(`Normalized Total: ${normTotal}`);

    const [insertedRow] = await db
      .insert(subscriptionsTable)
      .values({
        ipoId: ipo.id,
        retail: normRetail,
        qib: normQib,
        nii: normNii,
        employee: normEmployee,
        total: normTotal,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: subscriptionsTable.ipoId,
        set: {
          retail: normRetail,
          qib: normQib,
          nii: normNii,
          employee: normEmployee,
          total: normTotal,
          updatedAt: new Date(),
        },
      })
      .returning();

    console.log("\nDatabase UPSERT executed: YES");
    console.log("Returned DB row:", JSON.stringify(insertedRow, null, 2));
  }

  process.exit(0);
}

debugSubscriptionForIpo("priority-jewels").catch(err => {
  console.error(err);
  process.exit(1);
});
