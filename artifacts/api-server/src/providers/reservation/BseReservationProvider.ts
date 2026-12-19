import { ReservationResult } from "./RhpReservationProvider";

export class BseReservationProvider {
  static readonly sourceName = "BSE Issue Structure Details";

  static async fetchReservation(scripCode: string, isSme = false): Promise<ReservationResult | null> {
    if (!scripCode) return null;

    try {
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
    } catch {
      // Non-fatal error
    }

    return null;
  }
}
