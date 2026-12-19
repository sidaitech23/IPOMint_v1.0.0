import { SecondaryGmpProvider } from "../providers/gmp/SecondaryGmpProvider";
import { SecondarySubscriptionProvider } from "../providers/subscription/SecondarySubscriptionProvider";
import { RhpReservationProvider } from "../providers/reservation/RhpReservationProvider";
import { GmpResult } from "../providers/gmp/InvestorGainGmpProvider";
import { SubscriptionResult } from "../providers/subscription/NseSubscriptionProvider";
import { ReservationResult } from "../providers/reservation/RhpReservationProvider";

export interface ReconciledIpoMarketData {
  gmp: GmpResult | null;
  subscription: SubscriptionResult | null;
  reservation: ReservationResult | null;
}

export class MarketDataReconciler {
  static async reconcileMarketData(ipo: {
    id: string;
    name: string;
    symbol?: string | null;
    priceBand?: string | null;
    issueSize?: string | null;
    type?: string | null;
    status: string;
  }): Promise<ReconciledIpoMarketData> {
    // Extract priceBandHigh if available
    let priceBandHigh: number | null = null;
    if (ipo.priceBand) {
      const match = ipo.priceBand.match(/(\d+)(?:\s*-\s*(\d+))?/);
      if (match) {
        priceBandHigh = match[2] ? parseFloat(match[2]) : parseFloat(match[1]);
      }
    }

    // 1. Reconcile GMP across providers
    const gmp = await SecondaryGmpProvider.fetchGmpForCompany(ipo.name, priceBandHigh);

    // 2. Reconcile Subscriptions across providers
    const subscription = await SecondarySubscriptionProvider.fetchSubscription(ipo.symbol || ipo.id, ipo.name);

    // 3. Reconcile Reservations across providers
    const reservation = await RhpReservationProvider.fetchReservation(ipo.id, ipo.name, ipo.priceBand ?? null, ipo.issueSize ?? null, ipo.type);

    return {
      gmp,
      subscription,
      reservation,
    };
  }
}
