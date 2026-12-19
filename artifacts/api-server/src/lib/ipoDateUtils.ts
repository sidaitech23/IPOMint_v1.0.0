export const MONTH_MAP: Record<string, number> = {
  jan:0, feb:1, mar:2, apr:3, may:4, jun:5,
  jul:6, aug:7, sep:8, sept:8, oct:9, nov:10, dec:11,
  january:0, february:1, march:2, april:3, june:5,
  july:6, august:7, september:8, october:9, november:10, december:11,
};

/**
 * Official Indian Stock Exchange (NSE / BSE) Trading Holidays
 * Sources: NSE & BSE Official Holiday Calendars (2024, 2025, 2026, 2027)
 */
export const INDIAN_EXCHANGE_HOLIDAYS: Record<string, string> = {
  // 2024
  "2024-01-22": "Ram Mandir Pran Pratishtha (Special Holiday)",
  "2024-01-26": "Republic Day",
  "2024-03-08": "Mahashivratri",
  "2024-03-25": "Holi",
  "2024-03-29": "Good Friday",
  "2024-04-11": "Id-Ul-Fitr (Ramzan Id)",
  "2024-04-17": "Ram Navami",
  "2024-05-01": "Maharashtra Day",
  "2024-05-20": "General Parliamentary Elections (Mumbai)",
  "2024-06-17": "Bakri Id",
  "2024-07-17": "Muharram",
  "2024-08-15": "Independence Day",
  "2024-10-02": "Mahatma Gandhi Jayanti",
  "2024-11-01": "Diwali Laxmi Pujan",
  "2024-11-15": "Gurunanak Jayanti",
  "2024-11-20": "Maharashtra Assembly General Election",
  "2024-12-25": "Christmas",

  // 2025
  "2025-01-26": "Republic Day",
  "2025-02-26": "Mahashivratri",
  "2025-03-14": "Holi",
  "2025-03-31": "Id-Ul-Fitr",
  "2025-04-10": "Mahavir Jayanti",
  "2025-04-14": "Dr. B.R. Ambedkar Jayanti",
  "2025-04-18": "Good Friday",
  "2025-05-01": "Maharashtra Day",
  "2025-06-07": "Bakri Id",
  "2025-07-06": "Muharram",
  "2025-08-15": "Independence Day",
  "2025-08-27": "Ganesh Chaturthi",
  "2025-10-02": "Mahatma Gandhi Jayanti / Dussehra",
  "2025-10-21": "Diwali Laxmi Pujan",
  "2025-10-22": "Diwali Balipratipada",
  "2025-11-05": "Gurunanak Jayanti",
  "2025-12-25": "Christmas",

  // 2026
  "2026-01-26": "Republic Day",
  "2026-02-15": "Mahashivratri",
  "2026-03-03": "Holi",
  "2026-03-20": "Id-Ul-Fitr",
  "2026-04-03": "Good Friday",
  "2026-04-14": "Dr. Ambedkar Jayanti",
  "2026-05-01": "Maharashtra Day",
  "2026-05-27": "Bakri Id",
  "2026-06-25": "Muharram",
  "2026-08-15": "Independence Day",
  "2026-09-14": "Ganesh Chaturthi",
  "2026-10-02": "Mahatma Gandhi Jayanti",
  "2026-10-20": "Dussehra",
  "2026-11-08": "Diwali Laxmi Pujan",
  "2026-11-09": "Diwali Balipratipada",
  "2026-11-24": "Gurunanak Jayanti",
  "2026-12-25": "Christmas",

  // 2027
  "2027-01-26": "Republic Day",
  "2027-03-06": "Mahashivratri",
  "2027-03-23": "Holi",
  "2027-03-26": "Good Friday",
  "2027-04-14": "Dr. Ambedkar Jayanti",
  "2027-05-01": "Maharashtra Day",
  "2027-08-15": "Independence Day",
  "2027-10-02": "Mahatma Gandhi Jayanti",
  "2027-10-11": "Dussehra",
  "2027-10-29": "Diwali Laxmi Pujan",
  "2027-11-14": "Gurunanak Jayanti",
  "2027-12-25": "Christmas",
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

  // Explicit formats only: never let V8 infer a year or roll invalid days.
  const make = (year: number, month: number, day: number): Date | null => {
    if (year < 2020 || year > 2035 || month < 0 || month > 11) return null;
    const d = new Date(Date.UTC(year, month, day));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month || d.getUTCDate() !== day) return null;
    return d;
  };
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return make(+m[1], +m[2] - 1, +m[3]);
  m = t.match(/^(\d{1,2})[\s-]([A-Za-z]+)[\s,-]+(\d{4})$/);
  if (m) return make(+m[3], MONTH_MAP[m[2].toLowerCase()], +m[1]);
  m = t.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/);
  if (m) return make(+m[3], MONTH_MAP[m[1].toLowerCase()], +m[2]);
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return make(+m[3], +m[2] - 1, +m[1]);
  return null;
}

