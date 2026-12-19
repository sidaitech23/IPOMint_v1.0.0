import "../loadEnv";
import { retryFetch } from "../lib/retryFetch";
import * as cheerio from "cheerio";

async function findGmpLinks() {
  const res = await retryFetch("https://ipowatch.in/", {
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
    },
  });
  const html = await res.text();
  const $ = cheerio.load(html);
  const links: { text: string; href: string }[] = [];
  $("a").each((_, a) => {
    const text = $(a).text().trim();
    const href = $(a).attr("href") || "";
    if (href.toLowerCase().includes("gmp") || text.toLowerCase().includes("gmp")) {
      links.push({ text, href });
    }
  });
  console.log("Found GMP links:", links.slice(0, 10));
  process.exit(0);
}

findGmpLinks();
