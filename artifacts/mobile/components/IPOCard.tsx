import { readGmp } from "@/utils/gmpDisplay";
import {
  parsePriceNumber,
  calculateOneLotValue,
  formatPriceBand,
  getClosedCardPrices,
} from "@/utils/ipoCalculations";
import { Feather, Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { memo } from "react";
import {
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { useWatchlist } from "@/context/WatchlistContext";
import type { Ipo } from "@workspace/api-client-react";
import Reanimated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  FadeInDown,
} from "react-native-reanimated";
import { CompanyLogo } from "@/components/CompanyLogo";
import { LivePulse } from "@/components/LivePulse";
import { getContextStatus } from "@/utils/ipoSort";

interface IPOCardProps {
  ipo: Ipo;
  index?: number;
  selectedFilter?: string;
}

interface DateParts {
  day: number;
  month: string;
  year: number;
}

function parseSingleDateParts(s?: string | null): DateParts | null {
  if (!s || typeof s !== "string") return null;
  const trimmed = s.trim();
  if (!trimmed || trimmed.toUpperCase() === "TBA") return null;

  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  // 1. Try ISO format (e.g. "2026-08-31" or "2026/08/31")
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const monthIdx = parseInt(isoMatch[2], 10) - 1;
    const day = parseInt(isoMatch[3], 10);
    if (monthIdx >= 0 && monthIdx < 12 && !isNaN(day) && !isNaN(year)) {
      return { day, month: months[monthIdx], year };
    }
  }

  // 2. Try space-separated format (e.g. "31 Aug 2026", "01 Sept 2026")
  const parts = trimmed.replace(/,/g, "").split(/\s+/);
  if (parts.length >= 3) {
    const day = parseInt(parts[0], 10);
    const mStr = parts[1].toLowerCase().slice(0, 3);
    const mIdx = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(mStr);
    const year = parseInt(parts[2], 10);
    if (mIdx !== -1 && !isNaN(day) && !isNaN(year)) {
      return { day, month: months[mIdx], year };
    }
  }

  // 3. JS Date fallback
  const ts = Date.parse(trimmed);
  if (!isNaN(ts)) {
    const d = new Date(ts);
    return { day: d.getDate(), month: months[d.getMonth()], year: d.getFullYear() };
  }

  return null;
}

function formatObservationTime(asOf?: string | null): string {
  if (!asOf) return "Live";
  try {
    const d = new Date(asOf);
    return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  } catch {
    return "Live";
  }
}

/**
 * Format IPO date range for list card header:
 * e.g. "31 Aug - 2 Sep, 2026", "1 Sep - 3 Sep, 2026"
 */
export function formatIpoCardDateRange(openDateStr?: string | null, closeDateStr?: string | null): string {
  if (!openDateStr && !closeDateStr) return "Dates TBA";
  const open = parseSingleDateParts(openDateStr);
  const close = parseSingleDateParts(closeDateStr);

  if (!open && !close) return `${openDateStr || "TBA"} - ${closeDateStr || "TBA"}`;
  if (!open) return `${openDateStr} - ${close!.day} ${close!.month}, ${close!.year}`;
  if (!close) return `${open.day} ${open.month}, ${open.year} - ${closeDateStr}`;

  if (open.year === close.year) {
    return `${open.day} ${open.month} - ${close.day} ${close.month}, ${open.year}`;
  }
  return `${open.day} ${open.month}, ${open.year} - ${close.day} ${close.month}, ${close.year}`;
}

