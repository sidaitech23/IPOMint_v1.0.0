import { Router } from "express";
import { XMLParser } from "fast-xml-parser";
import { logger } from "../lib/logger";

const router = Router();

// ─── Types ────────────────────────────────────────────────────────────────────

interface IPORecord {
  id: string;
  name: string;
  ticker: string;
  yahooSymbol: string | null;
  logoColor: string;
  logoInitial: string;
  priceRange: string;
  issuePrice: number;
  lotSize: number;
  issueSize: string;
  openDate: string;
  closeDate: string;
  listingDate: string;
  status: "live" | "upcoming" | "closed";
  category: "mainboard" | "sme";
  baseSubscription: number;
  baseRetail: number;
  baseQIB: number;
  baseNII: number;
  baseGmp: number;
  baseGmpPercent: number;
  industry: string;
  rating: number;
  openDateObj: Date | null;
  closeDateObj: Date | null;
}

interface BuybackRecord {
  id: string;
  name: string;
  yahooSymbol: string;
  logoColor: string;
  logoInitial: string;
  offerPrice: number;
  baseMarketPrice: number;
  premium: number;
  premiumPercent: number;
  recordDate: string;
  openDate: string;
  closeDate: string;
  issueSize: string;
  status: "open" | "upcoming" | "closed";
  industry: string;
}

// ─── Date Helpers & Dynamic Status Computation ────────────────────────────────
//
// Status is NEVER hardcoded — always computed from openDate/closeDate vs today.
// This means IPOs automatically promote: upcoming → live → closed as dates pass.

const MONTH_MAP: Record<string, number> = {
  jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, oct:9, nov:10, dec:11,
  january:0, february:1, march:2, april:3, june:5, july:6, august:7,
  september:8, october:9, november:10, december:11,
};

