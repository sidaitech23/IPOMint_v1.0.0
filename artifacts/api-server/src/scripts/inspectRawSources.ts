import "../loadEnv";

async function inspectRawSources() {
  console.log("=== INSPECTING RAW SOURCE RESPONSES FOR PRIORITY JEWELS ===");

  // 1. Groww IPO API
  try {
    const res = await fetch("https://groww.in/v1/api/stocks_data/v1/ipo/all?page=0&size=50", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      }
    });
    if (res.ok) {
      const json = await res.json() as any;
      const ipos = json?.payload?.ipos || json?.ipos || [];
      console.log(`Groww Returned ${ipos.length} IPOs.`);
      for (const item of ipos) {
        if ((item.companyName || item.symbol || item.name || "").toLowerCase().includes("priority")) {
          console.log("GROWW MATCH FOR PRIORITY JEWELS:", JSON.stringify(item, null, 2));
        }
      }
    }
  } catch (e: any) {
    console.log("Groww fetch error:", e.message);
  }

  // 2. Chittorgarh Subscription Scraper
  try {
    const res = await fetch("https://www.chittorgarh.com/ipo/ipo_subscription.asp", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
      }
    });
    console.log("Chittorgarh subscription response status:", res.status);
  } catch (e: any) {
    console.log("Chittorgarh error:", e.message);
  }

  // 3. IPO Guru API / IPODetails API
  try {
    const apiKey = process.env.IPOGURU_API_KEY;
    console.log("IPOGURU_API_KEY configured?", apiKey ? "YES" : "NO");
    if (apiKey) {
      const res = await fetch(`https://api.ipoguru.com/v1/ipos?api_key=${apiKey}`);
      console.log("IPOGuru API response status:", res.status);
    }
  } catch (e: any) {
    console.log("IPOGuru error:", e.message);
  }

  process.exit(0);
}

inspectRawSources().catch(err => console.error(err));
