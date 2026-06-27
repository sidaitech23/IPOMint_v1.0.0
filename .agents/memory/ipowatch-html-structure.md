---
name: ipowatch.in HTML structure
description: Real table column headers and URL structure for ipowatch.in scraping (confirmed working from cloud as of June 2026)
---

## URLs that work from cloud (HTTP 200)
- `https://ipowatch.in/upcoming-ipo/` — 3 tables on page
- `https://ipowatch.in/sme-ipo/` — 1 table, historical listed SME IPOs

## URLs that do NOT exist (404)
- `/ipo-subscription-status-live/`
- `/ipo-subscription-status-live-today/`

## /upcoming-ipo/ Table structure

**Table 0 — Mainboard IPOs (current upcoming/open/recently closed)**
Headers: `["Company","IPO Date","IPO Size","IPO Price Band","Application"]`
- nameCol: "Company"
- dateCol: "IPO Date" → range format "DD-DD Month" (e.g. "1-3 July")
- sizeCol: "IPO Size" (e.g. "₹439.50 Cr.")
- priceCol: "IPO Price Band" (e.g. "₹161 to ₹170")

**Table 1 — SME IPOs (current upcoming/open)**
Headers: `["IPO","Date","IPO Size","IPO Price Band","Platform","Application"]`
- nameCol: "IPO"
- dateCol: "Date" → same range format
- platformCol: "Platform" → "NSE SME" or "BSE SME" (determines type=SME and exchange)

**Table 2 — Speculative future IPOs (SKIP)**
Headers: `["Company Name","IPO Date","Price Band","IPO Size","DRHP/RHP"]`
- Detected by DRHP/RHP column presence
- Rows have date="2026" (year only) and price="TBA" — skip all

## /sme-ipo/ Table structure

**Table 0 — Historical listed SME IPOs**
Headers: `["Company Name","Open Date","Close Date","IPO Size (Cr.)","Price Band","GMP","Listing Price","Listing Gain"]`
- Dates in "Mon DD, YYYY" format (e.g. "Dec 31, 2025")
- GMP: "₹14" → parse as float
- Listing Price present → IPO has listed → set listingDate = closeDate + 6 days

## Date range format: "DD-DD Month"
- "1-3 July" → open: 1 Jul, close: 3 Jul (same month)
- "29-1 July" → open: 29 Jun, close: 1 Jul (startDay > endDay → open is previous month)
- "30-2 July" → open: 30 Jun, close: 2 Jul

Year logic: if endMonth < currentMonth → endYear = currentYear + 1 (wraps to next year)

## colIdx() pattern (critical)
NEVER use fixed column indexes. Always use:
```typescript
function colIdx(headers: string[], ...keywords: string[]): number {
  for (const kw of keywords) {
    const i = headers.findIndex(h => h.toLowerCase().includes(kw.toLowerCase()));
    if (i >= 0) return i;
  }
  return -1;
}
```

## Result (June 2026)
- mainboard: 32, sme: 357, total: 389
- 1 live IPO (CSM Technologies, Jun 24-29)
- 26 upcoming Mainboard, 5 closed Mainboard

**Why:** ipowatch.in page structure changes; header-text column detection is resilient to column order changes. Fixed indexes broke silently when a new column was added.
