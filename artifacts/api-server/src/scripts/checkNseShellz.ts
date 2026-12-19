import "../loadEnv";
import { fetchNseSubscription } from "../collectors/subscriptionCollector";

async function checkNseShellz() {
  const res = await fetchNseSubscription("sme-shellz-india");
  console.log("NSE for sme-shellz-india:", res);
}

checkNseShellz().catch(console.error);