function IPOCardComponent({ ipo, index = 0, selectedFilter }: IPOCardProps) {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { isInWatchlist, toggleWatchlist } = useWatchlist();
  const inWatchlist = isInWatchlist(ipo.id);

  const closedPrices = getClosedCardPrices(ipo, selectedFilter);

  // Animated press scale
  const scale = useSharedValue(1);
  const shadowOpacity = useSharedValue(0.02);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.value }],
      shadowOpacity: shadowOpacity.value,
    };
  });

  const handlePressIn = () => {
    scale.value = withSpring(0.985, { damping: 15, stiffness: 350 });
    shadowOpacity.value = withSpring(0.01);
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 15, stiffness: 350 });
    shadowOpacity.value = withSpring(0.02);
  };

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    router.push(`/ipo/${ipo.id}` as any);
  };

  const handleWatchlist = (e: any) => {
    e.stopPropagation();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    toggleWatchlist(ipo.id, ipo.name);
  };

  const handleShare = async (e: any) => {
    e.stopPropagation();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const gmpShare = gmpText !== "NA" ? `, GMP: ${gmpText}` : "";
      const priceShare = formattedPriceBand !== "NA" ? `Price: ${formattedPriceBand}` : "Price: TBA";
      const lotShare = ipo.lotSize ? `, Lot: ${ipo.lotSize} Shares` : "";
      await Share.share({
        message: `Check out ${ipo.name} IPO on IPO Mint! ${priceShare}${lotShare}${gmpShare}`,
      });
    } catch {
      // ignore
    }
  };

  const statusInfo = getContextStatus(ipo, colors);

  // Format header date range e.g. "31 Aug - 2 Sep, 2026"
  const formattedHeaderDateRange = formatIpoCardDateRange(ipo.openDate, ipo.closeDate);

  // Price Band formatted with NA fallback and .00 stripped
  const formattedPriceBand = formatPriceBand(ipo.priceRange);
  const isPriceBandNA = formattedPriceBand === "NA";

  // Metric 1: Retail Amount (1-Lot Upper Band Investment)
  const maxPrice = parsePriceNumber(ipo.priceRange);
  const oneLotAmount = calculateOneLotValue(maxPrice, ipo.lotSize);
  const retailAmountText = oneLotAmount > 0 ? `₹${oneLotAmount.toLocaleString("en-IN")}` : "NA";
  const isRetailAmountNA = oneLotAmount <= 0;

  // Metric 2: GMP (when not available or 0, fallback to NA)
  const gmpObj = readGmp(ipo);

  let gmpText = "NA";
  let isGmpNA = true;
  let gmpColor = colors.foreground;

  if (
    gmpObj?.value !== null &&
    gmpObj?.value !== undefined &&
    Number.isFinite(Number(gmpObj.value)) &&
    Number(gmpObj.value) !== 0
  ) {
    const value = Number(gmpObj.value);
    isGmpNA = false;
    if (gmpObj.percent !== null && gmpObj.percent !== undefined && Number.isFinite(Number(gmpObj.percent))) {
      const pct = Number(gmpObj.percent);
      const sign = pct > 0 ? "+" : "";
      gmpText = `₹${value} (${sign}${pct.toFixed(1)}%)`;
    } else {
      gmpText = `₹${value}`;
    }
    gmpColor = value > 0 ? "#069341" : value < 0 ? "#EF4444" : colors.foreground;
  }

  // Metric 3: Subscription (UPCOMING: "NA", LIVE/CLOSED: actual total subscription)
  const rawSubObj = (ipo as any).subscription;
  const totalSubVal = typeof rawSubObj === "object" && rawSubObj !== null
    ? rawSubObj.total
    : (ipo.subscriptionTimes ?? (ipo as any).subscriptionData?.total);

  let totalSubText = "NA";
  let isTotalSubNA = true;

  if (ipo.status === "upcoming") {
    totalSubText = "NA";
    isTotalSubNA = true;
  } else if (totalSubVal !== null && totalSubVal !== undefined && Number.isFinite(Number(totalSubVal))) {
    totalSubText = `${Number(totalSubVal).toFixed(2)}x`;
    isTotalSubNA = false;
  } else {
    totalSubText = "NA";
    isTotalSubNA = true;
  }

  return (
    <Reanimated.View entering={FadeInDown.duration(200).delay(Math.min(index * 20, 160))}>
      <Reanimated.View
        style={[
          styles.cardContainer,
          animatedStyle,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
        ]}
      >
        <Pressable
          onPress={handlePress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          style={styles.pressableArea}
        >
        {/* 1. Header: Logo + Name/Dates + Watchlist Bookmark Button */}
        <View style={styles.cardHeader}>
          <CompanyLogo
            logo={(ipo as any).logo}
            logoUrl={(ipo as any).logoUrl || (ipo as any).company?.logoUrl}
            symbol={(ipo as any).symbol || ipo.ticker}
            companyName={ipo.name}
            width={88}
            height={48}
          />
          <View style={styles.nameBlock}>
            <Text style={[styles.companyName, { color: colors.foreground }]} numberOfLines={1}>
              {ipo.name}
            </Text>
            <Text style={[styles.offerDatesText, { color: colors.mutedForeground }]} numberOfLines={1}>
              {formattedHeaderDateRange}
            </Text>
          </View>
          <Pressable
            onPress={handleWatchlist}
            style={styles.headerBookmarkButton}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}
          >
            <Ionicons
              name={inWatchlist ? "bookmark" : "bookmark-outline"}
              size={20}
              color={inWatchlist ? "#069341" : (colors.textSecondary || "#64748B")}
            />
          </Pressable>
        </View>

        {/* 2. Row 1: PRICE BAND (Left) | LOT SIZE (Center) | ISSUE SIZE (Right) with vertical dividers */}
        <View style={styles.statsGrid}>
          {/* Column 1: Price Band */}
          <View style={[styles.statColumn, { alignItems: "flex-start" }]}>
            <Text style={[styles.statLabel, { color: colors.textSecondary || "#64748B" }]}>
              PRICE BAND
            </Text>
            <Text
              style={[
                styles.statValue,
                {
                  color: colors.foreground,
                  fontFamily: "Inter_700Bold",
                },
              ]}
            >
              {formattedPriceBand}
            </Text>
          </View>

          <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />

          {/* Column 2: Lot Size */}
          <View style={[styles.statColumn, { alignItems: "center" }]}>
            <Text style={[styles.statLabel, { color: colors.textSecondary || "#64748B" }]}>
              LOT SIZE
            </Text>
            <Text style={[styles.statValue, { color: colors.foreground }]}>
              {ipo.lotSize ? `${ipo.lotSize} Shares` : "NA"}
            </Text>
          </View>

          <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />

          {/* Column 3: Issue Size */}
          <View style={[styles.statColumn, { alignItems: "flex-end" }]}>
            <Text style={[styles.statLabel, { color: colors.textSecondary || "#64748B" }]}>
              ISSUE SIZE
            </Text>
            <Text style={[styles.statValue, { color: colors.foreground }]}>
              {ipo.issueSize || "NA"}
            </Text>
          </View>
        </View>

        {/* Subtle Horizontal Divider */}
        <View style={[styles.horizontalDividerDotted, { borderTopColor: colors.border }]} />

        {/* 3. Row 2 Sequence */}
        {closedPrices.isClosedFilter ? (
          <View style={styles.statsGrid}>
            {/* Column 1: Listed Price */}
            <View style={[styles.statColumn, { alignItems: "flex-start" }]}>
              <Text style={[styles.statLabel, { color: colors.textSecondary || "#64748B" }]}>
                LISTED PRICE
              </Text>
              <Text
                style={[
                  styles.statValue,
                  {
                    color: closedPrices.isListedPriceNA ? "#94A3B8" : colors.foreground,
                    fontFamily: closedPrices.isListedPriceNA ? "Inter_500Medium" : "Inter_700Bold",
                  },
                ]}
              >
                {closedPrices.listedPriceDisplay}
              </Text>
            </View>

            <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />

            {/* Column 2: Current Price */}
            <View style={[styles.statColumn, { alignItems: "center" }]}>
              <Text style={[styles.statLabel, { color: colors.textSecondary || "#64748B" }]}>
                CURRENT PRICE
              </Text>
              <Text
                style={[
                  styles.statValue,
                  {
                    color: closedPrices.isCurrentPriceNA ? "#94A3B8" : colors.foreground,
                    fontFamily: closedPrices.isCurrentPriceNA ? "Inter_500Medium" : "Inter_700Bold",
                  },
                ]}
              >
                {closedPrices.currentPriceDisplay}
              </Text>
              {closedPrices.currentPriceSubtext ? (
                <Text
                  style={[
                    styles.observationTimeText,
                    { color: colors.textSecondary || "#94A3B8" },
                  ]}
                  numberOfLines={1}
                >
                  {closedPrices.currentPriceSubtext}
                </Text>
              ) : null}
            </View>

            <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />

            {/* Column 3: Subscription */}
            <View style={[styles.statColumn, { alignItems: "flex-end" }]}>
              <Text style={[styles.statLabel, { color: colors.textSecondary || "#64748B" }]}>
                SUBSCRIPTION
              </Text>
              <Text
                style={[
                  styles.statValue,
                  {
                    color: isTotalSubNA ? "#94A3B8" : colors.foreground,
                    fontFamily: isTotalSubNA ? "Inter_500Medium" : "Inter_700Bold",
                  },
                ]}
              >
                {totalSubText}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.statsGrid}>
            {/* Column 1: Retail Amount */}
            <View style={[styles.statColumn, { alignItems: "flex-start" }]}>
              <Text style={[styles.statLabel, { color: colors.textSecondary || "#64748B" }]}>
                RETAIL AMOUNT
              </Text>
              <Text
                style={[
                  styles.statValue,
                  {
                    color: isRetailAmountNA ? "#94A3B8" : colors.foreground,
                    fontFamily: isRetailAmountNA ? "Inter_500Medium" : "Inter_700Bold",
                  },
                ]}
              >
                {retailAmountText}
              </Text>
            </View>

            <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />

            {/* Column 2: GMP */}
            <View style={[styles.statColumn, { alignItems: "center" }]}>
              <Text style={[styles.statLabel, { color: colors.textSecondary || "#64748B" }]}>
                GMP
              </Text>
              <Text
                style={[
                  styles.statValue,
                  {
                    color: isGmpNA ? "#94A3B8" : gmpColor,
                    fontFamily: isGmpNA ? "Inter_500Medium" : "Inter_700Bold",
                  },
                ]}
              >
                {gmpText}
              </Text>
            </View>

            <View style={[styles.verticalDivider, { backgroundColor: colors.border }]} />

            {/* Column 3: Subscription */}
            <View style={[styles.statColumn, { alignItems: "flex-end" }]}>
              <Text style={[styles.statLabel, { color: colors.textSecondary || "#64748B" }]}>
                SUBSCRIPTION
              </Text>
              <Text
                style={[
                  styles.statValue,
                  {
                    color: isTotalSubNA ? "#94A3B8" : colors.foreground,
                    fontFamily: isTotalSubNA ? "Inter_500Medium" : "Inter_700Bold",
                  },
                ]}
              >
                {totalSubText}
              </Text>
            </View>
          </View>
        )}

        {/* Solid Horizontal Divider */}
        <View style={[styles.horizontalDividerSolid, { backgroundColor: colors.border }]} />

        {/* 4. Footer: Context Status Badge (Left) & Share Button (Right) */}
        <View style={styles.cardFooter}>
          <View style={[styles.statusBadge, { backgroundColor: statusInfo.bg }]}>
            {statusInfo.isLive && (
              <View style={styles.livePulseMargin}>
                <LivePulse color="#10B981" size={5} />
              </View>
            )}
            <Text style={[styles.statusText, { color: statusInfo.color }]}>
              {statusInfo.label}
            </Text>
          </View>

          <Pressable
            onPress={handleShare}
            style={styles.shareButton}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={`Share ${ipo.name} IPO`}
          >
            <Feather name="share-2" size={16} color={colors.textSecondary || "#64748B"} />
          </Pressable>
        </View>
      </Pressable>
    </Reanimated.View>
  </Reanimated.View>
  );
}

