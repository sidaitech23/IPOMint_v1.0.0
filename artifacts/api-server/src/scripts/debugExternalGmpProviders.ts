import "../loadEnv";
import { InvestorGainGmpProvider } from "../providers/gmp/InvestorGainGmpProvider";
import { IpoWatchGmpProvider } from "../providers/gmp/IpoWatchGmpProvider";

async function debugExternalGmpProviders() {
  console.log("========================================================");
  console.log("PHASE 2 — REAL EXTERNAL GMP PROVIDERS EXECUTION");
  console.log("========================================================\n");

  const targetCompanies = [
    { id: "lumino-industries", name: "Lumino Industries", priceBandHigh: 82 },
    { id: "esds-software", name: "ESDS Software", priceBandHigh: 429 },
    { id: "priority-jewels", name: "Priority Jewels", priceBandHigh: 150 },
  ];

  for (const c of targetCompanies) {
    console.log(`================================================`);
    console.log(`IPO: ${c.name} (${c.id})`);
    console.log(`================================================`);

    // 1. InvestorGain Provider Debug
    console.log("[INVESTORGAIN PROVIDER DEBUG]");
    const igRes = await InvestorGainGmpProvider.fetchGmpForCompany(c.name, c.priceBandHigh);
    if (igRes) {
      console.log(`  Source Company: ${igRes.sourceCompanyName}`);
      console.log(`  Raw/Parsed GMP: ₹${igRes.gmp}`);
      console.log(`  GMP %: ${igRes.gmpPercent ?? "null"}%`);
      console.log(`  Confidence: ${igRes.confidence}`);
    } else {
      console.log("  Result: NO_MATCH_FOUND / SOURCE_EMPTY");
    }

    // 2. IPOWatch Provider Debug
    console.log("\n[IPOWATCH PROVIDER DEBUG]");
    const iwRes = await IpoWatchGmpProvider.fetchGmpForCompany(c.name, c.priceBandHigh);
    if (iwRes) {
      console.log(`  Source Company: ${iwRes.sourceCompanyName}`);
      console.log(`  Raw/Parsed GMP: ₹${iwRes.gmp}`);
      console.log(`  GMP %: ${iwRes.gmpPercent ?? "null"}%`);
      console.log(`  Confidence: ${iwRes.confidence}`);
    } else {
      console.log("  Result: NO_MATCH_FOUND / SOURCE_EMPTY");
    }

    console.log("\n");
  }

  process.exit(0);
}

debugExternalGmpProviders().catch(err => console.error(err));
