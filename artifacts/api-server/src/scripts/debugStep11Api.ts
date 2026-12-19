import "../loadEnv";
import { db } from "@workspace/db";
import { iposTable, subscriptionsTable, listingsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { computeLiveStatus } from "../lib/ipoDateUtils";

async function debugStep7Api() {
  const selectedId = "purple-style-labs";

  console.log("========================================================");
  console.log("STEP 7 — API CHECK (GET /api/ipos Output for Purple Style Labs)");
  console.log("========================================================");

  const [row] = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      symbol: iposTable.symbol,
      type: iposTable.type,
      exchange: iposTable.exchange,
      priceBand: iposTable.priceBand,
      lotSize: iposTable.lotSize,
      issueSize: iposTable.issueSize,
      openDate: iposTable.openDate,
      closeDate: iposTable.closeDate,
      allotmentDate: iposTable.allotmentDate,
      listingDate: iposTable.listingDate,
      status: iposTable.status,
      storedGmp: iposTable.gmp,
      storedGmpPercent: iposTable.gmpPercent,
      updatedAt: iposTable.updatedAt,
      subscriptionUpdatedAt: subscriptionsTable.updatedAt,
      retail: subscriptionsTable.retail,
      qib: subscriptionsTable.qib,
      nii: subscriptionsTable.nii,
      employee: subscriptionsTable.employee,
      total: subscriptionsTable.total,
    })
    .from(iposTable)
    .leftJoin(subscriptionsTable, eq(iposTable.id, subscriptionsTable.ipoId))
    .where(eq(iposTable.id, selectedId));

  if (!row) {
    console.error("No DB record found for Purple Style Labs!");
    process.exit(1);
  }

  const computedStatus = computeLiveStatus(row.openDate, row.closeDate, row.listingDate);

  const apiResponse = {
    id: row.id,
    name: row.name,
    symbol: row.symbol ?? row.id.toUpperCase().slice(0, 8),
    type: row.type ?? "Mainboard",
    exchange: row.exchange ?? "NSE",
    status: computedStatus,
    openDate: row.openDate,
    closeDate: row.closeDate,

    gmp: row.storedGmp != null ? {
      value: Number(row.storedGmp),
      percent: row.storedGmpPercent != null ? Number(row.storedGmpPercent) : null,
    } : null,

    subscription: computedStatus === "upcoming" ? null : (
      (row.total != null || row.retail != null || row.qib != null) ? {
        retail: row.retail != null ? Number(row.retail) : null,
        qib: row.qib != null ? Number(row.qib) : null,
        nii: row.nii != null ? Number(row.nii) : null,
        employee: row.employee != null ? Number(row.employee) : null,
        total: row.total != null ? Number(row.total) : null,
      } : null
    ),
  };

  console.log(JSON.stringify(apiResponse, null, 2));
  process.exit(0);
}

debugStep7Api().catch(err => console.error(err));
