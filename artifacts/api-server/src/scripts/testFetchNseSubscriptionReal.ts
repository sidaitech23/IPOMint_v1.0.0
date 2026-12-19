import "../loadEnv";
import { collectSubscriptionForIpo } from "../collectors/subscriptionCollector";

async function testSub() {
  console.log("=== TESTING OFFICIAL SUBSCRIPTION COLLECTOR ===");
  const testIpo = {
    id: "sahajanand-medical",
    name: "Sahajanand Medical Technologies Limited",
    symbol: "SMT",
    status: "live",
    openDate: "15 Oct 2026",
    closeDate: "19 Oct 2026",
  };

  const result = await collectSubscriptionForIpo(testIpo);
  console.log("Subscription Collection Result for Sahajanand Medical (SMT):");
  console.log(JSON.stringify(result, null, 2));

  if (result && result.total !== null) {
    console.log("[PASS] Subscription collected successfully from official source:", result.source);
    process.exit(0);
  } else {
    console.error("[FAIL] Subscription collection returned null or empty");
    process.exit(1);
  }
}

testSub().catch(console.error);
