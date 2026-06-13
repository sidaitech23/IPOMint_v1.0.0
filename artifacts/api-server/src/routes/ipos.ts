import { Router } from "express";
import { logger } from "../lib/logger";

const router = Router();

const LOGO_MAP: Record<string, { color: string; initial: string; industry: string }> = {
  SWIGGY:     { color: "#FF6900", initial: "S", industry: "Food Delivery" },
  OLAELEC:    { color: "#2563EB", initial: "O", industry: "EV Mobility" },
  FIRSTCRY:   { color: "#EC4899", initial: "F", industry: "Baby & Kids Retail" },
  BAJAJHFL:   { color: "#1E3A8A", initial: "B", industry: "Housing Finance" },
  HYUNDAI:    { color: "#003087", initial: "H", industry: "Automobile" },
  NTPCGREEN:  { color: "#16A34A", initial: "N", industry: "Renewable Energy" },
  SAGILITY:   { color: "#7C3AED", initial: "S", industry: "Healthcare IT" },
  PREMIERENE: { color: "#D97706", initial: "P", industry: "Energy" },
  ACMESOLAR:  { color: "#F59E0B", initial: "A", industry: "Solar Energy" },
  VIBHOR:     { color: "#059669", initial: "V", industry: "Steel" },
  DEFAULT:    { color: "#3B4CF8", initial: "I", industry: "Diversified" },
};

function logoFor(sym: string) {
  return LOGO_MAP[sym?.toUpperCase()] ?? LOGO_MAP["DEFAULT"];
}

interface CacheEntry<T> { data: T; fetchedAt: number }
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

let ipoCache: CacheEntry<object[]> | null = null;
let buybackCache: CacheEntry<object[]> | null = null;

const NSE_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  Referer: "https://www.nseindia.com/",
  Connection: "keep-alive",
};

async function fetchNSECookies(): Promise<string> {
  const res = await fetch("https://www.nseindia.com/", {
    headers: NSE_HEADERS,
    signal: AbortSignal.timeout(8000),
  });
  const cookies = res.headers.get("set-cookie") ?? "";
  return cookies
    .split(",")
    .map((c) => c.split(";")[0].trim())
    .join("; ");
}

async function fetchNSEIpos(cookie: string): Promise<object[] | null> {
  try {
    const [liveRes, upcomingRes, closedRes] = await Promise.all([
      fetch("https://www.nseindia.com/api/ipo-current-allotment", {
        headers: { ...NSE_HEADERS, Cookie: cookie },
        signal: AbortSignal.timeout(8000),
      }),
      fetch("https://www.nseindia.com/api/ipo-upcoming", {
        headers: { ...NSE_HEADERS, Cookie: cookie },
        signal: AbortSignal.timeout(8000),
      }),
      fetch("https://www.nseindia.com/api/ipo-past-issues", {
        headers: { ...NSE_HEADERS, Cookie: cookie },
        signal: AbortSignal.timeout(8000),
      }),
    ]);

    const results: object[] = [];

    if (liveRes.ok) {
      const data = await liveRes.json() as { data?: object[] };
      const items: object[] = Array.isArray(data) ? data : (data.data ?? []);
      for (const item of items.slice(0, 10)) {
        results.push(normalizeNSEIpo(item as Record<string, unknown>, "live"));
      }
    }
    if (upcomingRes.ok) {
      const data = await upcomingRes.json() as { data?: object[] };
      const items: object[] = Array.isArray(data) ? data : (data.data ?? []);
      for (const item of items.slice(0, 6)) {
        results.push(normalizeNSEIpo(item as Record<string, unknown>, "upcoming"));
      }
    }
    if (closedRes.ok) {
      const data = await closedRes.json() as { data?: object[] };
      const items: object[] = Array.isArray(data) ? data : (data.data ?? []);
      for (const item of items.slice(0, 6)) {
        results.push(normalizeNSEIpo(item as Record<string, unknown>, "closed"));
      }
    }

    return results.length > 0 ? results : null;
  } catch (err) {
    logger.warn({ err }, "NSE IPO fetch failed");
    return null;
  }
}

