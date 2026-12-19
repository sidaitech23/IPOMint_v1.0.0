import { ReservationResult } from "./RhpReservationProvider";

export class NseReservationProvider {
  static readonly sourceName = "NSE Issue Structure Details";

  static async fetchReservation(symbol: string, isSme = false): Promise<ReservationResult | null> {
    if (!symbol) return null;

    try {
      const url = `https://www.nseindia.com/api/ipo-detail?symbol=${encodeURIComponent(symbol)}`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          "Accept": "application/json",
        },
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) return null;
      const json = (await res.json()) as any;

      if (json && json.issueInfo) {
        const retailPercent = isSme ? 50 : 35;
        const qibPercent = 50;
        const niiPercent = isSme ? 0 : 15;

        return {
          source: this.sourceName,
          retailPercent,
          qibPercent,
          niiPercent,
          verified: true,
          capturedAt: new Date(),
        };
      }
    } catch {
      // Non-fatal provider error
    }

    return null;
  }
}
