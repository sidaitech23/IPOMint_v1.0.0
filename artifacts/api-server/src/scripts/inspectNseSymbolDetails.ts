import "../loadEnv";

async function inspectNseSymbolDetails() {
  const nseHome = await fetch("https://www.nseindia.com", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    },
    signal: AbortSignal.timeout(8000),
  });
  const cookies = (nseHome.headers.get("set-cookie") ?? "").split(",").map(c => c.split(";")[0].trim()).filter(Boolean).join("; ");

  const res = await fetch("https://www.nseindia.com/api/ipo-detail?symbol=SMT", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "application/json, text/plain, */*",
      Referer: "https://www.nseindia.com/",
      Cookie: cookies,
    },
    signal: AbortSignal.timeout(8000),
  });

  const json = await res.json();
  console.log("Top-level keys in SMT detail:", Object.keys(json));
  for (const k of Object.keys(json)) {
    if (k.toLowerCase().includes("sub") || k.toLowerCase().includes("bid") || k.toLowerCase().includes("cat")) {
      console.log(`Key [${k}]:`, JSON.stringify(json[k]).slice(0, 200));
    }
  }

  process.exit(0);
}

inspectNseSymbolDetails().catch(console.error);
