import "../loadEnv";
import { collectNseIpos } from "../collectors/nseCollector";
import { collectBseIpos } from "../collectors/bseCollector";
import { collectSubscriptions } from "../collectors/subscriptionCollector";

async function main() {
  console.log("=== TESTING OFFICIAL NSE COLLECTOR ===");
  try {
    const nseResults = await collectNseIpos();
    console.log(`NSE Collector returned ${nseResults.length} IPOs:`);
    for (const item of nseResults) {
      console.log(`- [${item.exchange} ${item.type}] ${item.name} (${item.symbol}): Price=${item.priceBand}, Lot=${item.lotSize}, Status=${item.status}, Open=${item.openDate}, Close=${item.closeDate}`);
    }
  } catch (err: any) {
    console.error("NSE Collector failed:", err.message);
  }

  console.log("\n=== TESTING OFFICIAL BSE COLLECTOR ===");
  try {
    const bseResults = await collectBseIpos();
    console.log(`BSE Collector returned ${bseResults.length} IPOs:`);
    for (const item of bseResults) {
      console.log(`- [${item.exchange} ${item.type}] ${item.name} (${item.symbol}): Price=${item.priceBand}, Lot=${item.lotSize}, Status=${item.status}`);
    }
  } catch (err: any) {
    console.error("BSE Collector failed:", err.message);
  }

  console.log("\n=== TESTING OFFICIAL SUBSCRIPTION COLLECTOR ===");
  try {
    const subs = await collectSubscriptions();
    console.log(`Subscription collector returned ${subs.length} records:`);
    for (const s of subs) {
      console.log(`- ${s.symbol} (${s.source}): Retail=${s.retail}x, QIB=${s.qib}x, NII=${s.nii}x, Total=${s.total}x`);
    }
  } catch (err: any) {
    console.error("Subscription Collector failed:", err.message);
  }
}

main().then(() => process.exit(0)).catch(e => {
  console.error(e);
  process.exit(1);
});
