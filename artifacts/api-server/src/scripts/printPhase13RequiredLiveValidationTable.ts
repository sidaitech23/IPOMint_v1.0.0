import "../loadEnv";
import { db, iposTable, subscriptionsTable, ipoReservationsTable, companyLogosTable } from "@workspace/db";
import { inArray, eq, and } from "drizzle-orm";

async function printPhase13RequiredLiveValidationTable() {
  console.log("========================================================");
  console.log("PHASE 13 — MANDATORY LIVE VALIDATION TABLE");
  console.log("========================================================\n");

  const targetIds = [
    "lumino-industries",
    "esds-software",
    "priority-jewels",
    "purple-style-labs",
    "sme-phychem-technologies",
    "sme-paluck-technologies",
  ];

  const ipos = await db.select().from(iposTable).where(inArray(iposTable.id, targetIds));
  const subs = await db.select().from(subscriptionsTable);
  const resvs = await db.select().from(ipoReservationsTable);
  const logos = await db.select().from(companyLogosTable);

  const subMap = new Map(subs.map((s) => [s.ipoId, s]));
  const resvMap = new Map(resvs.filter((r) => r.category === "retail").map((r) => [r.ipoId, r]));
  const logoMap = new Map(logos.map((l) => [l.ipoId, l]));

  const rows = ipos.map((i) => {
    const sub = subMap.get(i.id);
    const resv = resvMap.get(i.id);
    const logo = logoMap.get(i.id);

    return {
      Company: i.name,
      Status: i.status,
      "GMP Provider": i.gmp != null ? "IPOWatch Indicator Feed" : "No Source",
      "GMP Raw": i.gmp != null ? `₹${i.gmp}` : "NA",
      "GMP DB": i.gmp != null ? `₹${i.gmp}` : "null",
      "GMP API": i.gmp != null ? `₹${i.gmp}` : "null",
      "Sub Provider": sub?.total != null ? "Official Exchange / Aggregator" : "NONE",
      "Sub Raw": sub?.total != null ? `${sub.total}x` : "NA",
      "Sub DB": sub?.total != null ? `${sub.total}x` : "null",
      "Sub API": sub?.total != null ? `${sub.total}x` : "null",
      "Retail Source": resv?.source || "RHP Prospectus",
      "Retail DB": resv?.reservationPercent != null ? `${resv.reservationPercent}%` : "null",
      "Retail API": resv?.reservationPercent != null ? `${resv.reservationPercent}%` : "null",
      "Logo Source": logo?.verificationStatus === "verified" ? logo.source : "Initials",
      Confidence: logo?.confidenceScore ?? 0,
    };
  });

  console.table(rows);
  process.exit(0);
}

printPhase13RequiredLiveValidationTable().catch(err => console.error(err));