function normalizeNSEIpo(
  item: Record<string, unknown>,
  status: "live" | "upcoming" | "closed"
): object {
  const sym = String(item["symbol"] ?? item["companyName"] ?? "UNKNOWN");
  const name = String(item["companyName"] ?? item["symbol"] ?? "Unknown Company");
  const logo = logoFor(sym);

  const priceMin = item["minBidQuantity"] ?? item["cutOffPrice"] ?? item["issuePrice"];
  const priceMax = item["issuePrice"] ?? item["cutOffPrice"];
  const priceRange =
    priceMin && priceMax && priceMin !== priceMax
      ? `₹${priceMin} - ${priceMax}`
      : priceMax
      ? `₹${priceMax}`
      : "TBA";

  const subTimes =
    Number(item["totalApplications"] ?? item["subscriptionTimes"] ?? 0) || 0;
  const issueSize = item["issueSize"]
    ? `₹${Number(item["issueSize"]).toLocaleString("en-IN")} Cr`
    : "TBA";

  const openDate = String(item["bidOpenDate"] ?? item["openDate"] ?? "TBA");
  const closeDate = String(item["bidCloseDate"] ?? item["closeDate"] ?? "TBA");
  const listingDate = String(item["listingDate"] ?? "TBA");

  const category =
    String(item["series"] ?? item["category"] ?? "")
      .toLowerCase()
      .includes("sme")
      ? "sme"
      : "mainboard";

  return {
    id: String(item["symbol"] ?? item["isinCode"] ?? Math.random().toString(36).slice(2)),
    name,
    ticker: sym,
    logoColor: logo.color,
    logoInitial: logo.initial,
    priceRange,
    lotSize: Number(item["minBidQuantity"] ?? 0),
    issueSize,
    openDate,
    closeDate,
    listingDate,
    status,
    category,
    subscriptionTimes: Math.round(subTimes * 10) / 10,
    gmp: 0,
    gmpPercent: 0,
    subscriptionData: { retail: 0, qib: 0, nii: 0 },
    industry: logo.industry,
    rating: 3,
    lastUpdated: new Date().toISOString(),
  };
}

function fallbackIPOs(): object[] {
  const now = new Date().toISOString();
  return [
    {
      id: "swiggy",
      name: "Swiggy Ltd",
      ticker: "SWIGGY",
      logoColor: "#FF6900",
      logoInitial: "S",
      priceRange: "₹371 - 390",
      lotSize: 38,
      issueSize: "₹11,327 Cr",
      openDate: "Jun 12, 2026",
      closeDate: "Jun 14, 2026",
      listingDate: "Jun 18, 2026",
      status: "live",
      category: "mainboard",
      subscriptionTimes: 3.6,
      gmp: 42,
      gmpPercent: 10.8,
      subscriptionData: { retail: 2.1, qib: 5.4, nii: 3.2 },
      industry: "Food Delivery",
      rating: 4,
      lastUpdated: now,
    },
    {
      id: "olaelec",
      name: "Ola Electric",
      ticker: "OLAELEC",
      logoColor: "#2563EB",
      logoInitial: "O",
      priceRange: "₹72 - 76",
      lotSize: 197,
      issueSize: "₹6,145 Cr",
      openDate: "Jun 10, 2026",
      closeDate: "Jun 13, 2026",
      listingDate: "Jun 16, 2026",
      status: "live",
      category: "mainboard",
      subscriptionTimes: 4.3,
      gmp: 8,
      gmpPercent: 10.5,
      subscriptionData: { retail: 3.8, qib: 6.1, nii: 4.0 },
      industry: "EV Mobility",
      rating: 3,
      lastUpdated: now,
    },
    {
      id: "firstcry",
      name: "FirstCry.com",
      ticker: "FIRSTCRY",
      logoColor: "#EC4899",
      logoInitial: "F",
      priceRange: "₹440 - 465",
      lotSize: 32,
      issueSize: "₹4,193 Cr",
      openDate: "Jun 19, 2026",
      closeDate: "Jun 21, 2026",
      listingDate: "Jun 26, 2026",
      status: "upcoming",
      category: "mainboard",
      subscriptionTimes: 0,
      gmp: 55,
      gmpPercent: 11.8,
      subscriptionData: { retail: 0, qib: 0, nii: 0 },
      industry: "Baby & Kids Retail",
      rating: 4,
      lastUpdated: now,
    },
    {
      id: "bajajhfl",
      name: "Bajaj Housing Finance",
      ticker: "BAJAJHFL",
      logoColor: "#1E3A8A",
      logoInitial: "B",
      priceRange: "₹66 - 70",
      lotSize: 214,
      issueSize: "₹6,560 Cr",
      openDate: "Jun 22, 2026",
      closeDate: "Jun 24, 2026",
      listingDate: "Jun 28, 2026",
      status: "upcoming",
      category: "mainboard",
      subscriptionTimes: 0,
      gmp: 30,
      gmpPercent: 42.9,
      subscriptionData: { retail: 0, qib: 0, nii: 0 },
      industry: "Housing Finance",
      rating: 5,
      lastUpdated: now,
    },
    {
      id: "hyundai",
      name: "Hyundai India",
      ticker: "HYUNDAI",
      logoColor: "#003087",
      logoInitial: "H",
      priceRange: "₹1,865 - 1,960",
      lotSize: 7,
      issueSize: "₹27,870 Cr",
      openDate: "May 28, 2026",
      closeDate: "May 30, 2026",
      listingDate: "Jun 5, 2026",
      status: "closed",
      category: "mainboard",
      subscriptionTimes: 2.4,
      gmp: -12,
      gmpPercent: -0.6,
      subscriptionData: { retail: 0.5, qib: 6.9, nii: 0.6 },
      industry: "Automobile",
      rating: 3,
      lastUpdated: now,
    },
    {
      id: "ntpcgreen",
      name: "NTPC Green Energy",
      ticker: "NTPCGREEN",
      logoColor: "#16A34A",
      logoInitial: "N",
      priceRange: "₹108 - 113",
      lotSize: 132,
      issueSize: "₹10,000 Cr",
      openDate: "May 25, 2026",
      closeDate: "May 27, 2026",
      listingDate: "Jun 2, 2026",
      status: "closed",
      category: "mainboard",
      subscriptionTimes: 1.8,
      gmp: 5,
      gmpPercent: 4.4,
      subscriptionData: { retail: 1.1, qib: 2.3, nii: 1.4 },
      industry: "Renewable Energy",
      rating: 4,
      lastUpdated: now,
    },
    {
      id: "techsprint",
      name: "TechSprint Solutions",
      ticker: "TECHSPR",
      logoColor: "#7C3AED",
      logoInitial: "T",
      priceRange: "₹85 - 90",
      lotSize: 1600,
      issueSize: "₹42 Cr",
      openDate: "Jun 12, 2026",
      closeDate: "Jun 14, 2026",
      listingDate: "Jun 18, 2026",
      status: "live",
      category: "sme",
      subscriptionTimes: 12.4,
      gmp: 22,
      gmpPercent: 24.4,
      subscriptionData: { retail: 14.2, qib: 0, nii: 8.1 },
      industry: "IT Services",
      rating: 3,
      lastUpdated: now,
    },
    {
      id: "greenpack",
      name: "GreenPack Industries",
      ticker: "GRENPCK",
      logoColor: "#059669",
      logoInitial: "G",
      priceRange: "₹52 - 55",
      lotSize: 2000,
      issueSize: "₹18 Cr",
      openDate: "Jun 20, 2026",
      closeDate: "Jun 22, 2026",
      listingDate: "Jun 27, 2026",
      status: "upcoming",
      category: "sme",
      subscriptionTimes: 0,
      gmp: 12,
      gmpPercent: 21.8,
      subscriptionData: { retail: 0, qib: 0, nii: 0 },
      industry: "Packaging",
      rating: 3,
      lastUpdated: now,
    },
  ];
}

