import "../loadEnv";
import { fetchBseSubscription, fetchNseSubscription, fetchAggregatorSubscription } from "../collectors/subscriptionCollector";

async function testShellz() {
  console.log("Testing BSE collector for Shellz India:");
  const bseRes = await fetchBseSubscription("sme-shellz-india");
  console.log("BSE result:", bseRes);

  console.log("\nTesting Aggregator for Shellz India:");
  const aggRes = await fetchAggregatorSubscription("Shellz India");
  console.log("Aggregator result:", aggRes);
}

testShellz().catch(console.error);
