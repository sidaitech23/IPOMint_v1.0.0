/**
 * Shared robust sorting utility for IPO Mint.
 * Handles space-separated date strings (e.g. "01 Sept 2026", "29 Aug 2026"), ISO dates ("2026-09-01"),
 * and TBA/null fallbacks without mutating state.
 */

export function parseIpoDate(dateStr: string | null | undefined): Date | null {
  if (!dateStr || typeof dateStr !== "string") return null;
  const s = dateStr.trim();
  if (!s || s.toUpperCase() === "TBA") return null;

  // 1. Try standard JS Date.parse (e.g. ISO format "2026-09-01")
  const ts = Date.parse(s);
  if (!isNaN(ts)) return new Date(ts);

  // 2. Handle Indian financial date strings (e.g. "01 Sept 2026", "29 Aug 2026", "1 Sept 2026")
  const parts = s.split(/\s+/);
  if (parts.length >= 3) {
    const day = parseInt(parts[0], 10);
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const monthStr = parts[1].toLowerCase().slice(0, 3);
    const monthIdx = months.indexOf(monthStr);
    const year = parseInt(parts[2], 10);

    if (monthIdx !== -1 && !isNaN(day) && !isNaN(year)) {
      return new Date(year, monthIdx, day);
    }
  }

  return null;
}

export function getIpoTimestamp(dateStr: string | null | undefined): number | null {
  const d = parseIpoDate(dateStr);
  return d ? d.getTime() : null;
}

/**
 * 1. UPCOMING SORT: Nearest opening IPO first (openDate ASC)
 * Valid open dates appear first; TBA/null dates pushed to the end.
 * Tie-breaker: closeDate ASC -> name ASC
 */
export function sortUpcomingIpos(ipos: any[]): any[] {
  return [...ipos].sort((a, b) => {
    const timeA = getIpoTimestamp(a.openDate);
    const timeB = getIpoTimestamp(b.openDate);

    if (timeA !== null && timeB !== null) {
      if (timeA !== timeB) return timeA - timeB;
      const closeA = getIpoTimestamp(a.closeDate) ?? Infinity;
      const closeB = getIpoTimestamp(b.closeDate) ?? Infinity;
      if (closeA !== closeB) return closeA - closeB;
      return (a.name || "").localeCompare(b.name || "");
    }

    if (timeA !== null) return -1;
    if (timeB !== null) return 1;
    return (a.name || "").localeCompare(b.name || "");
  });
}

/**
 * 2. LIVE SORT: Closing soonest first (closeDate ASC)
 * Valid close dates appear first; TBA/null dates pushed to the end.
 * Tie-breaker: openDate ASC -> name ASC
 */
export function sortLiveIpos(ipos: any[]): any[] {
  return [...ipos].sort((a, b) => {
    const timeA = getIpoTimestamp(a.closeDate);
    const timeB = getIpoTimestamp(b.closeDate);

    if (timeA !== null && timeB !== null) {
      if (timeA !== timeB) return timeA - timeB;
      const openA = getIpoTimestamp(a.openDate) ?? Infinity;
      const openB = getIpoTimestamp(b.openDate) ?? Infinity;
      if (openA !== openB) return openA - openB;
      return (a.name || "").localeCompare(b.name || "");
    }

    if (timeA !== null) return -1;
    if (timeB !== null) return 1;
    return (a.name || "").localeCompare(b.name || "");
  });
}

/**
 * 3. CLOSED SORT: Most recently closed/listed first (listingDate/closeDate DESC)
 * Valid dates appear first; TBA/null dates pushed to the end.
 * Tie-breaker: name ASC
 */
export function sortClosedIpos(ipos: any[]): any[] {
  return [...ipos].sort((a, b) => {
    const dateA = a.listingDate && a.listingDate !== "TBA" ? a.listingDate : a.closeDate;
    const dateB = b.listingDate && b.listingDate !== "TBA" ? b.listingDate : b.closeDate;

    const timeA = getIpoTimestamp(dateA);
    const timeB = getIpoTimestamp(dateB);

    if (timeA !== null && timeB !== null) {
      if (timeA !== timeB) return timeB - timeA;
      return (a.name || "").localeCompare(b.name || "");
    }

    if (timeA !== null) return -1;
    if (timeB !== null) return 1;
    return (a.name || "").localeCompare(b.name || "");
  });
}

