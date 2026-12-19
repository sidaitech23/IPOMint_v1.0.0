import "../loadEnv";
import * as cheerio from "cheerio";
import { normalizeGmpValue } from "../collectors/gmpCollector";

async function testNextJsGmpParser() {
  console.log("========================================================");
  console.log("TESTING NEXT.JS FLIGHT PAYLOAD PARSER FOR INVESTORGAIN");
  console.log("========================================================\n");

  const res = await fetch("https://www.investorgain.com/report/live-ipo-gmp/331/", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    console.log("InvestorGain fetch failed:", res.status);
    process.exit(1);
  }

  const html = await res.text();
  const $ = cheerio.load(html);

  let gmpEntries: { company: string; gmp: number; rawGmp: string; priceBand: string }[] = [];

  $("script").each((_, el) => {
    const text = $(el).html() || "";
    if (text.includes("resultData") && text.includes("reportInfo")) {
      // Find JSON object matching resultData
      const match = text.match(/"resultData":\s*({.+?}),"clientIp"/s) || text.match(/"resultData":\s*({.+?})},"\/_next/s) || text.match(/"resultData":\s*({.+?})\}/s);
      if (match) {
        try {
          const jsonStr = match[1];
          // Parse loose JSON
          const dataMatch = text.match(/"name":"([^"]+)".*?"gmp":(\d+)/g);
          console.log(`Found JSON snippet length ${jsonStr.length}`);
        } catch (e: any) {
          console.log("Parse err:", e.message);
        }
      }

      // Regex search across script tag for raw company entries
      const regex = /"name":"([^"]+)".*?"gmp":(-?\d+|"[^"]+")/g;
      let m;
      while ((m = regex.exec(text)) !== null) {
        const company = m[1].replace(/\\"/g, '"');
        const rawGmp = String(m[2]);
        const normGmp = normalizeGmpValue(rawGmp);
        if (normGmp != null) {
          gmpEntries.push({ company, gmp: normGmp, rawGmp, priceBand: "" });
        }
      }
    }
  });

  console.log(`Parsed ${gmpEntries.length} GMP entries from Next.js payload!\n`);
  if (gmpEntries.length > 0) {
    console.log("Top 15 Parsed Entries:");
    console.table(gmpEntries.slice(0, 15));
  }

  process.exit(0);
}

testNextJsGmpParser().catch(err => console.error(err));