/**
 * Format a date as "25 Jun 2026" display string.
 * Returns "TBA" if date is null.
 */
export function formatIpoDate(d: Date | null): string {
  if (!d) return "TBA";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata"
  });
}

/**
 * Return current date and time in Asia/Kolkata timezone.
 */
export function getCurrentIST(): Date {
  return new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
}

export interface ISTDateComponents {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  dayOfWeek: number; // 0=Sunday, 1=Monday, ..., 6=Saturday
  dayName: string;
  hours: number; // 0-23
  minutes: number; // 0-59
  seconds: number; // 0-59
  dateKey: string; // "YYYY-MM-DD"
  timeKey: string; // "HH:mm:ss"
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Extract exact date/time components in Asia/Kolkata timezone regardless of host system timezone.
 */
export function getISTComponents(date: Date = new Date()): ISTDateComponents {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    hour12: false,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  });

  const parts = formatter.formatToParts(date);
  const partMap: Record<string, string> = {};
  for (const p of parts) {
    partMap[p.type] = p.value;
  }

  const year = parseInt(partMap["year"], 10);
  const month = parseInt(partMap["month"], 10);
  const day = parseInt(partMap["day"], 10);
  let hours = parseInt(partMap["hour"], 10);
  if (hours === 24) hours = 0; // Some ICU formatters use 24 for midnight
  const minutes = parseInt(partMap["minute"], 10);
  const seconds = parseInt(partMap["second"], 10);

  // Derive day of week in IST using ISO-constructed date
  const istDateObj = new Date(Date.UTC(year, month - 1, day, hours, minutes, seconds));
  const dayOfWeek = istDateObj.getUTCDay();

  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  const hh = String(hours).padStart(2, "0");
  const min = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  return {
    year,
    month,
    day,
    dayOfWeek,
    dayName: DAY_NAMES[dayOfWeek],
    hours,
    minutes,
    seconds,
    dateKey: `${year}-${mm}-${dd}`,
    timeKey: `${hh}:${min}:${ss}`,
  };
}

/**
 * Check if a given date is an official Indian Stock Exchange trading holiday.
 */
export function isExchangeHoliday(dateOrDateStr: Date | string = new Date()): { isHoliday: boolean; holidayName: string | null } {
  let dateKey: string;
  if (typeof dateOrDateStr === "string") {
    const parsed = parseIpoDate(dateOrDateStr);
    if (!parsed) return { isHoliday: false, holidayName: null };
    const ist = getISTComponents(parsed);
    dateKey = ist.dateKey;
  } else {
    const ist = getISTComponents(dateOrDateStr);
    dateKey = ist.dateKey;
  }

  const holidayName = INDIAN_EXCHANGE_HOLIDAYS[dateKey];
  return {
    isHoliday: Boolean(holidayName),
    holidayName: holidayName || null,
  };
}

/**
 * Check if a date is a trading day on Indian exchanges (Monday - Friday and not a holiday).
 */
export function isTradingDay(date: Date = new Date()): boolean {
  const ist = getISTComponents(date);
  if (ist.dayOfWeek === 0 || ist.dayOfWeek === 6) {
    return false; // Weekend (Saturday/Sunday)
  }
  const holiday = isExchangeHoliday(date);
  return !holiday.isHoliday;
}

/**
 * Check if the current date is within the IPO application window.
 * Retail applicants can submit ASBA / UPI applications 24x7 during this calendar window.
 */
export function isOpenForApplication(
  openDate: string | null,
  closeDate: string | null,
  now: Date = new Date()
): boolean {
  const open = parseIpoDate(openDate);
  const close = parseIpoDate(closeDate);
  if (!open || !close) return false;

  const istNow = getISTComponents(now);
  const istOpen = getISTComponents(open);
  const istClose = getISTComponents(close);

  // Compare YYYY-MM-DD
  return istNow.dateKey >= istOpen.dateKey && istNow.dateKey <= istClose.dateKey;
}

