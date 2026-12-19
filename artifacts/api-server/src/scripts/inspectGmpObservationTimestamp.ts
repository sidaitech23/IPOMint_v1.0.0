import "../loadEnv";
import * as cheerio from "cheerio";

async function main() {
  const url = "https://ipowatch.in/ipo-grey-market-premium-latest-ipo-gmp/";
  const res = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(10000),
  });

  const html = await res.text();
  const $ = cheerio.load(html);

  const dates: string[] = [];
  $("time, .entry-date, .updated, meta[property*='date'], meta[property*='time']").each((_, el) => {
    dates.push($(el).attr("datetime") || $(el).attr("content") || $(el).text().trim());
  });
  console.log("Found time / metadata elements:", dates);

  // Search text for "Last updated"
  const bodyText = $("body").text();
  const updateMatches = bodyText.match(/(?:last\s*updated?|updated\s*on|as\s*on)\s*[:=\-]?\s*([^\n\r.]+)/gi);
  console.log("Found update text snippets:", updateMatches?.slice(0, 5));
}

main().then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
