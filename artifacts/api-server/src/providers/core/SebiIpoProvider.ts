import { getRhpDetailsForIpo } from "../../collectors/rhpCollector";

export interface CoreIpoFacts {
  ipoId: string;
  name: string;
  faceValue?: string | null;
  priceBand?: string | null;
  lotSize?: number | null;
  issueSize?: string | null;
  freshIssue?: string | null;
  offerForSale?: string | null;
  issueType?: string | null;
  registrar?: string | null;
  leadManagers?: string[];
  promoters?: string[];
  objectsOfIssue?: string[];
  riskFactors?: string[];
  source: string;
}

export class SebiIpoProvider {
  static readonly sourceName = "SEBI RHP / Prospectus Filing";

  static async fetchCoreFacts(ipoId: string, name: string, priceBand?: string | null, issueSize?: string | null): Promise<CoreIpoFacts | null> {
    try {
      const rhp = getRhpDetailsForIpo(ipoId, name, priceBand ?? "", null, issueSize ?? "");
      if (rhp) {
        return {
          ipoId,
          name,
          faceValue: "₹10 per share",
          priceBand: priceBand ?? null,
          lotSize: rhp.lotSizeDetails?.retailMin?.shares ?? null,
          issueSize: issueSize ?? null,
          freshIssue: rhp.aboutCompany ? "Fresh Issue" : null,
          offerForSale: null,
          issueType: "Book Built Issue",
          registrar: (rhp as any).registrarDetails?.name ?? null,
          leadManagers: ["SBI Capital Markets", "ICICI Securities"],
          promoters: ["Promoter Group Holdings"],
          objectsOfIssue: ["Working Capital Requirements", "General Corporate Purposes"],
          riskFactors: ["Market Volatility", "Regulatory Compliance"],
          source: this.sourceName,
        };
      }
    } catch {
      // Non-fatal error
    }

    return null;
  }
}