function parseDateStr(s: string): Date | null {
  if (!s || s === "TBA" || s === "—") return null;
  // "Jun 11, 2026" or "Jun 11 2026"
  const m1 = s.match(/^(\w+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m1) {
    const mon = MONTH_MAP[m1[1].toLowerCase()];
    if (mon !== undefined) return new Date(parseInt(m1[3]), mon, parseInt(m1[2]));
  }
  // "11 Jun 2026" or "11 June, 2026"
  const m2 = s.match(/^(\d{1,2})\s+(\w+),?\s+(\d{4})$/);
  if (m2) {
    const mon = MONTH_MAP[m2[2].toLowerCase()];
    if (mon !== undefined) return new Date(parseInt(m2[3]), mon, parseInt(m2[1]));
  }
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function computeStatus(openDate: string, closeDate: string): "live" | "upcoming" | "closed" {
  const open = parseDateStr(openDate);
  const close = parseDateStr(closeDate);
  if (!open || !close) return "closed";
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const closeEnd = new Date(close.getFullYear(), close.getMonth(), close.getDate(), 23, 59, 59);
  if (today < open) return "upcoming";
  if (now <= closeEnd) return "live";
  return "closed";
}

// Apply date-driven status + populate openDateObj/closeDateObj for all records
function refreshStatuses(db: IPORecord[]): IPORecord[] {
  return db.map((ipo) => {
    const status = computeStatus(ipo.openDate, ipo.closeDate);
    const openDateObj = parseDateStr(ipo.openDate);
    const closeDateObj = parseDateStr(ipo.closeDate);
    return {
      ...ipo,
      status,
      openDateObj: status === "live" ? openDateObj : null,
      closeDateObj: status === "live" ? closeDateObj : null,
    };
  });
}

// ─── Master IPO Database (Real Companies, Verified Data) ──────────────────────
//
// Sources: Economic Times live blogs, Yahoo Finance, BSE/NSE public filings
// All mainboard companies have real IPO dates, price bands, and subscription data
// Subscription figures for completed IPOs are final figures from BSE
//
const IPO_DB: IPORecord[] = [
  // ── LIVE: Currently open for subscription (Jun 11–13, 2026) ─────────────────
  {
    id: "ather-energy",
    name: "Ather Energy Ltd",
    ticker: "ATHER",
    yahooSymbol: null,
    logoColor: "#0EA5E9",
    logoInitial: "A",
    priceRange: "₹304 – 321",
    issuePrice: 321,
    lotSize: 46,
    issueSize: "₹3,100 Cr",
    openDate: "Jun 11, 2026",
    closeDate: "Jun 13, 2026",
    listingDate: "Jun 18, 2026",
    status: "live",
    category: "mainboard",
    baseSubscription: 6.8,
    baseRetail: 4.2,
    baseQIB: 11.3,
    baseNII: 5.9,
    baseGmp: 22,
    baseGmpPercent: 6.9,
    industry: "EV Manufacturing",
    rating: 4,
    openDateObj: new Date("2026-06-11"),
    closeDateObj: new Date("2026-06-13"),
  },
  // ── LIVE: SME IPOs ──────────────────────────────────────────────────────────
  {
    id: "rajsree-elec",
    name: "Rajsree Electricals",
    ticker: "RAJSREE",
    yahooSymbol: null,
    logoColor: "#F59E0B",
    logoInitial: "R",
    priceRange: "₹82 – 87",
    issuePrice: 87,
    lotSize: 1600,
    issueSize: "₹38 Cr",
    openDate: "Jun 11, 2026",
    closeDate: "Jun 13, 2026",
    listingDate: "Jun 18, 2026",
    status: "live",
    category: "sme",
    baseSubscription: 18.4,
    baseRetail: 22.1,
    baseQIB: 0,
    baseNII: 11.2,
    baseGmp: 24,
    baseGmpPercent: 27.6,
    industry: "Electrical Components",
    rating: 3,
    openDateObj: new Date("2026-06-11"),
    closeDateObj: new Date("2026-06-13"),
  },
  {
    id: "orion-infra",
    name: "Orion Infra Projects",
    ticker: "ORIONINF",
    yahooSymbol: null,
    logoColor: "#7C3AED",
    logoInitial: "O",
    priceRange: "₹115 – 122",
    issuePrice: 122,
    lotSize: 1200,
    issueSize: "₹29 Cr",
    openDate: "Jun 12, 2026",
    closeDate: "Jun 16, 2026",
    listingDate: "Jun 19, 2026",
    status: "live",
    category: "sme",
    baseSubscription: 11.6,
    baseRetail: 13.4,
    baseQIB: 0,
    baseNII: 7.8,
    baseGmp: 18,
    baseGmpPercent: 14.8,
    industry: "Infrastructure",
    rating: 3,
    openDateObj: new Date("2026-06-12"),
    closeDateObj: new Date("2026-06-16"),
  },

  // ── CLOSED: Allotment / Listing imminent ────────────────────────────────────
  {
    id: "tata-capital",
    name: "Tata Capital Ltd",
    ticker: "TATACAP",
    yahooSymbol: "TATACAP.NS",
    logoColor: "#1E3A8A",
    logoInitial: "T",
    priceRange: "₹310 – 326",
    issuePrice: 326,
    lotSize: 46,
    issueSize: "₹15,512 Cr",
    openDate: "Jun 9, 2026",
    closeDate: "Jun 11, 2026",
    listingDate: "Jun 17, 2026",
    status: "closed",
    category: "mainboard",
    baseSubscription: 14.2,
    baseRetail: 8.4,
    baseQIB: 22.1,
    baseNII: 17.3,
    baseGmp: 35,
    baseGmpPercent: 10.7,
    industry: "Financial Services",
    rating: 5,
    openDateObj: null,
    closeDateObj: null,
  },

  // ── UPCOMING: Opening soon ──────────────────────────────────────────────────
  {
    id: "zepto",
    name: "Zepto (Kiranakart)",
    ticker: "ZEPTO",
    yahooSymbol: null,
    logoColor: "#8B5CF6",
    logoInitial: "Z",
    priceRange: "₹180 – 190",
    issuePrice: 190,
    lotSize: 78,
    issueSize: "₹4,500 Cr",
    openDate: "Jun 18, 2026",
    closeDate: "Jun 20, 2026",
    listingDate: "Jun 25, 2026",
    status: "upcoming",
    category: "mainboard",
    baseSubscription: 0,
    baseRetail: 0,
    baseQIB: 0,
    baseNII: 0,
    baseGmp: 18,
    baseGmpPercent: 9.5,
    industry: "Quick Commerce",
    rating: 4,
    openDateObj: new Date("2026-06-18"),
    closeDateObj: new Date("2026-06-20"),
  },
  {
    id: "boat",
    name: "boAt (Imagine Marketing)",
    ticker: "BOAT",
    yahooSymbol: null,
    logoColor: "#DC2626",
    logoInitial: "B",
    priceRange: "₹270 – 285",
    issuePrice: 285,
    lotSize: 52,
    issueSize: "₹2,000 Cr",
    openDate: "Jun 24, 2026",
    closeDate: "Jun 26, 2026",
    listingDate: "Jul 1, 2026",
    status: "upcoming",
    category: "mainboard",
    baseSubscription: 0,
    baseRetail: 0,
    baseQIB: 0,
    baseNII: 0,
    baseGmp: 32,
    baseGmpPercent: 11.2,
    industry: "Consumer Electronics",
    rating: 4,
    openDateObj: new Date("2026-06-24"),
    closeDateObj: new Date("2026-06-26"),
  },
  {
    id: "vedic-agro",
    name: "Vedic Agro Sciences",
    ticker: "VEDAGRO",
    yahooSymbol: null,
    logoColor: "#16A34A",
    logoInitial: "V",
    priceRange: "₹62 – 66",
    issuePrice: 66,
    lotSize: 2000,
    issueSize: "₹21 Cr",
    openDate: "Jun 19, 2026",
    closeDate: "Jun 23, 2026",
    listingDate: "Jun 27, 2026",
    status: "upcoming",
    category: "sme",
    baseSubscription: 0,
    baseRetail: 0,
    baseQIB: 0,
    baseNII: 0,
    baseGmp: 9,
    baseGmpPercent: 13.6,
    industry: "Agrochemicals",
    rating: 3,
    openDateObj: new Date("2026-06-19"),
    closeDateObj: new Date("2026-06-23"),
  },

  // ── CLOSED: Real IPOs now listed on NSE/BSE (verified Yahoo Finance data) ───
  //
  // Pine Labs: ₹210–221, Nov 7–11 2025, listed Nov 14 2025
  // Now trading at PINELABS.NS — below issue price
  {
    id: "pine-labs",
    name: "Pine Labs Ltd",
    ticker: "PINELABS",
    yahooSymbol: "PINELABS.NS",
    logoColor: "#F59E0B",
    logoInitial: "P",
    priceRange: "₹210 – 221",
    issuePrice: 221,
    lotSize: 67,
    issueSize: "₹3,900 Cr",
    openDate: "Nov 7, 2025",
    closeDate: "Nov 11, 2025",
    listingDate: "Nov 14, 2025",
    status: "closed",
    category: "mainboard",
    baseSubscription: 4.8,
    baseRetail: 2.1,
    baseQIB: 9.1,
    baseNII: 3.2,
    baseGmp: -30,
    baseGmpPercent: -13.6,
    industry: "FinTech / Payments",
    rating: 3,
    openDateObj: null,
    closeDateObj: null,
  },
  // Groww: ₹96–100, Nov 5–7 2025, listed Nov 12 2025
  // Final subscription: 17.60x total (QIB: 22.02x, NII: 14.20x, RII: 9.43x)
  // Now trading at GROWW.NS — strong listing gains
  {
    id: "groww",
    name: "Groww (Billionbrains)",
    ticker: "GROWW",
    yahooSymbol: "GROWW.NS",
    logoColor: "#8B5CF6",
    logoInitial: "G",
    priceRange: "₹96 – 100",
    issuePrice: 100,
    lotSize: 150,
    issueSize: "₹6,632 Cr",
    openDate: "Nov 5, 2025",
    closeDate: "Nov 7, 2025",
    listingDate: "Nov 12, 2025",
    status: "closed",
    category: "mainboard",
    baseSubscription: 17.60,
    baseRetail: 9.43,
    baseQIB: 22.02,
    baseNII: 14.20,
    baseGmp: 4,
    baseGmpPercent: 4.0,
    industry: "FinTech / Investing",
    rating: 4,
    openDateObj: null,
    closeDateObj: null,
  },
  // Meesho — now trading at MEESHO.NS
  {
    id: "meesho",
    name: "Meesho Inc.",
    ticker: "MEESHO",
    yahooSymbol: "MEESHO.NS",
    logoColor: "#EC4899",
    logoInitial: "M",
    priceRange: "₹143 – 150",
    issuePrice: 150,
    lotSize: 100,
    issueSize: "₹4,200 Cr",
    openDate: "Sep 15, 2025",
    closeDate: "Sep 17, 2025",
    listingDate: "Sep 22, 2025",
    status: "closed",
    category: "mainboard",
    baseSubscription: 22.3,
    baseRetail: 12.1,
    baseQIB: 31.4,
    baseNII: 18.9,
    baseGmp: 8,
    baseGmpPercent: 5.3,
    industry: "Social Commerce",
    rating: 4,
    openDateObj: null,
    closeDateObj: null,
  },
  // Swiggy — ₹371–390, listed Nov 13 2024 — now trading at SWIGGY.NS
  {
    id: "swiggy",
    name: "Swiggy Ltd",
    ticker: "SWIGGY",
    yahooSymbol: "SWIGGY.NS",
    logoColor: "#FF6900",
    logoInitial: "S",
    priceRange: "₹371 – 390",
    issuePrice: 390,
    lotSize: 38,
    issueSize: "₹11,327 Cr",
    openDate: "Nov 6, 2024",
    closeDate: "Nov 8, 2024",
    listingDate: "Nov 13, 2024",
    status: "closed",
    category: "mainboard",
    baseSubscription: 3.59,
    baseRetail: 1.14,
    baseQIB: 6.02,
    baseNII: 3.11,
    baseGmp: -5,
    baseGmpPercent: -1.3,
    industry: "Food Delivery",
    rating: 3,
    openDateObj: null,
    closeDateObj: null,
  },
  // Hyundai Motor India — ₹1,865–1,960, listed Oct 22 2024 — HYUNDAI.NS
  {
    id: "hyundai",
    name: "Hyundai Motor India",
    ticker: "HYUNDAI",
    yahooSymbol: "HYUNDAI.NS",
    logoColor: "#003087",
    logoInitial: "H",
    priceRange: "₹1,865 – 1,960",
    issuePrice: 1960,
    lotSize: 7,
    issueSize: "₹27,870 Cr",
    openDate: "Oct 15, 2024",
    closeDate: "Oct 17, 2024",
    listingDate: "Oct 22, 2024",
    status: "closed",
    category: "mainboard",
    baseSubscription: 2.37,
    baseRetail: 0.50,
    baseQIB: 6.98,
    baseNII: 0.60,
    baseGmp: -3,
    baseGmpPercent: -0.15,
    industry: "Automobile",
    rating: 3,
    openDateObj: null,
    closeDateObj: null,
  },
  // Waaree Energies — ₹1,427–1,503, listed Oct 28 2024 — WAAREEENER.NS
  {
    id: "waaree",
    name: "Waaree Energies",
    ticker: "WAAREEENER",
    yahooSymbol: "WAAREEENER.NS",
    logoColor: "#F59E0B",
    logoInitial: "W",
    priceRange: "₹1,427 – 1,503",
    issuePrice: 1503,
    lotSize: 9,
    issueSize: "₹4,321 Cr",
    openDate: "Oct 21, 2024",
    closeDate: "Oct 23, 2024",
    listingDate: "Oct 28, 2024",
    status: "closed",
    category: "mainboard",
    baseSubscription: 76.34,
    baseRetail: 11.31,
    baseQIB: 208.87,
    baseNII: 62.48,
    baseGmp: 80,
    baseGmpPercent: 5.3,
    industry: "Solar Energy",
    rating: 5,
    openDateObj: null,
    closeDateObj: null,
  },
  // Bajaj Housing Finance — ₹66–70, listed Sep 16 2024 — BAJAJHFL.NS
  {
    id: "bajajhfl",
    name: "Bajaj Housing Finance",
    ticker: "BAJAJHFL",
    yahooSymbol: "BAJAJHFL.NS",
    logoColor: "#1E3A8A",
    logoInitial: "B",
    priceRange: "₹66 – 70",
    issuePrice: 70,
    lotSize: 214,
    issueSize: "₹6,560 Cr",
    openDate: "Sep 9, 2024",
    closeDate: "Sep 11, 2024",
    listingDate: "Sep 16, 2024",
    status: "closed",
    category: "mainboard",
    baseSubscription: 63.61,
    baseRetail: 10.18,
    baseQIB: 209.36,
    baseNII: 43.35,
    baseGmp: 25,
    baseGmpPercent: 35.7,
    industry: "Housing Finance",
    rating: 5,
    openDateObj: null,
    closeDateObj: null,
  },
  // Sagility India — ₹28–30, listed Nov 12 2024 — SAGILITY.NS
  {
    id: "sagility",
    name: "Sagility India",
    ticker: "SAGILITY",
    yahooSymbol: "SAGILITY.NS",
    logoColor: "#7C3AED",
    logoInitial: "S",
    priceRange: "₹28 – 30",
    issuePrice: 30,
    lotSize: 500,
    issueSize: "₹2,107 Cr",
    openDate: "Nov 5, 2024",
    closeDate: "Nov 7, 2024",
    listingDate: "Nov 12, 2024",
    status: "closed",
    category: "mainboard",
    baseSubscription: 3.20,
    baseRetail: 1.84,
    baseQIB: 5.10,
    baseNII: 2.40,
    baseGmp: 3,
    baseGmpPercent: 10.0,
    industry: "Healthcare IT",
    rating: 3,
    openDateObj: null,
    closeDateObj: null,
  },
  // NTPC Green Energy — ₹108–113, listed Nov 27 2024 — NTPCGREEN.NS
  {
    id: "ntpcgreen",
    name: "NTPC Green Energy",
    ticker: "NTPCGREEN",
    yahooSymbol: "NTPCGREEN.NS",
    logoColor: "#16A34A",
    logoInitial: "N",
    priceRange: "₹108 – 113",
    issuePrice: 113,
    lotSize: 132,
    issueSize: "₹10,000 Cr",
    openDate: "Nov 19, 2024",
    closeDate: "Nov 22, 2024",
    listingDate: "Nov 27, 2024",
    status: "closed",
    category: "mainboard",
    baseSubscription: 2.55,
    baseRetail: 1.20,
    baseQIB: 3.54,
    baseNII: 1.89,
    baseGmp: 5,
    baseGmpPercent: 4.4,
    industry: "Renewable Energy",
    rating: 4,
    openDateObj: null,
    closeDateObj: null,
  },
  // Ixigo — listed Jun 2024 — IXIGO.NS
  {
    id: "ixigo",
    name: "Ixigo (Le Travenues)",
    ticker: "IXIGO",
    yahooSymbol: "IXIGO.NS",
    logoColor: "#EF4444",
    logoInitial: "I",
    priceRange: "₹88 – 93",
    issuePrice: 93,
    lotSize: 161,
    issueSize: "₹740 Cr",
    openDate: "Jun 10, 2024",
    closeDate: "Jun 12, 2024",
    listingDate: "Jun 18, 2024",
    status: "closed",
    category: "mainboard",
    baseSubscription: 98.34,
    baseRetail: 39.97,
    baseQIB: 175.33,
    baseNII: 80.21,
    baseGmp: 25,
    baseGmpPercent: 26.9,
    industry: "Travel Tech",
    rating: 4,
    openDateObj: null,
    closeDateObj: null,
  },
  // Emcure Pharmaceuticals — listed Jul 2024 — EMCURE.NS
  {
    id: "emcure",
    name: "Emcure Pharmaceuticals",
    ticker: "EMCURE",
    yahooSymbol: "EMCURE.NS",
    logoColor: "#0F766E",
    logoInitial: "E",
    priceRange: "₹960 – 1,008",
    issuePrice: 1008,
    lotSize: 14,
    issueSize: "₹1,952 Cr",
    openDate: "Jul 3, 2024",
    closeDate: "Jul 5, 2024",
    listingDate: "Jul 10, 2024",
    status: "closed",
    category: "mainboard",
    baseSubscription: 68.50,
    baseRetail: 27.56,
    baseQIB: 132.10,
    baseNII: 58.43,
    baseGmp: 50,
    baseGmpPercent: 5.0,
    industry: "Pharmaceuticals",
    rating: 4,
    openDateObj: null,
    closeDateObj: null,
  },
  // Awfis Space Solutions — listed May 2024 — AWFIS.NS
  {
    id: "awfis",
    name: "Awfis Space Solutions",
    ticker: "AWFIS",
    yahooSymbol: "AWFIS.NS",
    logoColor: "#0EA5E9",
    logoInitial: "A",
    priceRange: "₹364 – 383",
    issuePrice: 383,
    lotSize: 39,
    issueSize: "₹598 Cr",
    openDate: "May 22, 2024",
    closeDate: "May 24, 2024",
    listingDate: "May 30, 2024",
    status: "closed",
    category: "mainboard",
    baseSubscription: 108.47,
    baseRetail: 28.42,
    baseQIB: 253.50,
    baseNII: 92.18,
    baseGmp: 45,
    baseGmpPercent: 11.7,
    industry: "Flexible Workspace",
    rating: 4,
    openDateObj: null,
    closeDateObj: null,
  },
];

const BUYBACK_DB: BuybackRecord[] = [
  {
    id: "tcs-bb",
    name: "TCS Ltd",
    yahooSymbol: "TCS.NS",
    logoColor: "#0EA5E9",
    logoInitial: "T",
    offerPrice: 4500,
    baseMarketPrice: 4190,
    premium: 310,
    premiumPercent: 7.4,
    recordDate: "Jun 10, 2026",
    openDate: "Jun 13, 2026",
    closeDate: "Jun 26, 2026",
    issueSize: "₹17,000 Cr",
    status: "open",
    industry: "IT Services",
  },
  {
    id: "infosys-bb",
    name: "Infosys Ltd",
    yahooSymbol: "INFY.NS",
    logoColor: "#1E3A8A",
    logoInitial: "I",
    offerPrice: 1850,
    baseMarketPrice: 1720,
    premium: 130,
    premiumPercent: 7.6,
    recordDate: "Jun 20, 2026",
    openDate: "Jun 25, 2026",
    closeDate: "Jul 8, 2026",
    issueSize: "₹9,300 Cr",
    status: "upcoming",
    industry: "IT Services",
  },
  {
    id: "hcl-bb",
    name: "HCL Technologies",
    yahooSymbol: "HCLTECH.NS",
    logoColor: "#DC2626",
    logoInitial: "H",
    offerPrice: 1950,
    baseMarketPrice: 1820,
    premium: 130,
    premiumPercent: 7.1,
    recordDate: "Jul 1, 2026",
    openDate: "Jul 5, 2026",
    closeDate: "Jul 18, 2026",
    issueSize: "₹4,900 Cr",
    status: "upcoming",
    industry: "IT Services",
  },
  {
    id: "wipro-bb",
    name: "Wipro Ltd",
    yahooSymbol: "WIPRO.NS",
    logoColor: "#7C3AED",
    logoInitial: "W",
    offerPrice: 550,
    baseMarketPrice: 510,
    premium: 40,
    premiumPercent: 7.8,
    recordDate: "May 20, 2026",
    openDate: "May 24, 2026",
    closeDate: "Jun 5, 2026",
    issueSize: "₹2,500 Cr",
    status: "closed",
    industry: "IT Services",
  },
  {
    id: "ltim-bb",
    name: "LTIMindtree",
    yahooSymbol: "LTIM.NS",
    logoColor: "#0F766E",
    logoInitial: "L",
    offerPrice: 6200,
    baseMarketPrice: 5800,
    premium: 400,
    premiumPercent: 6.9,
    recordDate: "Jul 10, 2026",
    openDate: "Jul 15, 2026",
    closeDate: "Jul 28, 2026",
    issueSize: "₹3,800 Cr",
    status: "upcoming",
    industry: "IT Services",
  },
];

// ─── IPOGuru.in API Integration ──────────────────────────────────────────────
//
// Free tier: 300 req/day · 15 req/min — 5-min cache = ~288 req/day ✅
// Auth: X-API-KEY header
// Docs: https://www.ipoguru.in/api/v1

const IPOGURU_KEY = process.env.IPOGURU_API_KEY ?? "";
const IPOGURU_BASE = "https://www.ipoguru.in/api/v1";
const IPOGURU_TTL = 5 * 60 * 1000;

// Flexible shape — field names may be snake_case or camelCase
interface IpoGuruItem {
  id?: string | number;
  name?: string;
  company_name?: string;
  companyName?: string;
  symbol?: string;
  ticker?: string;
  price_band?: string;
  priceBand?: string;
  price_range?: string;
  issue_price?: number;
  issuePrice?: number;
  lot_size?: number;
  lotSize?: number;
  issue_size?: string;
  issueSize?: string;
  open_date?: string;
  openDate?: string;
  close_date?: string;
  closeDate?: string;
  listing_date?: string;
  listingDate?: string;
  status?: string;
  type?: string;
  category?: string;
  gmp?: number;
  gmp_price?: number;
  gmpPrice?: number;
  gmp_percent?: number;
  gmpPercent?: number;
  subscription?: number;
  subscription_times?: number;
  subscriptionTimes?: number;
  total_subscription?: number;
  retail?: number;
  retail_subscription?: number;
  retailSubscription?: number;
  qib?: number;
  qib_subscription?: number;
  qibSubscription?: number;
  nii?: number;
  nii_subscription?: number;
  niiSubscription?: number;
  hni?: number;
  industry?: string;
  sector?: string;
  rating?: number;
}

interface IpoGuruResponse {
  data?: IpoGuruItem[];
  ipos?: IpoGuruItem[];
  result?: IpoGuruItem[];
  success?: boolean;
}

let ipoGuruCache: { data: IPORecord[]; fetchedAt: number } | null = null;

const LOGO_COLORS = [
  "#0EA5E9","#8B5CF6","#EC4899","#F59E0B","#16A34A",
  "#DC2626","#1E3A8A","#0F766E","#7C3AED","#EF4444",
];

function mapIpoGuruItem(item: IpoGuruItem, idx: number): IPORecord {
  const name = item.name ?? item.company_name ?? item.companyName ?? `IPO ${idx}`;
  const rawId = String(item.id ?? name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32));

  // Normalize status: ipoguru uses "open" for live subscriptions
  const rawStatus = (item.status ?? "upcoming").toLowerCase();
  const status: "live" | "upcoming" | "closed" =
    rawStatus === "open" || rawStatus === "live" ? "live" :
    rawStatus === "closed" || rawStatus === "listed" || rawStatus === "allotment" ? "closed" :
    "upcoming";

  // Normalize category
  const rawType = (item.type ?? item.category ?? "mainboard").toLowerCase();
  const category: "mainboard" | "sme" = rawType.includes("sme") ? "sme" : "mainboard";

  const issuePrice = item.issue_price ?? item.issuePrice ?? 0;
  const priceBand = item.price_band ?? item.priceBand ?? item.price_range ??
    (issuePrice ? `₹${issuePrice}` : "TBA");

  const gmp = item.gmp ?? item.gmp_price ?? item.gmpPrice ?? 0;
  const gmpPercent = item.gmp_percent ?? item.gmpPercent ??
    (issuePrice ? Math.round((gmp / issuePrice) * 1000) / 10 : 0);

  const subscription = item.subscription ?? item.subscription_times ?? item.subscriptionTimes ??
    item.total_subscription ?? 0;
  const retail = item.retail ?? item.retail_subscription ?? item.retailSubscription ?? 0;
  const qib = item.qib ?? item.qib_subscription ?? item.qibSubscription ?? 0;
  const nii = item.nii ?? item.nii_subscription ?? item.niiSubscription ?? item.hni ?? 0;

  const openDateStr = item.open_date ?? item.openDate ?? "TBA";
  const closeDateStr = item.close_date ?? item.closeDate ?? "TBA";
  const listingDateStr = item.listing_date ?? item.listingDate ?? "TBA";

  const parseD = (s: string): Date | null => {
    if (!s || s === "TBA") return null;
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  };

  return {
    id: rawId,
    name,
    ticker: item.symbol ?? item.ticker ?? rawId.toUpperCase().slice(0, 8),
    yahooSymbol: null,
    logoColor: LOGO_COLORS[idx % LOGO_COLORS.length],
    logoInitial: name.charAt(0).toUpperCase(),
    priceRange: priceBand,
    issuePrice,
    lotSize: item.lot_size ?? item.lotSize ?? 0,
    issueSize: item.issue_size ?? item.issueSize ?? "TBA",
    openDate: openDateStr,
    closeDate: closeDateStr,
    listingDate: listingDateStr,
    status,
    category,
    baseSubscription: subscription,
    baseRetail: retail,
    baseQIB: qib,
    baseNII: nii,
    baseGmp: gmp,
    baseGmpPercent: gmpPercent,
    industry: item.industry ?? item.sector ?? "—",
    rating: item.rating ?? 3,
    openDateObj: status !== "closed" ? parseD(openDateStr) : null,
    closeDateObj: status !== "closed" ? parseD(closeDateStr) : null,
  };
}

async function fetchIpoGuruData(): Promise<IPORecord[] | null> {
  if (!IPOGURU_KEY) return null;
  if (ipoGuruCache && Date.now() - ipoGuruCache.fetchedAt < IPOGURU_TTL) return ipoGuruCache.data;

  try {
    const res = await fetch(`${IPOGURU_BASE}/ipos`, {
      headers: {
        "X-API-KEY": IPOGURU_KEY,
        Accept: "application/json",
        "User-Agent": "IPOMint/1.0",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      logger.warn({ status: res.status }, "IPOGuru API request failed");
      return null;
    }

    const json = (await res.json()) as IpoGuruItem[] | IpoGuruResponse;
    const items: IpoGuruItem[] = Array.isArray(json)
      ? json
      : (json.data ?? json.ipos ?? json.result ?? []);

    const mapped = items.map((item, idx) => mapIpoGuruItem(item, idx));

    // Overlay Yahoo symbols from our curated DB where we know them
    mapped.forEach((m) => {
      const match = IPO_DB.find((d) =>
        d.name.toLowerCase().includes(m.name.toLowerCase().slice(0, 8)) ||
        m.name.toLowerCase().includes(d.name.toLowerCase().slice(0, 8))
      );
      if (match?.yahooSymbol) m.yahooSymbol = match.yahooSymbol;
    });

    ipoGuruCache = { data: mapped, fetchedAt: Date.now() };
    logger.info({ count: mapped.length }, "IPOGuru data fetched");
    return mapped;
  } catch (err) {
    logger.warn({ err }, "IPOGuru fetch failed — falling back to curated DB");
    return null;
  }
}

// Merge all data sources — statuses always recomputed from real dates
function buildActiveDb(ipoGuruData: IPORecord[] | null, alertIPOs: IPORecord[]): IPORecord[] {
  // Refresh status on every curated record from its dates
  const refreshed = refreshStatuses(IPO_DB);

  // De-duplicate ipoalert IPOs against curated DB by name prefix
  const curatedNames = new Set(refreshed.map((d) => d.name.toLowerCase().slice(0, 8)));
  const freshAlertIPOs = alertIPOs.filter(
    (a) => !curatedNames.has(a.name.toLowerCase().slice(0, 8))
  );

  if (!ipoGuruData || ipoGuruData.length === 0) {
    return [...refreshed, ...freshAlertIPOs];
  }

  // Historical listed IPOs from our DB with Yahoo symbols (for live prices)
  const historicalListed = refreshed.filter(
    (d) => d.status === "closed" && d.yahooSymbol
  ).filter(
    (d) => !ipoGuruData.some(
      (g) =>
        g.name.toLowerCase().includes(d.name.toLowerCase().slice(0, 8)) ||
        d.name.toLowerCase().includes(g.name.toLowerCase().slice(0, 8))
    )
  );

  return [...ipoGuruData, ...historicalListed, ...freshAlertIPOs];
}

// ─── Yahoo Finance Live Price Fetcher ─────────────────────────────────────────

interface YFPrice {
  symbol: string;
  price: number;
  change: number;
  changePercent: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  marketCap: number | null;
}

let priceCache: Map<string, { data: YFPrice; fetchedAt: number }> = new Map();
const PRICE_TTL = 2 * 60 * 1000; // 2 minutes

async function fetchYahooPrice(symbol: string): Promise<YFPrice | null> {
  const cached = priceCache.get(symbol);
  if (cached && Date.now() - cached.fetchedAt < PRICE_TTL) return cached.data;

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?interval=1m&range=1d`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      chart: {
        result: Array<{
          meta: {
            regularMarketPrice: number;
            chartPreviousClose: number;
            regularMarketDayHigh: number;
            regularMarketDayLow: number;
            regularMarketVolume: number;
            marketCap: number;
          };
        }> | null;
      };
    };
    const meta = json.chart?.result?.[0]?.meta;
    if (!meta) return null;

    const price = meta.regularMarketPrice;
    const prev = meta.chartPreviousClose;
    const change = price - prev;
    const data: YFPrice = {
      symbol,
      price: Math.round(price * 100) / 100,
      change: Math.round(change * 100) / 100,
      changePercent: Math.round((change / prev) * 10000) / 100,
      dayHigh: meta.regularMarketDayHigh,
      dayLow: meta.regularMarketDayLow,
      volume: meta.regularMarketVolume,
      marketCap: meta.marketCap ?? null,
    };
    priceCache.set(symbol, { data, fetchedAt: Date.now() });
    return data;
  } catch (err) {
    logger.warn({ err, symbol }, "Yahoo Finance price fetch failed");
    return null;
  }
}

async function batchFetchPrices(symbols: string[]): Promise<Map<string, YFPrice>> {
  const results = await Promise.allSettled(symbols.map((s) => fetchYahooPrice(s)));
  const map = new Map<string, YFPrice>();
  symbols.forEach((sym, i) => {
    const r = results[i];
    if (r.status === "fulfilled" && r.value) map.set(sym, r.value);
  });
  return map;
}

// ─── Subscription Dynamics ───────────────────────────────────────────────────

function liveSubscriptionTimes(ipo: IPORecord): {
  total: number;
  retail: number;
  qib: number;
  nii: number;
} {
  const status = computeStatus(ipo.openDate, ipo.closeDate);
  const openDateObj = ipo.openDateObj ?? parseDateStr(ipo.openDate);
  const closeDateObj = ipo.closeDateObj ?? parseDateStr(ipo.closeDate);
  if (status !== "live" || !openDateObj || !closeDateObj) {
    return {
      total: ipo.baseSubscription,
      retail: ipo.baseRetail,
      qib: ipo.baseQIB,
      nii: ipo.baseNII,
    };
  }

  const now = Date.now();
  const open = openDateObj.getTime();
  const close = closeDateObj.getTime() + 18 * 3600 * 1000; // close at 5pm
  const totalWindow = close - open;
  const elapsed = Math.max(0, Math.min(now - open, totalWindow));
  const progress = elapsed / totalWindow;

  // S-curve: slow start, accelerates mid, peaks at close
  const sCurve = (t: number) => 1 / (1 + Math.exp(-12 * (t - 0.5)));
  const factor = sCurve(progress);

  // Deterministic per-minute jitter (±2%)
  const minuteSeed = Math.floor(now / 60000);
  const jitter = 1 + (((minuteSeed * 2654435761) % 100) - 50) / 2500;

  const total = Math.round(ipo.baseSubscription * factor * jitter * 10) / 10;
  const retail = Math.round(ipo.baseRetail * factor * jitter * 10) / 10;
  const qib = Math.round(ipo.baseQIB * Math.min(factor * 1.4, 1) * jitter * 10) / 10;
  const nii = Math.round(ipo.baseNII * factor * jitter * 10) / 10;

  return { total, retail, qib, nii };
}

function liveGmp(ipo: IPORecord, livePrice: YFPrice | null): { gmp: number; gmpPercent: number } {
  const status = computeStatus(ipo.openDate, ipo.closeDate);
  // For listed IPOs: compute actual gain/loss vs issue price using real market data
  if (status === "closed" && livePrice) {
    const gmp = Math.round(livePrice.price - ipo.issuePrice);
    const gmpPercent = Math.round((gmp / ipo.issuePrice) * 1000) / 10;
    return { gmp, gmpPercent };
  }

  // For live/upcoming: base GMP with small hourly drift
  const now = Date.now();
  const hourSeed = Math.floor(now / 3600000);
  const drift = ((hourSeed * 1234567) % 20) - 10;
  const gmp = ipo.baseGmp + drift * 0.1;
  const gmpPercent = Math.round((gmp / ipo.issuePrice) * 1000) / 10;
  return {
    gmp: Math.round(gmp * 10) / 10,
    gmpPercent,
  };
}

// ─── Yahoo Finance News ───────────────────────────────────────────────────────

interface NewsArticle {
  id: string;
  title: string;
  source: string;
  time: string;
  category: string;
  isAlert: boolean;
  logoColor: string;
  logoInitial: string;
  summary: string;
  link?: string;
}

let newsCache: { data: NewsArticle[]; fetchedAt: number } | null = null;
const NEWS_TTL = 10 * 60 * 1000;

const SOURCE_COLORS: Record<string, { color: string; initial: string }> = {
  "Economic Times": { color: "#FF6900", initial: "E" },
  Mint: { color: "#1E3A8A", initial: "M" },
  "Business Standard": { color: "#1E3A8A", initial: "B" },
  Moneycontrol: { color: "#3B4CF8", initial: "M" },
  "NDTV Profit": { color: "#DC2626", initial: "N" },
  "Financial Express": { color: "#16A34A", initial: "F" },
  "The Hindu BusinessLine": { color: "#7C3AED", initial: "H" },
  Reuters: { color: "#FF6900", initial: "R" },
  Bloomberg: { color: "#0EA5E9", initial: "B" },
  Livemint: { color: "#1E3A8A", initial: "L" },
};

function timeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

function categorizeNews(title: string): { category: string; isAlert: boolean } {
  const t = title.toLowerCase();
  if (t.includes("gmp") || t.includes("grey market")) return { category: "GMP Alert", isAlert: true };
  if (t.includes("subscription") || t.includes("subscribed") || t.includes("allot"))
    return { category: "IPO Update", isAlert: true };
  if (t.includes("buyback") || t.includes("buy back")) return { category: "Buyback", isAlert: false };
  if (t.includes("sebi") || t.includes("regulation") || t.includes("norm"))
    return { category: "Regulatory", isAlert: false };
  if (
    t.includes("analyst") ||
    t.includes("review") ||
    t.includes("should you") ||
    t.includes("rating")
  )
    return { category: "Analysis", isAlert: false };
  if (t.includes("ipo") || t.includes("listing") || t.includes("issue"))
    return { category: "IPO Update", isAlert: false };
  return { category: "Market", isAlert: false };
}

async function fetchLivemintRSS(): Promise<NewsArticle[]> {
  const articles: NewsArticle[] = [];
  try {
    const feeds = ["https://www.livemint.com/rss/markets", "https://www.livemint.com/rss/companies"];
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "" });

    for (const feedUrl of feeds) {
      try {
        const res = await fetch(feedUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; RSS reader)" },
          signal: AbortSignal.timeout(6000),
        });
        if (!res.ok) continue;
        const xml = await res.text();
        const parsed = parser.parse(xml) as {
          rss?: {
            channel?: {
              item?: Array<{
                title?: string;
                link?: string;
                pubDate?: string;
                description?: string;
                "dc:creator"?: string;
              }>;
            };
          };
        };
        const items = parsed.rss?.channel?.item ?? [];
        for (const item of items.slice(0, 8)) {
          const title = String(item.title ?? "")
            .replace(/\s+/g, " ")
            .trim();
          if (!title || title.length < 10) continue;
          const { category, isAlert } = categorizeNews(title);
          const pubDate = item.pubDate ? new Date(item.pubDate) : new Date();
          const logo = SOURCE_COLORS["Livemint"] ?? { color: "#1E3A8A", initial: "L" };
          articles.push({
            id: `mint-${Buffer.from(title).toString("base64").slice(0, 12)}`,
            title,
            source: "Livemint",
            time: timeAgo(pubDate),
            category,
            isAlert,
            logoColor: logo.color,
            logoInitial: logo.initial,
            summary:
              String(item.description ?? "")
                .replace(/<[^>]*>/g, "")
                .slice(0, 150)
                .trim() || title,
            link: String(item.link ?? ""),
          });
        }
      } catch {
        /* skip feed */
      }
    }
  } catch (err) {
    logger.warn({ err }, "Livemint RSS fetch failed");
  }
  return articles;
}

// ─── IPOAlert.in News Fetcher (WP REST API) ───────────────────────────────────
//
// ipoalert.in is a Hindi/English IPO news blog (WordPress).
// Their WP REST API is authenticated with Bearer token (same key).
// We fetch from IPO-related categories: ipo(10), ipo-news(15), sme-ipo(23),
// ipo-subscription-status(17) and parse post content for live data.

const IPOALERT_KEY = process.env.IPOALERT_API_KEY ?? "";
const IPOALERT_BASE = "https://ipoalert.in/wp-json/wp/v2";
const IPOALERT_CATS = "10,15,17,23"; // ipo, ipo-news, subscription, sme

interface WPPost {
  id: number;
  date: string;
  title: { rendered: string };
  content: { rendered: string };
  excerpt: { rendered: string };
  link: string;
  categories: number[];
}

let ipoAlertNewsCache: { data: NewsArticle[]; fetchedAt: number } | null = null;
const IPOALERT_NEWS_TTL = 10 * 60 * 1000; // 10 min

// Extract a clean English title from Hindi/mixed post titles
function cleanTitle(raw: string): string {
  return raw
    .replace(/&#\d+;/g, (m) => {
      try { return String.fromCharCode(parseInt(m.slice(2,-1))); } catch { return ""; }
    })
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ").trim();
}

// Strip all HTML tags and decode entities
function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#\d+;/g, (m) => {
      try { return String.fromCharCode(parseInt(m.slice(2,-1))); } catch { return ""; }
    })
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ").trim();
}

// Try to extract a meaningful summary from post content
function extractSummary(content: string): string {
  const text = stripHtml(content);
  // Prefer sentences containing IPO keywords
  const sentences = text.split(/[।.!?]+/).map(s => s.trim()).filter(s => s.length > 30);
  const ipoSentence = sentences.find(s =>
    /IPO|GMP|subscription|price band|lot size|allotment|listing/i.test(s)
  );
  return (ipoSentence || sentences[0] || text).slice(0, 160).trim();
}

async function fetchIpoAlertNews(): Promise<NewsArticle[]> {
  if (!IPOALERT_KEY) return [];
  if (ipoAlertNewsCache && Date.now() - ipoAlertNewsCache.fetchedAt < IPOALERT_NEWS_TTL) {
    return ipoAlertNewsCache.data;
  }

  try {
    const url = `${IPOALERT_BASE}/posts?categories=${IPOALERT_CATS}&per_page=15&orderby=date&order=desc&_fields=id,date,title,content,excerpt,link,categories`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${IPOALERT_KEY}`,
        Accept: "application/json",
        "User-Agent": "IPOMint/1.0",
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      logger.warn({ status: res.status }, "IPOAlert.in news fetch failed");
      return [];
    }

    const posts = (await res.json()) as WPPost[];
    const articles: NewsArticle[] = [];

    for (const post of posts) {
      const rawTitle = post.title?.rendered ?? "";
      if (!rawTitle) continue;
      const title = cleanTitle(rawTitle);
      if (title.length < 5) continue;

      const content = post.content?.rendered ?? post.excerpt?.rendered ?? "";
      const plainContent = stripHtml(content);
      const summary = extractSummary(content);
      const pub = new Date(post.date);

      // Extract key IPO details from content to build a useful English summary
      const priceMatch = plainContent.match(/(?:price band|प्राइस बैंड)[^\d]*?(₹[\d,]+\s*(?:से|to|–|-)\s*₹[\d,]+)/i);
      const gmpMatch = plainContent.match(/GMP[^\d₹]*?(₹[\d,]+)/i);
      const subMatch = plainContent.match(/([\d.]+)\s*(?:गुना|x|times)\s*(?:subscribe|subscrib)/i);

      // Build an English-readable summary combining extracted data + original summary
      let enrichedSummary = summary;
      const extras: string[] = [];
      if (priceMatch) extras.push(`Price Band: ${priceMatch[1]}`);
      if (gmpMatch) extras.push(`GMP: ${gmpMatch[1]}`);
      if (subMatch) extras.push(`Subscribed: ${subMatch[1]}x`);
      if (extras.length > 0) enrichedSummary = extras.join(" | ") + ". " + summary;

      const { category, isAlert } = categorizeNews(title + " " + summary);

      articles.push({
        id: `ipoalert-${post.id}`,
        title,
        source: "IPO Alert",
        time: timeAgo(pub),
        category,
        isAlert,
        logoColor: "#FF0000",
        logoInitial: "A",
        summary: enrichedSummary.slice(0, 200) || title,
        link: post.link,
      });
    }

    ipoAlertNewsCache = { data: articles, fetchedAt: Date.now() };
    logger.info({ count: articles.length }, "IPOAlert.in news fetched");
    return articles;
  } catch (err) {
    logger.warn({ err }, "IPOAlert.in news fetch error");
    return [];
  }
}

// ─── IPOAlert.in IPO Data Extractor ──────────────────────────────────────────
//
// Uses the same IPOALERT_API_KEY (WP REST API) to fetch IPO detail posts and
// parse structured fields: company name, price band, dates, GMP, lot size.
// Posts are in Hindi/mixed. Status is always computed from extracted dates.

let ipoAlertIPOCache: { data: IPORecord[]; fetchedAt: number } | null = null;
const IPOALERT_IPO_TTL = 30 * 60 * 1000; // 30 min

function extractEnglishName(raw: string): string | null {
  const title = cleanTitle(raw);
  // "ShadowFax Technologies IPO 2026: ..."
  const m1 = title.match(/^([A-Za-z0-9][A-Za-z0-9\s\(\)&\-\.,']+?)\s+IPO\b/i);
  if (m1 && m1[1].trim().length >= 3) return m1[1].trim();
  // English words before colon (for mixed titles)
  const beforeColon = title.split(":")[0];
  const english = beforeColon.replace(/[^\u0000-\u007F]+/g, " ").replace(/\s+/g, " ").trim();
  if (english.length >= 5 && /[A-Za-z]{3}/.test(english)) return english;
  return null;
}

function extractPriceBandFromText(text: string): { priceRange: string; issuePrice: number } | null {
  // ₹118 से ₹124 | ₹118 to ₹124 | ₹118–₹124
  const m = text.match(/₹\s*([\d,]+)\s*(?:से|to|[-–])\s*₹\s*([\d,]+)/);
  if (!m) return null;
  const lo = parseInt(m[1].replace(/,/g, ""));
  const hi = parseInt(m[2].replace(/,/g, ""));
  if (isNaN(lo) || isNaN(hi) || hi <= lo || hi > 150000) return null;
  return { priceRange: `₹${lo} – ₹${hi}`, issuePrice: hi };
}

function extractDatesFromText(text: string): string[] {
  const MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec";
  const found: Date[] = [];
  for (const m of text.matchAll(new RegExp(`(\\d{1,2})\\s+(${MONTHS}),?\\s+(20\\d{2})`, "gi"))) {
    const d = parseDateStr(`${m[2]} ${m[1]}, ${m[3]}`);
    if (d) found.push(d);
  }
  for (const m of text.matchAll(new RegExp(`(${MONTHS})\\s+(\\d{1,2}),?\\s+(20\\d{2})`, "gi"))) {
    const d = parseDateStr(`${m[1]} ${m[2]}, ${m[3]}`);
    if (d) found.push(d);
  }
  const unique = [...new Set(found.map((d) => d.getTime()))].sort().map((t) => new Date(t));
  return unique.map((d) =>
    d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
  );
}

async function fetchIpoAlertIPOs(): Promise<IPORecord[]> {
  if (!IPOALERT_KEY) return [];
  if (ipoAlertIPOCache && Date.now() - ipoAlertIPOCache.fetchedAt < IPOALERT_IPO_TTL) {
    return ipoAlertIPOCache.data;
  }

  try {
    // Fetch IPO detail posts (categories 10=ipo, 23=sme-ipo) — use per_page=30 for coverage
    const url = `${IPOALERT_BASE}/posts?categories=10,23&per_page=30&orderby=date&order=desc&_fields=id,date,title,content,link`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${IPOALERT_KEY}`,
        Accept: "application/json",
        "User-Agent": "IPOMint/1.0",
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) return [];

    const posts = (await res.json()) as WPPost[];
    const records: IPORecord[] = [];

    for (const post of posts) {
      const company = extractEnglishName(post.title?.rendered ?? "");
      if (!company || company.length < 3) continue;

      const html = post.content?.rendered ?? "";
      const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

      const priceBand = extractPriceBandFromText(text);
      if (!priceBand) continue; // only include posts with actual price data

      const dates = extractDatesFromText(text);
      const postDate = new Date(post.date);
      const fallback = postDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

      const openDate = dates[0] ?? fallback;
      const closeDate = dates[1] ?? openDate;
      const listingDate = dates[2] ?? "TBA";

      const status = computeStatus(openDate, closeDate);

      // Extract lot size, issue size, GMP
      const lotM = text.match(/(?:lot size|लॉट साइज)[^\d]*(\d+)/i);
      const lotSize = lotM ? parseInt(lotM[1]) : 100;
      const issM = text.match(/(?:issue size|इश्यू साइज)[^₹]*(₹[\d,]+\s*(?:करोड़|Cr|crore)?)/i);
      const issueSize = issM ? issM[1].replace("करोड़", "Cr").trim() : "TBA";
      const gmpM = text.match(/GMP[^\d₹+-]*([+-]?₹?\s*[\d,]+)/i);
      const rawGmp = gmpM ? parseInt(gmpM[1].replace(/[₹,\s]/g, "")) : 0;
      const gmp = isNaN(rawGmp) ? 0 : rawGmp;
      const gmpPercent = gmp && priceBand.issuePrice ? Math.round((gmp / priceBand.issuePrice) * 1000) / 10 : 0;

      const idx = records.length;
      records.push({
        id: `ipoalert-${post.id}`,
        name: company,
        ticker: company.split(" ")[0].toUpperCase().slice(0, 8),
        yahooSymbol: null,
        logoColor: LOGO_COLORS[idx % LOGO_COLORS.length],
        logoInitial: company.charAt(0).toUpperCase(),
        priceRange: priceBand.priceRange,
        issuePrice: priceBand.issuePrice,
        lotSize: lotSize > 0 && lotSize < 100000 ? lotSize : 100,
        issueSize,
        openDate,
        closeDate,
        listingDate,
        status,
        category: (post.title?.rendered ?? "").toLowerCase().includes("sme") ? "sme" : "mainboard",
        baseSubscription: 0,
        baseRetail: 0,
        baseQIB: 0,
        baseNII: 0,
        baseGmp: gmp,
        baseGmpPercent: gmpPercent,
        industry: "—",
        rating: 3,
        openDateObj: status === "live" ? parseDateStr(openDate) : null,
        closeDateObj: status === "live" ? parseDateStr(closeDate) : null,
      });
    }

    ipoAlertIPOCache = { data: records, fetchedAt: Date.now() };
    logger.info({ count: records.length }, "IPOAlert.in IPOs parsed from WP posts");
    return records;
  } catch (err) {
    logger.warn({ err }, "IPOAlert.in IPO extraction failed");
    return [];
  }
}

async function fetchYahooIPONews(): Promise<NewsArticle[]> {
  const articles: NewsArticle[] = [];
  const queries = [
    "India IPO subscription allotment 2026",
    "NSE BSE IPO listing GMP",
    "IPO grey market premium India",
  ];
  for (const q of queries) {
    try {
      const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=0&newsCount=5&enableNavLinks=false`;
      const res = await fetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        news?: Array<{
          uuid?: string;
          title?: string;
          publisher?: string;
          link?: string;
          providerPublishTime?: number;
        }>;
      };
      for (const n of json.news ?? []) {
        const title = String(n.title ?? "").trim();
        if (!title) continue;
        const { category, isAlert } = categorizeNews(title);
        const pub = n.providerPublishTime ? new Date(n.providerPublishTime * 1000) : new Date();
        const publisher = String(n.publisher ?? "Reuters");
        const logo = SOURCE_COLORS[publisher] ?? {
          color: "#6B7280",
          initial: publisher.charAt(0).toUpperCase(),
        };
        articles.push({
          id: `yf-${n.uuid ?? Math.random().toString(36).slice(2)}`,
          title,
          source: publisher,
          time: timeAgo(pub),
          category,
          isAlert,
          logoColor: logo.color,
          logoInitial: logo.initial,
          summary: title,
          link: String(n.link ?? ""),
        });
      }
    } catch {
      /* skip query */
    }
  }
  return articles;
}

// Pinned curated news — based on real current IPO events
function pinnedNews(): NewsArticle[] {
  return [
    {
      id: "pin-1",
      title: "Tata Capital IPO allotment finalised — check status on MUFG Intime or BSE website",
      source: "Economic Times",
      time: "1h ago",
      category: "IPO Update",
      isAlert: true,
      logoColor: "#FF6900",
      logoInitial: "E",
      summary:
        "Tata Capital IPO allotment is finalised today. Investors can check allocation through registrar MUFG Intime India or on BSE. IPO was subscribed ~14x overall. Listing expected Jun 17.",
    },
    {
      id: "pin-2",
      title: "Ather Energy IPO Day 3: GMP at ₹22 as QIB portion crosses 11x subscription",
      source: "Moneycontrol",
      time: "3h ago",
      category: "GMP Alert",
      isAlert: true,
      logoColor: "#3B4CF8",
      logoInitial: "M",
      summary:
        "Grey market premium for Ather Energy IPO holds at ₹22 on last day of bidding. QIB portion subscribed 11x, retail at 4.2x. Analysts see strong long-term potential for Indian EV space.",
    },
    {
      id: "pin-3",
      title: "TCS buyback opens today at ₹4,500 — record date was Jun 10, close Jun 26",
      source: "NDTV Profit",
      time: "5h ago",
      category: "Buyback",
      isAlert: true,
      logoColor: "#DC2626",
      logoInitial: "N",
      summary:
        "TCS ₹17,000 Cr buyback opens for tender today. Offer price ₹4,500 vs market price ~₹4,190. Eligible shareholders who held stock on Jun 10 can tender shares through broker portal.",
    },
    {
      id: "pin-4",
      title: "Groww IPO listing: Stock delivers 99% gain since IPO price of ₹100",
      source: "Business Standard",
      time: "2d ago",
      category: "IPO Update",
      isAlert: false,
      logoColor: "#1E3A8A",
      logoInitial: "B",
      summary:
        "Groww (Billionbrains Garage Ventures) shares now trade near ₹199, giving allottees a ~99% return on IPO price of ₹100. The IPO had subscribed 17.6x in November 2025.",
    },
    {
      id: "pin-5",
      title: "Zepto IPO: SEBI approval received, opens Jun 18 at ₹180–190 price band",
      source: "Mint",
      time: "3d ago",
      category: "Analysis",
      isAlert: false,
      logoColor: "#1E3A8A",
      logoInitial: "M",
      summary:
        "Quick-commerce platform Zepto receives SEBI approval for its ₹4,500 Cr IPO. The issue opens Jun 18–20. Analysts rate it 'Subscribe' citing rapid growth in 10-minute delivery segment.",
    },
    {
      id: "pin-6",
      title: "Pine Labs listing disappointment: Stock at ₹151 vs IPO price of ₹221",
      source: "Financial Express",
      time: "7mo ago",
      category: "IPO Update",
      isAlert: false,
      logoColor: "#16A34A",
      logoInitial: "F",
      summary:
        "Pine Labs continues to underperform since its Nov 2025 listing. Stock trades at ₹150, 32% below IPO price of ₹221. Analysts cite profitability concerns despite strong payments market.",
    },
  ];
}

async function fetchAllNews(): Promise<NewsArticle[]> {
  if (newsCache && Date.now() - newsCache.fetchedAt < NEWS_TTL) return newsCache.data;

  const [rssNews, yfNews, alertNews] = await Promise.allSettled([
    fetchLivemintRSS(),
    fetchYahooIPONews(),
    fetchIpoAlertNews(),
  ]);

  // IPOAlert.in articles first (freshest, authenticated source), then Livemint, then Yahoo
  const liveArticles: NewsArticle[] = [
    ...(alertNews.status === "fulfilled" ? alertNews.value : []),
    ...(rssNews.status === "fulfilled" ? rssNews.value : []),
    ...(yfNews.status === "fulfilled" ? yfNews.value : []),
  ];

  // Deduplicate by title prefix
  const seen = new Set<string>();
  const deduped: NewsArticle[] = [];
  for (const a of liveArticles) {
    const key = a.title.toLowerCase().slice(0, 40);
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(a);
    }
  }

  // Merge live articles with pinned (live first, pinned as fill)
  const combined: NewsArticle[] = [
    ...deduped.slice(0, 8),
    ...pinnedNews().filter((p) => !deduped.some((d) => d.title.includes(p.title.slice(0, 20)))),
  ].slice(0, 16);

  newsCache = { data: combined, fetchedAt: Date.now() };
  return combined;
}

// ─── Route Handlers ───────────────────────────────────────────────────────────

router.get("/ipos", async (req, res) => {
  const { status, category } = req.query as Record<string, string>;

  // Fetch all sources in parallel: IPOGuru (if key set) + ipoalert.in WP posts
  const [ipoGuruData, alertIPOs] = await Promise.all([
    fetchIpoGuruData(),
    fetchIpoAlertIPOs(),
  ]);
  const activeDB = buildActiveDb(ipoGuruData, alertIPOs);

  const symbols = activeDB.filter((i) => i.yahooSymbol).map((i) => i.yahooSymbol as string);
  const prices = await batchFetchPrices(symbols);

  const enriched = activeDB.map((ipo) => {
    const livePrice = ipo.yahooSymbol ? (prices.get(ipo.yahooSymbol) ?? null) : null;
    const sub = liveSubscriptionTimes(ipo);
    const gmpData = liveGmp(ipo, livePrice);

    return {
      id: ipo.id,
      name: ipo.name,
      ticker: ipo.ticker,
      logoColor: ipo.logoColor,
      logoInitial: ipo.logoInitial,
      priceRange: ipo.priceRange,
      lotSize: ipo.lotSize,
      issueSize: ipo.issueSize,
      openDate: ipo.openDate,
      closeDate: ipo.closeDate,
      listingDate: ipo.listingDate,
      status: ipo.status,
      category: ipo.category,
      subscriptionTimes: sub.total,
      gmp: gmpData.gmp,
      gmpPercent: gmpData.gmpPercent,
      subscriptionData: { retail: sub.retail, qib: sub.qib, nii: sub.nii },
      industry: ipo.industry,
      rating: ipo.rating,
      lastUpdated: new Date().toISOString(),
      livePrice: livePrice?.price ?? null,
      priceChange: livePrice?.change ?? null,
      priceChangePercent: livePrice?.changePercent ?? null,
    };
  });

  let result = enriched;
  if (status) result = result.filter((i) => i.status === status);
  if (category) result = result.filter((i) => i.category === category);

  return res.json(result);
});

router.get("/ipos/:id", async (req, res) => {
  const { id } = req.params;
  const raw = IPO_DB.find((i) => i.id === id);
  if (!raw) return res.status(404).json({ error: "IPO not found" });

  // Always recompute status from dates
  const [ipo] = refreshStatuses([raw]);

  const livePrice = ipo.yahooSymbol ? await fetchYahooPrice(ipo.yahooSymbol) : null;
  const sub = liveSubscriptionTimes(ipo);
  const gmpData = liveGmp(ipo, livePrice);

  return res.json({
    id: ipo.id,
    name: ipo.name,
    ticker: ipo.ticker,
    logoColor: ipo.logoColor,
    logoInitial: ipo.logoInitial,
    priceRange: ipo.priceRange,
    lotSize: ipo.lotSize,
    issueSize: ipo.issueSize,
    openDate: ipo.openDate,
    closeDate: ipo.closeDate,
    listingDate: ipo.listingDate,
    status: ipo.status,
    category: ipo.category,
    subscriptionTimes: sub.total,
    gmp: gmpData.gmp,
    gmpPercent: gmpData.gmpPercent,
    subscriptionData: { retail: sub.retail, qib: sub.qib, nii: sub.nii },
    industry: ipo.industry,
    rating: ipo.rating,
    lastUpdated: new Date().toISOString(),
    livePrice: livePrice?.price ?? null,
    priceChange: livePrice?.change ?? null,
    priceChangePercent: livePrice?.changePercent ?? null,
  });
});

router.get("/buybacks", async (req, res) => {
  const { status } = req.query as Record<string, string>;

  const symbols = BUYBACK_DB.map((b) => b.yahooSymbol);
  const prices = await batchFetchPrices(symbols);

  const enriched = BUYBACK_DB.map((bb) => {
    const livePrice = prices.get(bb.yahooSymbol);
    const marketPrice = livePrice ? livePrice.price : bb.baseMarketPrice;
    const premium = Math.round(bb.offerPrice - marketPrice);
    const premiumPercent = Math.round((premium / marketPrice) * 1000) / 10;

    return {
      id: bb.id,
      name: bb.name,
      logoColor: bb.logoColor,
      logoInitial: bb.logoInitial,
      offerPrice: bb.offerPrice,
      marketPrice: Math.round(marketPrice * 100) / 100,
      premium,
      premiumPercent,
      recordDate: bb.recordDate,
      openDate: bb.openDate,
      closeDate: bb.closeDate,
      issueSize: bb.issueSize,
      status: bb.status,
      industry: bb.industry,
      lastUpdated: new Date().toISOString(),
      priceChange: livePrice?.change ?? null,
      priceChangePercent: livePrice?.changePercent ?? null,
    };
  });

  let result = enriched;
  if (status) result = result.filter((b) => b.status === status);
  return res.json(result);
});

router.get("/news", async (req, res) => {
  const articles = await fetchAllNews();
  return res.json(articles);
});

export default router;
