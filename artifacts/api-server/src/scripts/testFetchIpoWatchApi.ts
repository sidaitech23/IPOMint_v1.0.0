import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { retryFetch } from "../lib/retryFetch";

const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Referer": "https://ipowatch.in/",
};

async function testFetch() {
  console.log("Fetching active GetIpoListing...");
  try {
    const res = await retryFetch("https://ipowatch.in/api/ipo/GetIpoListing", {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    console.log("GetIpoListing status:", res.status);
    const json = await res.json() as any;
    const items = json.data || json.result || [];
    console.log("GetIpoListing items count:", items.length);
    for (const item of items) {
      if (item.logo) {
        console.log("Active item:", item.name, "-> Logo:", item.logo);
      }
    }
  } catch (err: any) {
    console.error("GetIpoListing error:", err.message);
  }

  console.log("\nFetching month 08/2026 from user screenshot...");
  try {
    const res = await retryFetch("https://ipowatch.in/api/ipo/GetAllIpoListing/08/2026/", {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(10000),
    });
    console.log("GetAllIpoListing 08/2026 status:", res.status);
    const json = await res.json() as any;
    const items = json.result || json.data || [];
    console.log("08/2026 items count:", items.length);
    for (const item of items.slice(0, 5)) {
      console.log("08/2026 item:", item.name, "-> Logo:", item.logo);
    }
  } catch (err: any) {
    console.error("08/2026 error:", err.message);
  }
}

testFetch().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });

