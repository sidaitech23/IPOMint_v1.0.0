export const MONTH_MAP: Record<string, number> = {
  jan:0, feb:1, mar:2, apr:3, may:4, jun:5,
  jul:6, aug:7, sep:8, oct:9, nov:10, dec:11,
  january:0, february:1, march:2, april:3, june:5,
  july:6, august:7, september:8, october:9, november:10, december:11,
};

/**
 * Parse any date string ipowatch.in returns into a JS Date.
 * Handles: "25 Jun 2026", "25-Jun-2026", "Jun 25, 2026",
 *          "25/06/2026", "2026-06-25", "TBA", "-", ""
 * Returns null for unparseable / TBA / empty strings.
 */
export function parseIpoDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const t = s.trim();
  if (!t || t === "TBA" || t === "-" || t === "—" || t === "N/A" || t === "0") return null;

  // ISO: 2026-06-25
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
    const d = new Date(t + "T00:00:00");
    return isNaN(d.getTime()) ? null : d;
  }

  // DD Mon YYYY  or  DD-Mon-YYYY
  const m1 = t.match(/^(\d{1,2})[\s\-]([A-Za-z]+)[\s\-,]*(\d{4})$/);
  if (m1) {
    const mon = MONTH_MAP[m1[2].toLowerCase().slice(0, 3)];
    if (mon !== undefined)
      return new Date(parseInt(m1[3]), mon, parseInt(m1[1]));
  }

  // Mon DD, YYYY  or  Mon DD YYYY
  const m2 = t.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s*(\d{4})$/);
  if (m2) {
    const mon = MONTH_MAP[m2[1].toLowerCase().slice(0, 3)];
    if (mon !== undefined)
      return new Date(parseInt(m2[3]), mon, parseInt(m2[2]));
  }

  // DD/MM/YYYY
  const m3 = t.match(/^(\d{1,2})\/(\d{2})\/(\d{4})$/);
  if (m3) return new Date(parseInt(m3[3]), parseInt(m3[2]) - 1, parseInt(m3[1]));

  // MM/DD/YYYY (American fallback)
  const m4 = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m4) {
    const d = new Date(parseInt(m4[3]), parseInt(m4[1]) - 1, parseInt(m4[2]));
    return isNaN(d.getTime()) ? null : d;
  }

  // Native parse as last resort
  const d = new Date(t);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Format a date as "25 Jun 2026" display string.
 * Returns "TBA" if date is null.
 */
export function formatIpoDate(d: Date | null): string {
  if (!d) return "TBA";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric"
  });
}

/**
 * Compute the LIVE status of an IPO right now based on its dates.
 * This must be called at READ TIME, not at scrape time.
 *
 * Status rules (IST-aware):
 *   listed   → listingDate exists AND today >= listingDate
 *   live     → openDate exists AND today >= openDate
 *              AND closeDate exists AND today <= closeDate (end of day)
 *   closed   → closeDate exists AND today > closeDate
 *              AND listingDate is TBA or in the future
 *   upcoming → openDate is in the future OR all dates are TBA
 */
export function computeLiveStatus(
  openDate: string | null,
  closeDate: string | null,
  listingDate: string | null
): "upcoming" | "live" | "closed" | "listed" {
  const now     = new Date();
  // Use IST midnight for date comparisons
  const todayIST = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  todayIST.setHours(0, 0, 0, 0);

  const open    = parseIpoDate(openDate);
  const close   = parseIpoDate(closeDate);
  const listing = parseIpoDate(listingDate);

  // listed: listing date is today or past
  if (listing) {
    const listDay = new Date(listing);
    listDay.setHours(0, 0, 0, 0);
    if (todayIST >= listDay) return "listed";
  }

  // live: today is on or after open date AND on or before close date (full day)
  if (open && close) {
    const openDay  = new Date(open);  openDay.setHours(0, 0, 0, 0);
    const closeEnd = new Date(close); closeEnd.setHours(23, 59, 59, 999);
    if (todayIST >= openDay && now <= closeEnd) return "live";
  }

  // closed: close date has passed
  if (close) {
    const closeDay = new Date(close); closeDay.setHours(0, 0, 0, 0);
    if (todayIST > closeDay) return "closed";
  }

  return "upcoming";
}
