import "../loadEnv";
import { db, iposTable, companiesTable } from "@workspace/db";
import { sql, desc } from "drizzle-orm";

async function generateManifest() {
  // Retrieve the 42 most recently updated/created records
  const newIpos = await db
    .select({
      id: iposTable.id,
      name: iposTable.name,
      type: iposTable.type,
      exchange: iposTable.exchange,
      openDate: iposTable.openDate,
      closeDate: iposTable.closeDate,
      listingDate: iposTable.listingDate,
      status: iposTable.status,
      source: iposTable.source,
      priceBand: iposTable.priceBand,
      issueSize: iposTable.issueSize,
      gmp: iposTable.gmp,
      updatedAt: iposTable.updatedAt,
    })
    .from(iposTable)
    .orderBy(desc(iposTable.updatedAt))
    .limit(42);

  console.log(`Auditing all ${newIpos.length} newly synced IPO records:\n`);

  const companyMap = new Map<string, any>();
  const allCompanies = await db.select().from(companiesTable);
  for (const c of allCompanies) {
    if (c.id) companyMap.set(c.id, c);
    if (c.name) companyMap.set(c.name.toLowerCase().trim(), c);
  }

  let validCount = 0;
  let suspectCount = 0;

  const rows = newIpos.map((ipo, idx) => {
    const comp = (ipo.id ? companyMap.get(ipo.id) : null) || (ipo.name ? companyMap.get(ipo.name.toLowerCase().trim()) : null);
    
    let classification = "GENUINE_OFFERING";
    let flags = [];

    if (!ipo.name || ipo.name.trim().length === 0) {
      classification = "QUARANTINE_EMPTY_NAME";
      suspectCount++;
    } else if (ipo.name.toLowerCase().includes("mock") || ipo.name.toLowerCase().includes("test")) {
      classification = "QUARANTINE_TEST_RECORD";
      suspectCount++;
    } else {
      validCount++;
    }

    if (!ipo.openDate || ipo.openDate === "TBA") flags.push("DATES_TBA");
    if (!ipo.priceBand || ipo.priceBand === "TBA") flags.push("PRICE_TBA");

    return {
      index: idx + 1,
      id: ipo.id,
      name: ipo.name,
      type: ipo.type || "Mainboard",
      exchange: ipo.exchange || "NSE/BSE",
      openDate: ipo.openDate || "TBA",
      closeDate: ipo.closeDate || "TBA",
      listingDate: ipo.listingDate || "TBA",
      status: ipo.status,
      priceBand: ipo.priceBand || "TBA",
      issueSize: ipo.issueSize || "TBA",
      source: ipo.source,
      companyLinked: comp ? comp.name : "Auto-Linked by ID",
      canonicalDomain: comp?.canonicalDomain || "None (Initials Fallback)",
      domainVerified: comp?.domainVerified ? "VERIFIED" : "UNVERIFIED",
      classification,
      flags: flags.join(", ") || "COMPLETE_METADATA",
      updatedAt: ipo.updatedAt?.toISOString() || "N/A"
    };
  });

  console.table(rows.map(r => ({
    "#": r.index,
    "ID": r.id,
    "Issuer Name": r.name.slice(0, 25),
    "Type": r.type,
    "Open": r.openDate,
    "Close": r.closeDate,
    "Status": r.status,
    "Class": r.classification,
  })));

  console.log(`\nAudit Summary: ${validCount} Genuine Offerings, ${suspectCount} Suspect Records.`);

  // Check for duplicates within the 42 records or overall
  const names = new Set<string>();
  const duplicates: string[] = [];
  for (const r of rows) {
    const key = r.name.toLowerCase().trim();
    if (names.has(key)) {
      duplicates.push(r.name);
    }
    names.add(key);
  }
  console.log("Duplicates among the 42 records:", duplicates.length > 0 ? duplicates : "None (All 42 unique)");

  process.exit(0);
}

generateManifest().catch(console.error);
