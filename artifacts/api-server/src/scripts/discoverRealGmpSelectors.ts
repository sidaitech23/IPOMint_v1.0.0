import "../loadEnv";
import * as cheerio from "cheerio";

async function discoverRealGmpSelectors() {
  console.log("========================================================");
  console.log("DISCOVERING REAL HTML SELECTORS & JSON DATA STRUCTURES");
  console.log("========================================================\n");

  // 1. Inspect IPOWatch HTML structure
  try {
    const res = await fetch("https://www.ipowatch.in/ipo-gmp-top-listed-ipo-gmp/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);

      console.log("--- IPOWatch Elements with Text 'GMP' ---");
      $(":contains('GMP')").slice(0, 15).each((i, el) => {
        const tag = el.tagName;
        const className = $(el).attr("class") || "";
        const text = $(el).text().trim().replace(/\s+/g, " ");
        if (text.length > 5 && text.length < 150) {
          console.log(`[Tag: ${tag} | Class: ${className}] -> ${text}`);
        }
      });
    }
  } catch (err: any) {
    console.error("IPOWatch error:", err.message);
  }

  // 2. Inspect InvestorGain AJAX Endpoint
  console.log("\n--- Testing InvestorGain Data API / HTML links ---");
  try {
    const res = await fetch("https://www.investorgain.com/report/live-ipo-gmp/331/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const html = await res.text();
      const $ = cheerio.load(html);

      console.log("InvestorGain Script Tags containing 'ajax' or 'json' or 'data':");
      $("script").each((_, el) => {
        const scriptText = $(el).html() || "";
        if (scriptText.includes("ajax") || scriptText.includes("DataTable") || scriptText.includes("gmp")) {
          console.log(`Script snippet: ${scriptText.slice(0, 300)}...\n`);
        }
      });
    }
  } catch (err: any) {
    console.error("InvestorGain error:", err.message);
  }

  process.exit(0);
}

discoverRealGmpSelectors().catch(err => console.error(err));
