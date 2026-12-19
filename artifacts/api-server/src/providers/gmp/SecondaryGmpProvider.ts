import { GmpResult, InvestorGainGmpProvider } from "./InvestorGainGmpProvider";
import { IpoWatchGmpProvider } from "./IpoWatchGmpProvider";

export class SecondaryGmpProvider {
  static readonly sourceName = "Multi-Source Reconciled GMP Provider";

  static async fetchGmpForCompany(companyName: string, priceBandHigh?: number | null): Promise<GmpResult | null> {
    // Priority 1: InvestorGain
    const igResult = await InvestorGainGmpProvider.fetchGmpForCompany(companyName, priceBandHigh);
    if (igResult && igResult.gmp !== null) {
      return igResult;
    }

    // Priority 2: IPOWatch
    const iwResult = await IpoWatchGmpProvider.fetchGmpForCompany(companyName, priceBandHigh);
    if (iwResult && iwResult.gmp !== null) {
      return iwResult;
    }

    return null;
  }
}
