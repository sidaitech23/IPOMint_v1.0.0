import "../loadEnv";
import { collectNseIpos } from "../collectors/nseCollector";

async function testNse() {
  console.log("=== TESTING OFFICIAL NSE IPO COLLECTOR ===");
  const ipos = await collectNseIpos();
  console.log(`Fetched ${ipos.length} IPOs directly from official NSE:`);
  console.table(ipos.map(i => ({
    id: i.id,
    name: i.name,
    symbol: i.symbol,
    type: i.type,
    priceBand: i.priceBand,
    openDate: i.openDate,
    closeDate: i.closeDate,
    status: i.status,
    totalSub: i.total
  })));
  process.exit(ipos.length > 0 ? 0 : 1);
}

testNse().catch(console.error);
