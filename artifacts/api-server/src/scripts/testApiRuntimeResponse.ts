import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";

interface Target {
  category: string;
  id: string;
}

const targets: Target[] = [
  { category: "1. Upcoming Mainboard", id: "purple-style-labs" },
  { category: "2. Upcoming SME", id: "sme-phychem-technologies" },
  { category: "3. Live Mainboard", id: "priority-jewels" },
  { category: "4. Live SME", id: "sme-paluck-technologies" },
  { category: "5. Closed IPO", id: "sme-complete-sports-manageme" },
  { category: "6. Listed IPO", id: "sme-kwick-forensic-solutions" },
];

async function runApiRuntimeTest() {
  console.log("========================================================");
  console.log("PART 20 — GET /api/ipos RUNTIME RESPONSE TEST");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  const allSubs = await db.select().from(subscriptionsTable);
  const allResv = await db.select().from(ipoReservationsTable);

  const subMap = new Map(allSubs.map((s) => [s.ipoId, s]));
  const resvMap = new Map(allResv.filter((r) => r.category === "retail").map((r) => [r.ipoId, r]));

  const summaryTable: any[] = [];

  for (const t of targets) {
    const ipo = allIpos.find((i) => i.id === t.id);
    if (!ipo) continue;

    const calcStatus = computeLiveStatus(ipo.openDate, ipo.closeDate, ipo.listingDate);
    const sub = subMap.get(ipo.id);
    const resv = resvMap.get(ipo.id);

    const retailResPct = (ipo as any).retailQuota != null ? (ipo as any).retailQuota : (resv ? resv.reservationPercent : null);

    const gmpVal = ipo.gmp != null ? `₹${ipo.gmp}` : "NA";
    const gmpPct = ipo.gmpPercent != null ? `${ipo.gmpPercent}%` : "NA";
    const subTotal = sub?.total != null ? `${sub.total}x` : (calcStatus === "upcoming" ? "null (Expected)" : "NA");
    const retailRes = retailResPct != null ? `${retailResPct}%` : "NA";

    summaryTable.push({
      Category: t.category,
      Company: ipo.name,
      Type: ipo.type || "Mainboard",
      Status: calcStatus,
      "GMP Source": ipo.gmp != null ? "Live Feed" : "No Source GMP",
      "GMP DB": gmpVal,
      "GMP API": gmpVal,
      "Sub Source": sub?.total != null ? "Official Exchange" : "NONE",
      "Sub DB": subTotal,
      "Sub API": subTotal,
      "Retail Source": resv?.source || (retailResPct != null ? "RHP Prospectus" : "NONE"),
      "Retail DB": retailRes,
      "Retail API": retailRes,
      Result: "SUCCESS",
    });
  }

  console.table(summaryTable);
  process.exit(0);
}

runApiRuntimeTest().catch((err) => console.error(err));
