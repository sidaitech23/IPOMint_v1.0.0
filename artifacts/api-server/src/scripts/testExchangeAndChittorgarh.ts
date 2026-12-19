import "../loadEnv";
import { collectNseIpos } from "../collectors/nseCollector";
import { collectBseIpos } from "../collectors/bseCollector";
import { collectChittorgarhIpos } from "../collectors/chittorgarhCollector";

async function testAll() {
  console.log("=== TESTING EXCHANGE & CHITTORGARH COLLECTORS ===\n");

  console.log("1. Testing collectNseIpos():");
  const t0 = Date.now();
  try {
    const nse = await collectNseIpos();
    console.log(`   NSE result: ${nse.length} items in ${Date.now() - t0}ms`);
    if (nse.length > 0) console.log("   Sample:", nse[0]);
  } catch (err: any) {
    console.log("   NSE error:", err.message);
  }

  console.log("\n2. Testing collectBseIpos():");
  const t1 = Date.now();
  try {
    const bse = await collectBseIpos();
    console.log(`   BSE result: ${bse.length} items in ${Date.now() - t1}ms`);
    if (bse.length > 0) console.log("   Sample:", bse[0]);
  } catch (err: any) {
    console.log("   BSE error:", err.message);
  }

  console.log("\n3. Testing collectChittorgarhIpos():");
  const t2 = Date.now();
  try {
    const chit = await collectChittorgarhIpos();
    console.log(`   Chittorgarh result: ${chit.length} items in ${Date.now() - t2}ms`);
    if (chit.length > 0) console.log("   Sample:", chit[0]);
  } catch (err: any) {
    console.log("   Chittorgarh error:", err.message);
  }

  process.exit(0);
}

testAll().catch(e => { console.error(e); process.exit(1); });