/**
 * Backward compatibility alias for isWithinSubscriptionWindow
 */
export function isWithinSubscriptionWindow(
  openDate: string | null,
  closeDate: string | null
): boolean {
  return isOpenForApplication(openDate, closeDate);
}

export type BiddingSessionStatus = 
  | "active" 
  | "bidding_closed_for_day" 
  | "weekend_closed" 
  | "holiday_closed" 
  | "issue_not_started" 
  | "issue_closed";

export interface BiddingSessionInfo {
  active: boolean;
  status: BiddingSessionStatus;
  message: string;
  sessionHours: string;
  isTradingDay: boolean;
  dayName: string;
  currentTimeIST: string;
}

/**
 * Determine actual exchange bidding session status (NSE / BSE Primary Market Platform).
 * Bidding operates strictly Monday to Friday, 10:00 AM to 5:00 PM IST (excluding Exchange Holidays).
 * 
 * Note: On Saturdays, Sundays, and Holidays, the date window may be open for application,
 * but the live exchange bidding session is CLOSED.
 */
export function getBiddingSessionInfo(
  openDate: string | null,
  closeDate: string | null,
  now: Date = new Date()
): BiddingSessionInfo {
  const ist = getISTComponents(now);
  const open = parseIpoDate(openDate);
  const close = parseIpoDate(closeDate);

  const baseInfo = {
    sessionHours: "10:00 AM – 5:00 PM IST",
    dayName: ist.dayName,
    currentTimeIST: `${ist.timeKey} IST`,
  };

  if (!open || !close) {
    return {
      active: false,
      status: "issue_not_started",
      message: "Issue dates not announced or pending.",
      isTradingDay: false,
      ...baseInfo,
    };
  }

  const istOpen = getISTComponents(open);
  const istClose = getISTComponents(close);

  if (ist.dateKey < istOpen.dateKey) {
    return {
      active: false,
      status: "issue_not_started",
      message: `Issue opens on ${formatIpoDate(open)}. Bidding session not yet started.`,
      isTradingDay: isTradingDay(now),
      ...baseInfo,
    };
  }

  if (ist.dateKey > istClose.dateKey) {
    return {
      active: false,
      status: "issue_closed",
      message: `Issue closed on ${formatIpoDate(close)}. Exchange bidding is concluded.`,
      isTradingDay: isTradingDay(now),
      ...baseInfo,
    };
  }

  // Current date is within [openDate, closeDate] window.
  // Now check exchange operating rules:
  if (ist.dayOfWeek === 6 || ist.dayOfWeek === 0) {
    return {
      active: false,
      status: "weekend_closed",
      message: `Exchange bidding platform is closed on weekends (${ist.dayName}). ASBA/UPI applications submitted today will be processed in the next session.`,
      isTradingDay: false,
      ...baseInfo,
    };
  }

  const holiday = isExchangeHoliday(now);
  if (holiday.isHoliday) {
    return {
      active: false,
      status: "holiday_closed",
      message: `Exchange bidding platform is closed today due to trading holiday: ${holiday.holidayName}.`,
      isTradingDay: false,
      ...baseInfo,
    };
  }

  // Weekday and not holiday: Check hours (10:00 AM - 5:00 PM IST)
  const currentMinutes = ist.hours * 60 + ist.minutes;
  const startMinutes = 10 * 60; // 10:00 AM
  const endMinutes = 17 * 60;   // 5:00 PM (17:00)

  if (currentMinutes < startMinutes) {
    return {
      active: false,
      status: "bidding_closed_for_day",
      message: "Exchange bidding platform opens at 10:00 AM IST today.",
      isTradingDay: true,
      ...baseInfo,
    };
  }

  if (currentMinutes >= endMinutes) {
    return {
      active: false,
      status: "bidding_closed_for_day",
      message: "Exchange bidding platform closed at 5:00 PM IST for today.",
      isTradingDay: true,
      ...baseInfo,
    };
  }

  return {
    active: true,
    status: "active",
    message: "Exchange bidding platform is actively accepting orders (10:00 AM – 5:00 PM IST).",
    isTradingDay: true,
    ...baseInfo,
  };
}

