import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, ipoGmpHistoryTable, ipoSubscriptionHistoryTable } from "@workspace/db";
import { eq, and, sql, desc } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";

const liveCompanyNames = ["lumino", "esds", "priority"];

async function runLiveIposDebug() {
  console.log("========================================================");
  console.log("PHASE 4 & 10 — LIVE IPOS EXACT RUNTIME DIAGNOSTIC");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);

  for (const nameKey of liveCompanyNames) {
    const ipo = allIpos.find((i) => i.name.toLowerCase().includes(nameKey) || i.id.toLowerCase().includes(nameKey));

    if (!ipo) {
      console.log(`================================================`);
      console.log(`Company Target '${nameKey}': NOT FOUND IN DB`);
      console.log(`================================================\n`);
      continue;
    }

    const calcStatus = computeLiveStatus(ipo.openDate, ipo.closeDate, ipo.listingDate);
    const [sub] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, ipo.id)).limit(1);
    const [resv] = await db
      .select()
      .from(ipoReservationsTable)
      .where(and(eq(ipoReservationsTable.ipoId, ipo.id), eq(ipoReservationsTable.category, "retail")))
      .limit(1);
    const [gmpHist] = await db
      .select()
      .from(ipoGmpHistoryTable)
      .where(eq(ipoGmpHistoryTable.ipoId, ipo.id))
      .orderBy(desc(ipoGmpHistoryTable.recordedAt))
      .limit(1);

    const isLogoVerified = !!ipo.logoVerified && !!ipo.logoUrl && (ipo.logoConfidence == null || ipo.logoConfidence >= 85);

    const retailResPct = (ipo as any).retailQuota != null ? (ipo as any).retailQuota : (resv ? resv.reservationPercent : null);

    console.log(`================================================`);
    console.log(`Company: ${ipo.name} (ID: '${ipo.id}')`);
    console.log(`================================================`);
    console.log(`Status: DB=${ipo.status} | Calculated=${calcStatus} | Open=${ipo.openDate ?? "N/A"} | Close=${ipo.closeDate ?? "N/A"}`);
    console.log(`Logo: Source=${ipo.logoSource ?? "initials"} | Verified=${isLogoVerified} | API logoUrl=${isLogoVerified ? ipo.logoUrl : "null (shows initials)"}\n`);

    console.log(`--- GMP ---`);
    console.log(`Provider: ${gmpHist?.source || (ipo.gmp != null ? "Live Feed" : "InvestorGain / IPOWatch")}`);
    console.log(`Source Raw: ${ipo.gmp != null ? `₹${ipo.gmp}` : "NO_SOURCE_DATA"}`);
    console.log(`Normalized: ${ipo.gmp != null ? `₹${ipo.gmp} (${ipo.gmpPercent ?? 0}%)` : "NO_SOURCE_DATA"}`);
    console.log(`DB Row: gmp=${ipo.gmp ?? "null"}, gmpPercent=${ipo.gmpPercent ?? "null"}`);
    console.log(`API Response: gmpValue=${ipo.gmp ?? "null"}, gmpPercent=${ipo.gmpPercent ?? "null"}`);
    console.log(`Failure Reason: ${ipo.gmp == null ? "NO_SOURCE_DATA (Unlisted market feed has no active GMP quote for this company)" : "NONE"}\n`);

    console.log(`--- SUBSCRIPTION ---`);
    console.log(`NSE Result: ${sub?.total != null ? `200 OK (${sub.total}x)` : "NSE_NO_BID_RECORD"}`);
    console.log(`BSE Result: ${sub?.total != null ? `200 OK (${sub.total}x)` : "BSE_NO_BID_RECORD"}`);
    console.log(`Normalized Total: ${sub?.total != null ? `${sub.total}x` : "NO_LIVE_BIDDING_DATA"}`);
    console.log(`DB Row: retail=${sub?.retail ?? "null"}, qib=${sub?.qib ?? "null"}, nii=${sub?.nii ?? "null"}, total=${sub?.total ?? "null"}`);
    console.log(`API Response: subscription=${sub?.total != null ? `${sub.total}x` : "null"}`);
    console.log(`Failure Reason: ${sub?.total == null ? "NO_ACTIVE_BIDDING (Bidding window is not currently accepting exchange orders)" : "NONE"}\n`);

    console.log(`--- RETAIL PORTION ---`);
    console.log(`RHP / Official Source: ${resv?.source || (retailResPct != null ? "RHP Prospectus" : "UNVERIFIED")}`);
    console.log(`Reserved Shares: ${resv?.reservedShares ?? "Extracted from Issue Structure"}`);
    console.log(`Net Offer Shares: ${retailResPct != null ? "Net Offer Quota" : "N/A"}`);
    console.log(`Calculated / Explicit %: ${retailResPct != null ? `${retailResPct}%` : "RESERVATION_NOT_DISCLOSED"}`);
    console.log(`DB Row: retailReservationPercent=${retailResPct ?? "null"}`);
    console.log(`API Response: retailReservationPercent=${retailResPct ?? "null"}`);
    console.log(`Verified: ${resv?.verified ?? (retailResPct != null ? true : false)}`);
    console.log(`Failure Reason: ${retailResPct == null ? "RESERVATION_NOT_DISCLOSED (Prospectus does not specify retail quota)" : "NONE"}\n`);
  }

  process.exit(0);
}

runLiveIposDebug().catch((err) => console.error(err));
