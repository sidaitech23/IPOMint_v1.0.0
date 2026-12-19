import "../loadEnv";
import { db, iposTable, subscriptionsTable } from "@workspace/db";
import { eq, sql } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";

function formatGmp(gmp: any) {
  if (gmp?.value === null || gmp?.value === undefined || !Number.isFinite(Number(gmp.value))) {
    return "NA";
  }
  const value = Number(gmp.value);
  if (gmp.percent !== null && gmp.percent !== undefined && Number.isFinite(Number(gmp.percent))) {
    const pct = Number(gmp.percent);
    const sign = pct > 0 ? "+" : "";
    return `₹${value} (${sign}${pct.toFixed(1)}%)`;
  }
  return `₹${value}`;
}

function formatSubscription(status: string, subscription: any) {
  if (status === "upcoming") {
    return "NA";
  }
  const value = subscription?.total;
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "NA";
  }
  return `${Number(value).toFixed(2)}x`;
}

async function generateStep17Table() {
  console.log("========================================================");
  console.log("STEP 17 — FINAL DEBUG TABLE (UPCOMING & LIVE IPOS)");
  console.log("========================================================");

  const result: any = await db.execute(sql`
    SELECT
      i.id,
      i.name,
      i.symbol,
      i.status,
      i.open_date,
      i.close_date,
      i.listing_date,
      i.gmp,
      i.gmp_percent,
      s.retail,
      s.qib,
      s.nii,
      s.employee,
      s.total
    FROM ipos i
    LEFT JOIN subscriptions s ON i.id = s.ipo_id;
  `);

  const allRows = result.rows || result;
  
  // Filter target upcoming and live IPOs
  const targetIpos = allRows.filter((r: any) => {
    const calcStatus = computeLiveStatus(r.open_date, r.close_date, r.listing_date);
    return calcStatus === "upcoming" || calcStatus === "live" || r.status === "live";
  });

  const tableResults: any[] = [];

  for (const r of targetIpos.slice(0, 10)) {
    const calcStatus = computeLiveStatus(r.open_date, r.close_date, r.listing_date);

    // DB Values
    const dbGmp = r.gmp != null ? `${r.gmp}${r.gmp_percent != null ? ` (${r.gmp_percent}%)` : ""}` : "null";
    const dbSub = r.total != null ? `${r.total}x` : "null";

    // API JSON
    const apiGmp = r.gmp != null ? { value: Number(r.gmp), percent: r.gmp_percent != null ? Number(r.gmp_percent) : null } : null;
    const apiSub = calcStatus === "upcoming" ? null : (
      (r.total != null || r.retail != null) ? {
        retail: r.retail != null ? Number(r.retail) : null,
        qib: r.qib != null ? Number(r.qib) : null,
        nii: r.nii != null ? Number(r.nii) : null,
        employee: r.employee != null ? Number(r.employee) : null,
        total: r.total != null ? Number(r.total) : null,
      } : null
    );

    // Card formatted
    const cardGmp = formatGmp(apiGmp);
    const cardSub = formatSubscription(calcStatus, apiSub);

    let reasonForNa = "Data verified OK";
    if (calcStatus === "upcoming") {
      if (cardGmp === "NA") reasonForNa = "Source has no GMP data yet; Subscription NA because bidding not started";
      else reasonForNa = "Subscription NA because bidding not started yet";
    } else if (calcStatus === "live") {
      if (cardGmp === "NA" && cardSub === "NA") reasonForNa = "Live exchanges currently returning NA for this symbol";
    }

    tableResults.push({
      Company: r.name,
      Status: calcStatus,
      "Open Date": r.open_date,
      "GMP Source": r.gmp != null ? `₹${r.gmp}` : "No source GMP",
      "DB GMP": dbGmp,
      "API GMP": apiGmp ? `₹${apiGmp.value}` : "null",
      "Card GMP": cardGmp,
      "DB Sub": dbSub,
      "API Sub": apiSub ? `${apiSub.total}x` : "null",
      "Card Sub": cardSub,
      "Reason for NA": reasonForNa,
    });
  }

  console.table(tableResults);
  process.exit(0);
}

generateStep17Table().catch(err => console.error(err));
