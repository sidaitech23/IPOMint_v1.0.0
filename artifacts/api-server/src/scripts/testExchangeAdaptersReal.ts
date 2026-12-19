import "../loadEnv";

async function testExchanges() {
  console.log("=== TESTING BSE AND NSE EXCHANGE ADAPTERS ===");

  // Test BSE
  console.log("\n1. Testing BSE API...");
  try {
    const bseUrl = "https://api.bseindia.com/BseIndiaAPI/api/IPOList/w?&status=upcoming";
    const bseRes = await fetch(bseUrl, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json, text/plain, */*",
        Referer: "https://www.bseindia.com/markets/publicissues/IPODetailes.aspx",
        Origin: "https://www.bseindia.com",
      },
      signal: AbortSignal.timeout(8000),
    });
    console.log("BSE status:", bseRes.status);
    if (bseRes.ok) {
      const bseText = await bseRes.text();
      console.log("BSE response snippet:", bseText.slice(0, 200));
    }
  } catch (err: any) {
    console.log("BSE failed with:", err.message);
  }

  // Test NSE
  console.log("\n2. Testing NSE Homepage & Cookies...");
  try {
    const nseHome = await fetch("https://www.nseindia.com", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(8000),
    });
    console.log("NSE Homepage status:", nseHome.status);
    const cookies = (nseHome.headers.get("set-cookie") ?? "").split(",").map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");
    console.log("NSE Cookies acquired:", cookies ? "YES" : "NO");

    // Test new NSE endpoints: /api/ipo-current-issue
    console.log("Testing /api/ipo-current-issue...");
    const curRes = await fetch("https://www.nseindia.com/api/ipo-current-issue", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json, text/plain, */*",
        Referer: "https://www.nseindia.com/",
        Cookie: cookies,
      },
      signal: AbortSignal.timeout(8000),
    });
    console.log("NSE /api/ipo-current-issue status:", curRes.status);
    if (curRes.ok) {
      const text = await curRes.text();
      console.log("NSE response snippet:", text.slice(0, 200));
    }

    // Test /api/allIpo
    console.log("Testing legacy /api/allIpo...");
    const allRes = await fetch("https://www.nseindia.com/api/allIpo", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json, text/plain, */*",
        Referer: "https://www.nseindia.com/",
        Cookie: cookies,
      },
      signal: AbortSignal.timeout(8000),
    });
    console.log("NSE /api/allIpo status:", allRes.status);
  } catch (err: any) {
    console.log("NSE failed with:", err.message);
  }

  process.exit(0);
}

testExchanges().catch(console.error);
