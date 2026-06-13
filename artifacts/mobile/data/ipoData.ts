export type IPOStatus = "upcoming" | "live" | "closed";
export type IPOCategory = "mainboard" | "sme";

export interface IPO {
  id: string;
  name: string;
  ticker: string;
  logoColor: string;
  logoInitial: string;
  priceRange: string;
  lotSize: number;
  issueSize: string;
  openDate: string;
  closeDate: string;
  listingDate: string;
  status: IPOStatus;
  category: IPOCategory;
  subscriptionTimes: number;
  gmp: number;
  gmpPercent: number;
  subscriptionData: {
    retail: number;
    qib: number;
    nii: number;
  };
  industry: string;
  rating: number;
  isFavorite?: boolean;
}

export const IPOS: IPO[] = [
  {
    id: "1",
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
  },
  {
    id: "2",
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
  },
  {
    id: "3",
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
  },
  {
    id: "4",
    name: "Bajaj Housing",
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
  },
  {
    id: "5",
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
  },
  {
    id: "6",
    name: "NTPC Green",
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
  },
  {
    id: "7",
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
  },
  {
    id: "8",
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
  },
];

export interface Buyback {
  id: string;
  name: string;
  logoColor: string;
  logoInitial: string;
  offerPrice: number;
  marketPrice: number;
  premium: number;
  premiumPercent: number;
  recordDate: string;
  openDate: string;
  closeDate: string;
  issueSize: string;
  status: "open" | "upcoming" | "closed";
  industry: string;
}

export const BUYBACKS: Buyback[] = [
  {
    id: "b1",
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
  },
  {
    id: "b2",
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
  },
  {
    id: "b3",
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
  },
  {
    id: "b4",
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
  },
];

export interface NewsItem {
  id: string;
  title: string;
  source: string;
  time: string;
  category: string;
  isAlert: boolean;
  logoColor: string;
  logoInitial: string;
  summary: string;
}

export const NEWS: NewsItem[] = [
  {
    id: "n1",
    title: "Swiggy IPO Day 2: Subscription crosses 3.6x; QIB leads the charge",
    source: "Economic Times",
    time: "2h ago",
    category: "IPO Update",
    isAlert: true,
    logoColor: "#FF6900",
    logoInitial: "E",
    summary: "Swiggy's IPO has been subscribed 3.6 times on day 2, with QIBs showing strong interest at 5.4x.",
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
    summary: "Market regulator introduces new disclosure requirements for IPO pricing justification.",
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
    summary: "Grey market premium for FirstCry.com IPO surges, indicating strong investor demand.",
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
    summary: "While fundamentals look strong, stretched valuations raise questions. Analysts rate it a 'subscribe for long term'.",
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
    summary: "TCS launches its ₹17,000 Cr buyback at ₹4,500 per share. Check your eligibility and apply now.",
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
    summary: "Small and medium enterprise IPOs continue to attract retail investors with outsized returns.",
  },
];