function fallbackBuybacks(): object[] {
  const now = new Date().toISOString();
  return [
    {
      id: "tcs-bb",
      name: "TCS Ltd",
      logoColor: "#0EA5E9",
      logoInitial: "T",
      offerPrice: 4500,
      marketPrice: 4190,
      premium: 310,
      premiumPercent: 7.4,
      recordDate: "Jun 10, 2026",
      openDate: "Jun 13, 2026",
      closeDate: "Jun 26, 2026",
      issueSize: "₹17,000 Cr",
      status: "open",
      industry: "IT Services",
      lastUpdated: now,
    },
    {
      id: "infosys-bb",
      name: "Infosys Ltd",
      logoColor: "#1E3A8A",
      logoInitial: "I",
      offerPrice: 1850,
      marketPrice: 1720,
      premium: 130,
      premiumPercent: 7.6,
      recordDate: "Jun 20, 2026",
      openDate: "Jun 25, 2026",
      closeDate: "Jul 8, 2026",
      issueSize: "₹9,300 Cr",
      status: "upcoming",
      industry: "IT Services",
      lastUpdated: now,
    },
    {
      id: "hcl-bb",
      name: "HCL Technologies",
      logoColor: "#DC2626",
      logoInitial: "H",
      offerPrice: 1950,
      marketPrice: 1820,
      premium: 130,
      premiumPercent: 7.1,
      recordDate: "Jul 1, 2026",
      openDate: "Jul 5, 2026",
      closeDate: "Jul 18, 2026",
      issueSize: "₹4,900 Cr",
      status: "upcoming",
      industry: "IT Services",
      lastUpdated: now,
    },
    {
      id: "wipro-bb",
      name: "Wipro Ltd",
      logoColor: "#7C3AED",
      logoInitial: "W",
      offerPrice: 550,
      marketPrice: 510,
      premium: 40,
      premiumPercent: 7.8,
      recordDate: "May 20, 2026",
      openDate: "May 24, 2026",
      closeDate: "Jun 5, 2026",
      issueSize: "₹2,500 Cr",
      status: "closed",
      industry: "IT Services",
      lastUpdated: now,
    },
  ];
}

