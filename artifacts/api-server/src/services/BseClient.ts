import { logger } from "../lib/logger";

export interface BseSubscriptionDetails {
  scripCode: string;
  companyName?: string;
  retail: number | null;
  qib: number | null;
  nii: number | null;
  bNii?: number | null;
  sNii?: number | null;
  employee?: number | null;
  total: number | null;
  categories: {
    category: string;
    offeredShares?: number | null;
    appliedShares?: number | null;
    subscriptionMultiple?: number | null;
  }[];
  httpStatus: number;
  responseBytes: number;
  capturedAt: Date;
}

export class BseClient {
  static async fetchIpoSubscription(scripCode: string): Promise<BseSubscriptionDetails | null> {
    if (!scripCode) return null;

    const url = `https://api.bseindia.com/BseIndiaAPI/api/IpoSub/w?scripcode=${encodeURIComponent(scripCode)}`;

    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*",
          "Origin": "https://www.bseindia.com",
          "Referer": "https://www.bseindia.com/",
        },
        signal: AbortSignal.timeout(6000),
      });

      const httpStatus = res.status;
      if (!res.ok) {
        logger.warn({ scripCode, httpStatus, url }, "BseClient: Non-200 HTTP response");
        return null;
      }

      const text = await res.text();
      const responseBytes = text.length;

      let json: any = null;
      try {
        json = JSON.parse(text);
      } catch {
        logger.warn({ scripCode, responseBytes }, "BseClient: Response payload is not valid JSON");
        return null;
      }

      const categories: { category: string; offeredShares?: number | null; appliedShares?: number | null; subscriptionMultiple?: number | null }[] = [];
      let retail: number | null = null;
      let qib: number | null = null;
      let nii: number | null = null;
      let bNii: number | null = null;
      let sNii: number | null = null;
      let employee: number | null = null;
      let total: number | null = null;

      const list = Array.isArray(json) ? json : (json?.Table || json?.Table1 || []);
      for (const item of list) {
        const catName = String(item.Category || item.category_name || item.CategoryName || "").toLowerCase();
        const offered = parseFloat(item.NoOfSharesOffered || item.SharesOffered) || null;
        const applied = parseFloat(item.NoOfSharesBid || item.SharesBid) || null;
        let multiple = parseFloat(item.NoOfTimes || item.SubscriptionTimes) || null;

        if (multiple == null && offered && applied && offered > 0) {
          multiple = parseFloat((applied / offered).toFixed(2));
        }

        categories.push({ category: catName, offeredShares: offered, appliedShares: applied, subscriptionMultiple: multiple });

        if (catName.includes("retail") || catName.includes("rii")) retail = multiple;
        else if (catName.includes("qib")) qib = multiple;
        else if (catName.includes("bnii") || catName.includes("b-nii")) bNii = multiple;
        else if (catName.includes("snii") || catName.includes("s-nii")) sNii = multiple;
        else if (catName.includes("nii") || catName.includes("non-institutional")) nii = multiple;
        else if (catName.includes("emp") || catName.includes("employee")) employee = multiple;
        else if (catName.includes("total")) total = multiple;
      }

      return {
        scripCode,
        companyName: json?.CompanyName || scripCode,
        retail,
        qib,
        nii,
        bNii,
        sNii,
        employee,
        total: total ?? (retail != null ? retail : null),
        categories,
        httpStatus,
        responseBytes,
        capturedAt: new Date(),
      };
    } catch (err: any) {
      logger.error({ scripCode, err: err.message }, "BseClient: Network or execution exception");
      return null;
    }
  }
}
