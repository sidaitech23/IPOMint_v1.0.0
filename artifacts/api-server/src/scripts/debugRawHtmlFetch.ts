import "../loadEnv";
import * as cheerio from "cheerio";

async function debugRawHtmlFetch() {
  console.log("========================================================");
  console.log("DEBUGGING RAW HTML FETCH & CHEERIO DOM SELECTORS");
  console.log("========================================================\n");

  // 1. InvestorGain
  console.log("Fetching InvestorGain...");
  try {
    const res = await fetch("https://www.investorgain.com/report/live-ipo-gmp/331/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });

    console.log(`InvestorGain HTTP Status: ${res.status}`);
    console.log(`InvestorGain Content-Type: ${res.headers.get("content-type")}`);
    const html = await res.text();
    console.log(`InvestorGain Response HTML Length: ${html.length}`);

    const $ = cheerio.load(html);
    console.log(`Total <tr> tags found: ${$("tr").length}`);
    console.log(`Total <table> tags found: ${$("table").length}`);

    $("tr").slice(0, 10).each((i, row) => {
      const text = $(row).text().trim().replace(/\s+/g, " ");
      console.log(`  TR ${i}: ${text.slice(0, 100)}`);
    });
  } catch (err: any) {
    console.error("InvestorGain error:", err.message);
  }

  // 2. IPOWatch
  console.log("\nFetching IPOWatch...");
  try {
    const res = await fetch("https://www.ipowatch.in/ipo-gmp-top-listed-ipo-gmp/", {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8",
      },
      signal: AbortSignal.timeout(10000),
    });

    console.log(`IPOWatch HTTP Status: ${res.status}`);
    console.log(`IPOWatch Content-Type: ${res.headers.get("content-type")}`);
    const html = await res.text();
    console.log(`IPOWatch Response HTML Length: ${html.length}`);

    const $ = cheerio.load(html);
    console.log(`Total <tr> tags found: ${$("tr").length}`);
    console.log(`Total <table> tags found: ${$("table").length}`);

    $("tr").slice(0, 10).each((i, row) => {
      const text = $(row).text().trim().replace(/\s+/g, " ");
      console.log(`  TR ${i}: ${text.slice(0, 100)}`);
    });
  } catch (err: any) {
    console.error("IPOWatch error:", err.message);
  }

  process.exit(0);
}

debugRawHtmlFetch().catch(err => console.error(err));
