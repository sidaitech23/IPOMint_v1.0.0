import "../loadEnv";
import { db, iposTable, companiesTable } from "@workspace/db";
import { inArray } from "drizzle-orm";
import { getVerifiedYahooSymbol } from "../routes/ipos";
import { isNormalMarketHoursApproximation } from "../services/QuoteRefreshQueue";

const TARGET_IDS = [
  "amagi-media-labs",
  "acevector",
  "bls-polymers",
  "bombay-coated-and-specia",
  "m-k-sons-fine-jewels",
  "sme-star-imaging-path-lab",
  "sme-3b-films",
  "sme-arunaya-organics",
];

async function main() {
  console.log("================================================================================");
  console.log("   API PRESENTATION VERIFICATION FOR 8 TARGET RECORDS (MAINBOARD & SME)        ");
  console.log("================================================================================");

  console.log(`Normal Indian Market Hours (Approximation): ${isNormalMarketHoursApproximation()}\n`);

  const rows = await db.select().from(iposTable).where(inArray(iposTable.id, TARGET_IDS));
  const companies = await db.select().from(companiesTable);
  const compMap = new Map(companies.map((c) => [c.id, c]));

  for (const id of TARGET_IDS) {
    const row = rows.find((r) => r.id === id);
    if (!row) {
      console.log(`[${id}] Not found in DB`);
      continue;
    }
    const comp = row.companyId ? compMap.get(row.companyId) : null;
    const verifiedTicker = getVerifiedYahooSymbol(row);

    console.log(`[${row.id}]`);
    console.log(`  Name:             ${row.name}`);
    console.log(`  Segment:          ${row.type}`);
    console.log(`  Status:           ${row.status}`);
    console.log(`  Company ID:       ${row.companyId || "None"}`);
    console.log(`  Domain:           ${row.companyDomain || "None"} (Verified: ${comp?.domainVerified ?? false}, Confidence: ${comp?.domainConfidence ?? 0})`);
    console.log(`  Effective Logo:   ${row.logoUrl || "None"}`);
    console.log(`  Exchange:         ${row.exchange}`);
    console.log(`  Symbol:           ${row.symbol}`);
    console.log(`  Verified Ticker:  ${verifiedTicker || "None (Secondary market trading inactive or unverified)"}\n`);
  }
}

main().then(() => process.exit(0)).catch(console.error);
