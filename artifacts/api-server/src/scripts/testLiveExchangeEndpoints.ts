import "../loadEnv";
import { db, iposTable } from "@workspace/db";
import { eq, or, ilike } from "drizzle-orm";

interface TargetIpo {
  id: string;
  name: string;
  symbol: string;
  type: string;
}

const targetCompanyNames = ["lumino", "esds", "priority"];

async function runExchangeEndpointProbe() {
  console.log("========================================================");
  console.log("PHASE 3 — LIVE NSE & BSE EXCHANGE HTTP ENDPOINT PROBE");
  console.log("========================================================\n");

  const allIpos = await db.select().from(iposTable);
  const liveTargets: TargetIpo[] = [];

  for (const name of targetCompanyNames) {
    const matched = allIpos.find((i) => i.name.toLowerCase().includes(name) || i.id.toLowerCase().includes(name));
    if (matched) {
      liveTargets.push({
        id: matched.id,
        name: matched.name,
        symbol: matched.symbol || matched.id.toUpperCase(),
        type: matched.type || "Mainboard",
      });
    }
  }

  console.log(`Auditing Exchange Requests for ${liveTargets.length} Current Live IPO Targets:\n`);

  for (const target of liveTargets) {
    console.log(`--------------------------------------------------------`);
    console.log(`TARGET: ${target.name} (Symbol: ${target.symbol} | ID: ${target.id})`);
    console.log(`--------------------------------------------------------`);

    // 1. Probe NSE Live Subscription Endpoint
    const nseUrl = `https://www.nseindia.com/api/ipo-detail?symbol=${encodeURIComponent(target.symbol)}`;
    console.log(`[NSE ENDPOINT REQUEST]: ${nseUrl}`);
    try {
      // Step A: Initialize Session Cookies
      const sessionRes = await fetch("https://www.nseindia.com", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
        signal: AbortSignal.timeout(5000),
      });

      const cookies = sessionRes.headers.getSetCookie ? sessionRes.headers.getSetCookie().join("; ") : (sessionRes.headers.get("set-cookie") || "");

      const nseRes = await fetch(nseUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*",
          "Referer": "https://www.nseindia.com/market-data/all-upcoming-issues-ipo",
          "Cookie": cookies,
        },
        signal: AbortSignal.timeout(5000),
      });

      console.log(`  HTTP Status: ${nseRes.status} ${nseRes.statusText}`);
      console.log(`  Content-Type: ${nseRes.headers.get("content-type") || "unknown"}`);
      const text = await nseRes.text();
      const isJson = (nseRes.headers.get("content-type") || "").includes("application/json") || text.trim().startsWith("{") || text.trim().startsWith("[");
      console.log(`  Response Type: ${isJson ? "JSON" : "HTML / Non-JSON"}`);
      console.log(`  Payload Preview (first 150 chars): ${text.slice(0, 150).replace(/\s+/g, " ")}`);

      if (nseRes.ok && isJson) {
        try {
          const data = JSON.parse(text);
          console.log(`  NSE Parsed Data Keys:`, Object.keys(data));
        } catch {
          console.log(`  NSE JSON parse error.`);
        }
      }
    } catch (err: any) {
      console.log(`  NSE Request Error: ${err.message}`);
    }

    // 2. Probe BSE Live Subscription Endpoint
    const bseUrl = `https://api.bseindia.com/BseIndiaAPI/api/IPOStatus/w?scripcode=&symbol=${encodeURIComponent(target.symbol)}`;
    console.log(`\n[BSE ENDPOINT REQUEST]: ${bseUrl}`);
    try {
      const bseRes = await fetch(bseUrl, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*",
          "Origin": "https://www.bseindia.com",
          "Referer": "https://www.bseindia.com/",
        },
        signal: AbortSignal.timeout(5000),
      });

      console.log(`  HTTP Status: ${bseRes.status} ${bseRes.statusText}`);
      console.log(`  Content-Type: ${bseRes.headers.get("content-type") || "unknown"}`);
      const bseText = await bseRes.text();
      const isJson = (bseRes.headers.get("content-type") || "").includes("application/json") || bseText.trim().startsWith("{") || bseText.trim().startsWith("[");
      console.log(`  Response Type: ${isJson ? "JSON" : "HTML / Non-JSON"}`);
      console.log(`  Payload Preview (first 150 chars): ${bseText.slice(0, 150).replace(/\s+/g, " ")}`);
    } catch (err: any) {
      console.log(`  BSE Request Error: ${err.message}`);
    }

    console.log("\n");
  }

  process.exit(0);
}

runExchangeEndpointProbe().catch((err) => console.error(err));