/**
 * Master sort function compatible with existing callers
 */
export function sortIposByStatus(ipos: any[], statusFilter: string): any[] {
  if (!Array.isArray(ipos)) return [];

  const filterKey = statusFilter.toLowerCase();
  if (filterKey === "upcoming") {
    return sortUpcomingIpos(ipos);
  }
  if (filterKey === "live") {
    return sortLiveIpos(ipos);
  }
  if (filterKey === "closed") {
    return sortClosedIpos(ipos);
  }

  return ipos;
}

/**
 * Complete filter & sort pipeline for Mainboard and SME tabs
 */
export function filterAndSortIpos(
  ipos: any[],
  statusFilter: string,
  typeFilter?: "Mainboard" | "SME"
): any[] {
  if (!Array.isArray(ipos)) return [];

  let filtered = ipos;

  // Type Filter
  if (typeFilter) {
    const targetType = typeFilter.toLowerCase();
    filtered = filtered.filter((i) => (i.type || "Mainboard").toLowerCase() === targetType);
  }

  // Status Filter
  const statusKey = statusFilter.toLowerCase();
  if (statusKey === "upcoming") {
    filtered = filtered.filter((i) => i.status === "upcoming");
    return sortUpcomingIpos(filtered);
  }

  if (statusKey === "live") {
    filtered = filtered.filter((i) => i.status === "live");
    return sortLiveIpos(filtered);
  }

  if (statusKey === "closed") {
    filtered = filtered.filter((i) => i.status === "closed" || i.status === "listed");
    return sortClosedIpos(filtered);
  }

  return sortIposByStatus(filtered, statusKey);
}

/**
 * Contextual status badge calculator for IPOCards based on real date diffs
 */
export function getContextStatus(ipo: any, colors?: any) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const openDate = parseIpoDate(ipo.openDate);
  const closeDate = parseIpoDate(ipo.closeDate);

  if (ipo.status === "live") {
    if (closeDate) {
      const diffTime = closeDate.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      if (diffDays === 0) {
        return { label: "Closing Today", color: "#D97706", bg: "#FEF3C7", isLive: true };
      }
      if (diffDays === 1) {
        return { label: "Closes Tomorrow", color: colors?.primary || "#10B981", bg: colors?.primarySoft || "#D1FAE5", isLive: true };
      }
      if (diffDays > 1) {
        return { label: `Closes in ${diffDays} Days`, color: colors?.primary || "#10B981", bg: colors?.primarySoft || "#D1FAE5", isLive: true };
      }
    }
    return { label: "● LIVE", color: colors?.primary || "#10B981", bg: colors?.primarySoft || "#D1FAE5", isLive: true };
  }

  if (ipo.status === "upcoming") {
    if (openDate) {
      const diffTime = openDate.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      if (diffDays === 0) {
        return { label: "Opens Today", color: "#D97706", bg: "#FEF3C7" };
      }
      if (diffDays === 1) {
        return { label: "Opens Tomorrow", color: "#D97706", bg: "#FEF3C7" };
      }
      if (diffDays > 1) {
        return { label: `Opens in ${diffDays} Days`, color: "#D97706", bg: "#FEF3C7" };
      }
    }
    return { label: "UPCOMING", color: "#D97706", bg: "#FEF3C7" };
  }

  // Closed or Listed
  if (ipo.status === "listed" && ipo.listingDate && ipo.listingDate !== "TBA") {
    return { label: `Listed ${ipo.listingDate}`, color: colors?.textSecondary || "#64748B", bg: colors?.muted || "#F1F5F9" };
  }
  if (ipo.closeDate && ipo.closeDate !== "TBA") {
    return { label: `Closed ${ipo.closeDate}`, color: colors?.textSecondary || "#64748B", bg: colors?.muted || "#F1F5F9" };
  }

  return { label: "CLOSED", color: colors?.textSecondary || "#64748B", bg: colors?.muted || "#F1F5F9" };
}
