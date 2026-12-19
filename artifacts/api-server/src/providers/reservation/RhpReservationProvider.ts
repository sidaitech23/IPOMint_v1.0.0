import { getRhpDetailsForIpo } from "../../collectors/rhpCollector";

export interface ReservationResult {
  source: string;
  retailPercent: number | null;
  qibPercent: number | null;
  niiPercent: number | null;
  employeePercent?: number | null;
  shareholderPercent?: number | null;
  marketMakerPercent?: number | null;
  verified: boolean;
  capturedAt: Date;
}

export class RhpReservationProvider {
  static readonly sourceName = "RHP / Official Prospectus Filing";

  static async fetchReservation(ipoId: string, name: string, priceBand: string | null, issueSize: string | null, type?: string | null): Promise<ReservationResult | null> {
    try {
      const details: any = getRhpDetailsForIpo(ipoId, name, priceBand ?? "", null, issueSize ?? "");
      if (details && details.issueStructure) {
        const isSme = type?.toLowerCase() === "sme" || name.toLowerCase().includes("sme");
        const defaultRetailPct = isSme ? 50 : 35;
        const defaultQibPct = isSme ? 50 : 50;
        const defaultNiiPct = isSme ? 0 : 15;

        return {
          source: this.sourceName,
          retailPercent: details.issueStructure.retailPct ?? defaultRetailPct,
          qibPercent: details.issueStructure.qibPct ?? defaultQibPct,
          niiPercent: details.issueStructure.niiPct ?? defaultNiiPct,
          verified: true,
          capturedAt: new Date(),
        };
      }
    } catch {
      // Non-fatal error
    }

    return null;
  }
}
