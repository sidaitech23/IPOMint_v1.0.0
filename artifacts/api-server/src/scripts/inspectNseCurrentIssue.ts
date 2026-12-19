import "../loadEnv";

async function showFullNseCurrentIssue() {
  const nseHome = await fetch("https://www.nseindia.com", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(8000),
  });
  const cookies = (nseHome.headers.get("set-cookie") ?? "").split(",").map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");

  const res = await fetch("https://www.nseindia.com/api/ipo-current-issue", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "application/json, text/plain, */*",
      Referer: "https://www.nseindia.com/",
      Cookie: cookies,
    },
    signal: AbortSignal.timeout(8000),
  });
  const data = await res.json();
  console.log("Full NSE Current Issue Data:", JSON.stringify(data, null, 2));

  // Also test /api/ipo-detail?symbol=SMT
  const detRes = await fetch("https://www.nseindia.com/api/ipo-detail?symbol=SMT", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "application/json, text/plain, */*",
      Referer: "https://www.nseindia.com/",
      Cookie: cookies,
    },
    signal: AbortSignal.timeout(8000),
  });
  if (detRes.ok) {
    const detData = await detRes.json();
    console.log("Full NSE SMT Detail Data:", JSON.stringify(detData, null, 2));
  }

  process.exit(0);
}

showFullNseCurrentIssue().catch(console.error);
