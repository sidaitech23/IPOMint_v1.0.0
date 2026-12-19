import "../loadEnv";

async function testBse() {
  console.log("=== TESTING BSE ENDPOINTS ===");
  const urls = [
    "https://api.bseindia.com/BseIndiaAPI/api/IPOList/w?&status=C",
    "https://api.bseindia.com/BseIndiaAPI/api/IPOList/w?&status=U",
    "https://api.bseindia.com/BseIndiaAPI/api/IPOList/w?&status=current",
    "https://api.bseindia.com/BseIndiaAPI/api/IpoSub/w?scripcode=544100",
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "application/json, text/plain, */*",
          Referer: "https://www.bseindia.com/",
          Origin: "https://www.bseindia.com",
        },
        signal: AbortSignal.timeout(6000),
      });
      console.log(`URL: ${url} -> Status: ${res.status}`);
      const text = await res.text();
      console.log("Snippet:", text.slice(0, 150));
    } catch (e: any) {
      console.log(`URL: ${url} -> Error: ${e.message}`);
    }
  }

  process.exit(0);
}

testBse().catch(console.error);