export const IPOCard = memo(IPOCardComponent);

const styles = StyleSheet.create({
  cardContainer: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: "#000000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.03,
        shadowRadius: 8,
      },
      android: {
        elevation: 1.5,
      },
      web: {
        boxShadow: "0 2px 8px rgba(0,0,0,0.02)",
      },
    }),
  },
  pressableArea: {
    padding: 14,
    gap: 10,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
  },
  nameBlock: {
    flex: 1,
    marginLeft: 12,
    justifyContent: "center",
  },
  companyName: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
    letterSpacing: -0.3,
    marginBottom: 2,
  },
  offerDatesText: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingVertical: 4.5,
    borderRadius: 8,
  },
  livePulseMargin: {
    marginRight: 4,
  },
  statusText: {
    fontSize: 10.5,
    fontFamily: "Inter_700Bold",
    textTransform: "uppercase",
    letterSpacing: 0.3,
  },
  statsGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statColumn: {
    flex: 1,
  },
  statLabel: {
    fontSize: 9,
    fontFamily: "Inter_700Bold",
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  statValue: {
    fontSize: 13,
    fontFamily: "Inter_700Bold",
  },
  observationTimeText: {
    fontSize: 9.5,
    fontFamily: "Inter_500Medium",
    marginTop: 2,
  },
  verticalDivider: {
    width: 1,
    height: 24,
    marginHorizontal: 4,
  },
  horizontalDividerDotted: {
    borderTopWidth: 1,
    borderStyle: "dashed",
    marginVertical: 2,
  },
  horizontalDividerSolid: {
    height: 1,
    width: "100%",
    marginVertical: 2,
  },

  // Footer
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  shareButton: {
    padding: 6,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  headerBookmarkButton: {
    padding: 6,
    alignSelf: "flex-start",
    marginTop: 2,
    marginLeft: 6,
  },
});
