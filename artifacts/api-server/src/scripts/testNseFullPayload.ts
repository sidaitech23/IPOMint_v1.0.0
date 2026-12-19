import "../loadEnv";

async function testNse() {
  const nseHome = await fetch("https://www.nseindia.com", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(8000),
  });
  const cookies = (nseHome.headers.get("set-cookie") ?? "").split(",").map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");

  const endpoints = [
    "https://www.nseindia.com/api/ipo-current-issue",
    "https://www.nseindia.com/api/ipo-upcoming-issues",
    "https://www.nseindia.com/api/all-upcoming-issues-ipo",
    "https://www.nseindia.com/api/ipo-detail?symbol=SAHAJ"
  ];

  for (const url of endpoints) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "application/json, text/plain, */*",
          Referer: "https://www.nseindia.com/",
          Cookie: cookies,
        },
        signal: AbortSignal.timeout(8000),
      });
      console.log(`URL: ${url} -> Status: ${res.status}`);
      if (res.ok) {
        const data = await res.json();
        console.log("Data snippet:", JSON.stringify(data).slice(0, 300));
      }
    } catch (e: any) {
      console.log(`URL: ${url} -> Error: ${e.message}`);
    }
  }

  process.exit(0);
}

testNse().catch(console.error);