/**
 * Compute the high-level status of an IPO for backward compatibility and UI tabs.
 * 
 * Rules:
 * - Withdrawn / Cancelled: If verified dbStatus marks it as withdrawn or cancelled.
 * - Listed: ONLY when listing confirmation exists (listing table record or status === "listed").
 *   DO NOT infer listing solely from a scheduled listing date!
 * - Live: Today in IST is within [openDate, closeDate].
 * - Closed: Close date has passed.
 * - Upcoming: Open date is in the future or dates not yet announced.
 */
export function computeLiveStatus(
  openDate: string | null,
  closeDate: string | null,
  listingDate: string | null,
  dbStatus?: string | null,
  isListingConfirmed: boolean = false
): "upcoming" | "live" | "closed" | "listed" | "withdrawn" | "cancelled" {
  const normDbStatus = (dbStatus || "").trim().toLowerCase();
  if (normDbStatus === "withdrawn") return "withdrawn";
  if (normDbStatus === "cancelled") return "cancelled";
  if (normDbStatus === "listed" || isListingConfirmed) return "listed";

  const nowIST = getISTComponents(new Date());
  const open = parseIpoDate(openDate);
  const close = parseIpoDate(closeDate);

  if (open && close) {
    const istOpen = getISTComponents(open);
    const istClose = getISTComponents(close);

    if (nowIST.dateKey < istOpen.dateKey) {
      return "upcoming";
    }
    if (nowIST.dateKey >= istOpen.dateKey && nowIST.dateKey <= istClose.dateKey) {
      return "live";
    }
    if (nowIST.dateKey > istClose.dateKey) {
      return "closed";
    }
  }

  if (close) {
    const istClose = getISTComponents(close);
    if (nowIST.dateKey > istClose.dateKey) {
      return "closed";
    }
  }

  if (normDbStatus === "closed") return "closed";
  return "upcoming";
}

export type DetailedIpoStatus = 
  | "upcoming"
  | "open_for_application"
  | "bidding_session_active"
  | "bidding_session_closed"
  | "closed"
  | "allotment_pending"
  | "listed"
  | "withdrawn"
  | "cancelled";

/**
 * Returns comprehensive market session and status details for an IPO.
 */
export function getDetailedIpoStatus(
  openDate: string | null,
  closeDate: string | null,
  allotmentDate: string | null,
  listingDate: string | null,
  dbStatus?: string | null,
  isListingConfirmed: boolean = false,
  now: Date = new Date()
): {
  status: "upcoming" | "live" | "closed" | "listed" | "withdrawn" | "cancelled";
  detailedStatus: DetailedIpoStatus;
  applicationOpen: boolean;
  biddingSession: BiddingSessionInfo;
} {
  const status = computeLiveStatus(openDate, closeDate, listingDate, dbStatus, isListingConfirmed);
  const applicationOpen = isOpenForApplication(openDate, closeDate, now);
  const biddingSession = getBiddingSessionInfo(openDate, closeDate, now);

  let detailedStatus: DetailedIpoStatus;

  if (status === "withdrawn") {
    detailedStatus = "withdrawn";
  } else if (status === "cancelled") {
    detailedStatus = "cancelled";
  } else if (status === "listed") {
    detailedStatus = "listed";
  } else if (status === "live") {
    if (biddingSession.active) {
      detailedStatus = "bidding_session_active";
    } else {
      detailedStatus = "bidding_session_closed";
    }
  } else if (status === "closed") {
    const allotment = parseIpoDate(allotmentDate);
    const nowIST = getISTComponents(now);
    if (allotment) {
      const istAllot = getISTComponents(allotment);
      if (nowIST.dateKey <= istAllot.dateKey) {
        detailedStatus = "allotment_pending";
      } else {
        detailedStatus = "closed";
      }
    } else {
      detailedStatus = "closed";
    }
  } else {
    detailedStatus = "upcoming";
  }

  return {
    status,
    detailedStatus,
    applicationOpen,
    biddingSession,
  };
}

/** Invalid nonempty schedule data must be reviewed, not classified as Upcoming. */
export function hasInvalidIssueDates(row: { openDate?: string | null; closeDate?: string | null }): boolean {
  return [row.openDate, row.closeDate].some(value =>
    Boolean(value && !/^(TBA|TBD|N\/A|NA|[-—])$/i.test(value.trim()) && !parseIpoDate(value))
  );
}