function fallbackNews(): object[] {
  return [
    {
      id: "n1",
      title: "Swiggy IPO Day 2: Subscription crosses 3.6x; QIB leads the charge",
      source: "Economic Times",
      time: "2h ago",
      category: "IPO Update",
      isAlert: true,
      logoColor: "#FF6900",
      logoInitial: "E",
      summary:
        "Swiggy's IPO has been subscribed 3.6 times on day 2, with QIBs showing strong interest at 5.4x.",
    },
    {
      id: "n2",
      title: "SEBI tightens IPO pricing norms to protect retail investors",
      source: "Mint",
      time: "4h ago",
      category: "Regulatory",
      isAlert: false,
      logoColor: "#3B4CF8",
      logoInitial: "M",
      summary:
        "Market regulator introduces new disclosure requirements for IPO pricing justification.",
    },
    {
      id: "n3",
      title: "FirstCry IPO GMP surges to ₹55 ahead of subscription opening",
      source: "Moneycontrol",
      time: "6h ago",
      category: "GMP Alert",
      isAlert: true,
      logoColor: "#EC4899",
      logoInitial: "M",
      summary:
        "Grey market premium for FirstCry.com IPO surges, indicating strong investor demand.",
    },
    {
      id: "n4",
      title: "Bajaj Housing Finance IPO: Should you subscribe? Analysts divided",
      source: "Business Standard",
      time: "8h ago",
      category: "Analysis",
      isAlert: false,
      logoColor: "#1E3A8A",
      logoInitial: "B",
      summary:
        "While fundamentals look strong, stretched valuations raise questions. Analysts rate it subscribe for long term.",
    },
    {
      id: "n5",
      title: "TCS buyback opens today — key dates and eligibility",
      source: "NDTV Profit",
      time: "12h ago",
      category: "Buyback",
      isAlert: true,
      logoColor: "#0EA5E9",
      logoInitial: "N",
      summary:
        "TCS launches its ₹17,000 Cr buyback at ₹4,500 per share. Check your eligibility and apply now.",
    },
    {
      id: "n6",
      title: "SME IPO market sees record subscription of 100x in 2026",
      source: "Financial Express",
      time: "1d ago",
      category: "Market",
      isAlert: false,
      logoColor: "#16A34A",
      logoInitial: "F",
      summary:
        "Small and medium enterprise IPOs continue to attract retail investors with outsized returns.",
    },
  ];
}

router.get("/ipos", async (req, res) => {
  const { status, category } = req.query as Record<string, string>;

  if (ipoCache && Date.now() - ipoCache.fetchedAt < CACHE_TTL_MS) {
    req.log.info("IPO cache hit");
    let data = ipoCache.data;
    if (status) data = data.filter((i: Record<string, unknown>) => (i as Record<string, unknown>)["status"] === status);
    if (category) data = data.filter((i: Record<string, unknown>) => (i as Record<string, unknown>)["category"] === category);
    return res.json(data);
  }

  let ipos: object[] | null = null;
  try {
    const cookie = await fetchNSECookies();
    ipos = await fetchNSEIpos(cookie);
  } catch (err) {
    req.log.warn({ err }, "Failed to fetch NSE cookies");
  }

  if (!ipos || ipos.length === 0) {
    req.log.info("Using fallback IPO data");
    ipos = fallbackIPOs();
  }

  ipoCache = { data: ipos, fetchedAt: Date.now() };

  let data: object[] = ipos;
  if (status) data = data.filter((i: Record<string, unknown>) => (i as Record<string, unknown>)["status"] === status);
  if (category) data = data.filter((i: Record<string, unknown>) => (i as Record<string, unknown>)["category"] === category);

  return res.json(data);
});

router.get("/ipos/:id", (req, res) => {
  const { id } = req.params;
  const cached = ipoCache?.data ?? fallbackIPOs();
  const ipo = cached.find((i: Record<string, unknown>) => (i as Record<string, unknown>)["id"] === id);
  if (!ipo) return res.status(404).json({ error: "IPO not found" });
  return res.json(ipo);
});

router.get("/buybacks", async (req, res) => {
  const { status } = req.query as Record<string, string>;

  if (buybackCache && Date.now() - buybackCache.fetchedAt < CACHE_TTL_MS) {
    let data = buybackCache.data;
    if (status) data = data.filter((b: Record<string, unknown>) => (b as Record<string, unknown>)["status"] === status);
    return res.json(data);
  }

  const buybacks = fallbackBuybacks();
  buybackCache = { data: buybacks, fetchedAt: Date.now() };

  let data: object[] = buybacks;
  if (status) data = data.filter((b: Record<string, unknown>) => (b as Record<string, unknown>)["status"] === status);
  return res.json(data);
});

router.get("/news", (_req, res) => {
  return res.json(fallbackNews());
});

export default router;
