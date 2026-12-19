import "../loadEnv";
import { retryFetch } from "../lib/retryFetch";
import * as cheerio from "cheerio";

async function checkUpcoming() {
  const res = await retryFetch("https://ipowatch.in/upcoming-ipo/", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    },
  });
  const html = await res.text();
  const $ = cheerio.load(html);
  $("table").each((i, table) => {
    const headers: string[] = [];
    $(table).find("th").each((_, th) => headers.push($(th).text().trim()));
    console.log(`Table ${i} headers:`, headers);
    const sample: string[] = [];
    $(table).find("tr:nth-child(2) td").each((_, td) => sample.push($(td).text().trim()));
    console.log(`Table ${i} sample row:`, sample);
  });
  process.exit(0);
}

checkUpcoming();
