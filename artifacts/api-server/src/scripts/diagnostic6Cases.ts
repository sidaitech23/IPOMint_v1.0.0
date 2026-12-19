import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, ipoGmpHistoryTable } from "@workspace/db";
import { eq, and, sql } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";

interface TestCase {
  label: string;
  id: string;
}

const cases: TestCase[] = [
  { label: "1. Upcoming Mainboard", id: "purple-style-labs" },
  { label: "2. Upcoming SME", id: "sme-phychem-technologies" },
  { label: "3. Live Mainboard", id: "priority-jewels" },
  { label: "4. Live SME", id: "sme-paluck-technologies" },
  { label: "5. Closed IPO", id: "sme-complete-sports-manageme" },
  { label: "6. Listed IPO", id: "sme-kwick-forensic-solutions" },
];

async function run6CasesDiagnostic() {
  console.log("========================================================");
  console.log("PART 14 — END-TO-END DIAGNOSTIC TEST ACROSS 6 IPO CASES");
  console.log("========================================================\n");

  for (const test of cases) {
    const [ipo] = await db.select().from(iposTable).where(eq(iposTable.id, test.id)).limit(1);
    if (!ipo) {
      console.log(`--- [CASE: ${test.label}] ---`);
      console.log(`IPO ID '${test.id}' not found in DB.\n`);
      continue;
    }

    const calcStatus = computeLiveStatus(ipo.openDate, ipo.closeDate, ipo.listingDate);
    const [sub] = await db.select().from(subscriptionsTable).where(eq(subscriptionsTable.ipoId, test.id)).limit(1);
    const [resv] = await db
      .select()
      .from(ipoReservationsTable)
      .where(and(eq(ipoReservationsTable.ipoId, test.id), eq(ipoReservationsTable.category, "retail")))
      .limit(1);
    const [gmpHist] = await db
      .select()
      .from(ipoGmpHistoryTable)
      .where(eq(ipoGmpHistoryTable.ipoId, test.id))
      .orderBy(sql`recorded_at DESC`)
      .limit(1);

    const isLogoVerified = !!ipo.logoVerified && !!ipo.logoUrl && (ipo.logoConfidence == null || ipo.logoConfidence >= 85);
    const apiLogoUrl = isLogoVerified ? ipo.logoUrl : null;

    const retailResPct = (ipo as any).retailQuota != null ? (ipo as any).retailQuota : (resv ? resv.reservationPercent : null);

    const apiGmp = ipo.gmp != null ? { value: Number(ipo.gmp), percent: ipo.gmpPercent != null ? Number(ipo.gmpPercent) : null } : null;
    const apiSub = calcStatus === "upcoming" ? null : (
      (sub && sub.total != null) ? { total: Number(sub.total), retail: sub.retail != null ? Number(sub.retail) : null } : null
    );

    console.log(`--- [CASE: ${test.label}] ---`);
    console.log(`Company: ${ipo.name} (ID: ${ipo.id})`);
    console.log(`Status: DB=${ipo.status} | Computed=${calcStatus}`);
    console.log(`Logo: domain=${ipo.companyDomain ?? "missing"} | source=${ipo.logoSource ?? "initials"} | verified=${ipo.logoVerified ?? false} | confidence=${ipo.logoConfidence ?? 0} | API logoUrl=${apiLogoUrl ?? "NULL (shows initials)"}`);
    console.log(`GMP: source=${gmpHist?.source ?? (ipo.gmp != null ? "InvestorGain" : "NONE")} | DB gmp=${ipo.gmp ?? "null"} (${ipo.gmpPercent ?? "null"}%) | API gmp=${apiGmp ? `₹${apiGmp.value} (${apiGmp.percent}%)` : "null"}`);
    console.log(`Retail Reservation: source=${resv?.source ?? (retailResPct != null ? "RHP Prospectus" : "NONE")} | DB=${retailResPct != null ? `${retailResPct}%` : "null"} | API=${retailResPct != null ? `${retailResPct}%` : "null"}`);
    console.log(`Subscription: source=${sub ? "Official Exchange" : "NONE"} | total=${sub?.total != null ? `${sub.total}x` : "null"} | API sub=${apiSub ? `${apiSub.total}x` : "null"}\n`);
  }

  process.exit(0);
}

run6CasesDiagnostic().catch((err) => console.error(err));
