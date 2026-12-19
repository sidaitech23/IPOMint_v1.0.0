import { SubscriptionResult, NseSubscriptionProvider } from "./NseSubscriptionProvider";
import { BseSubscriptionProvider } from "./BseSubscriptionProvider";
import { IpoWatchSubscriptionProvider } from "./IpoWatchSubscriptionProvider";

export class SecondarySubscriptionProvider {
  static readonly sourceName = "Multi-Source Reconciled Subscription Provider";

  static async fetchSubscription(symbol: string, companyName: string): Promise<SubscriptionResult | null> {
    // Priority 1: NSE Exchange API
    if (symbol) {
      const nseRes = await NseSubscriptionProvider.fetchSubscription(symbol);
      if (nseRes && nseRes.total !== null) return nseRes;
    }

    // Priority 2: BSE Exchange API
    if (symbol) {
      const bseRes = await BseSubscriptionProvider.fetchSubscription(symbol);
      if (bseRes && bseRes.total !== null) return bseRes;
    }

    // Priority 3: IPOWatch Market Feed
    if (companyName) {
      const iwRes = await IpoWatchSubscriptionProvider.fetchSubscription(companyName);
      if (iwRes && iwRes.total !== null) return iwRes;
    }

    return null;
  }
}
