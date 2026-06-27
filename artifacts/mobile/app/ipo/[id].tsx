import { useGetIpo } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { LivePulse } from "@/components/LivePulse";
import { useWatchlist } from "@/context/WatchlistContext";

function parseMaxPrice(priceRange: string): number {
  const cleaned = priceRange.replace(/[₹,\s]/g, "");
  const parts = cleaned.split(/[-–]/);
  const last = parts[parts.length - 1];
  return parseInt(last, 10) || 0;
}

function fmt(n: number): string {
  return n.toLocaleString("en-IN");
}

function SectionTitle({ title }: { title: string }) {
  const colors = useColors();
  return <Text style={[styles.sectionTitle, { color: colors.primary }]}>{title}</Text>;
}

function InfoRow({
  label,
  value,
  last,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.infoRow,
        !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
      ]}
    >
      <Text style={[styles.infoLabel, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[styles.infoValue, { color: colors.foreground }]}>{value}</Text>
    </View>
  );
}

function SubscriptionBar({
  label,
  value,
  max,
}: {
  label: string;
  value: number;
  max: number;
}) {
  const colors = useColors();
  const ratio = max > 0 ? Math.min(value / max, 1) : 0;
  const barColor =
    value >= 5 ? colors.success : value >= 1 ? colors.primary : colors.warning;
  return (
    <View style={styles.subBar}>
      <View style={styles.subBarHeader}>
        <Text style={[styles.subBarLabel, { color: colors.mutedForeground }]}>{label}</Text>
        <Text style={[styles.subBarValue, { color: colors.foreground }]}>
          {value > 0 ? `${value.toFixed(2)}x` : "—"}
        </Text>
      </View>
      <View style={[styles.subBarTrack, { backgroundColor: colors.muted }]}>
        <View
          style={[
            styles.subBarFill,
            { width: `${ratio * 100}%` as any, backgroundColor: barColor },
          ]}
        />
      </View>
    </View>
  );
}

export default function IPODetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { isInWatchlist, toggleWatchlist } = useWatchlist();
  const [kbiTab, setKbiTab] = useState<"strengths" | "risks">("strengths");

  const { data: ipo, isLoading, isError, refetch, isRefetching } = useGetIpo(id ?? "");

  const topPad = Platform.OS === "web" ? 67 : insets.top;
  const inWatchlist = ipo ? isInWatchlist(ipo.id) : false;

  const statusColor =
    ipo?.status === "live"
      ? colors.success
      : ipo?.status === "upcoming"
      ? colors.warning
      : colors.mutedForeground;

  const statusBg =
    ipo?.status === "live"
      ? colors.successLight
      : ipo?.status === "upcoming"
      ? colors.warningLight
      : colors.muted;

  const statusLabel =
    ipo?.status === "live"
      ? "LIVE"
      : ipo?.status === "upcoming"
      ? "UPCOMING"
      : ipo?.status === "closed"
      ? "CLOSED"
      : "LISTED";

  const gmpPositive = (ipo?.gmp ?? 0) >= 0;
  const hasLivePrice =
    ipo?.livePrice != null &&
    (ipo?.status === "listed" || ipo?.status === "closed");
  const priceUp = (ipo?.priceChangePercent ?? 0) >= 0;
  const hasSubscription =
    ipo?.status === "live" ||
    ipo?.status === "closed" ||
    ipo?.status === "listed";

  const maxSubscription = Math.max(
    ipo?.subscriptionData?.retail ?? 0,
    ipo?.subscriptionData?.qib ?? 0,
    ipo?.subscriptionData?.nii ?? 0,
    ipo?.subscriptionTimes ?? 0,
    1
  );

  const maxPrice = ipo ? parseMaxPrice(ipo.priceRange) : 0;
  const perLotAmt = maxPrice * (ipo?.lotSize ?? 0);
  const sHniLots =
    perLotAmt > 0 ? Math.max(1, Math.ceil(200000 / perLotAmt)) : 14;
  const bHniLots =
    perLotAmt > 0 ? Math.max(sHniLots + 1, Math.ceil(1000000 / perLotAmt)) : 68;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* ─── Sticky header ─── */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.card,
            paddingTop: topPad + 12,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.back();
            }}
            style={[styles.iconBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name="arrow-left" size={20} color={colors.foreground} />
          </Pressable>
          <View style={styles.headerCenter}>
            {ipo ? (
              <>
                <Text
                  style={[styles.headerTitle, { color: colors.foreground }]}
                  numberOfLines={1}
                >
                  {ipo.name}
                </Text>
                <Text style={[styles.headerSub, { color: colors.mutedForeground }]}>
                  {ipo.industry} · {ipo.category.toUpperCase()}
                </Text>
              </>
            ) : (
              <Text style={[styles.headerTitle, { color: colors.foreground }]}>
                IPO Detail
              </Text>
            )}
          </View>
          <View style={styles.headerRight}>
            {ipo && (
              <>
                <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
                  {ipo.status === "live" ? (
                    <LivePulse color={statusColor} size={6} />
                  ) : (
                    <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                  )}
                  <Text style={[styles.statusText, { color: statusColor }]}>
                    {statusLabel}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    toggleWatchlist(ipo.id);
                  }}
                  style={[styles.iconBtn, { backgroundColor: colors.muted }]}
                >
                  <Feather
                    name="bookmark"
                    size={18}
                    color={inWatchlist ? colors.primary : colors.mutedForeground}
                  />
                </Pressable>
              </>
            )}
          </View>
        </View>
      </View>

      {/* ─── Body ─── */}
      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>
            Loading IPO details…
          </Text>
        </View>
      ) : isError || !ipo ? (
        <View style={styles.centered}>
          <Feather name="alert-circle" size={40} color={colors.mutedForeground} />
          <Text style={[styles.errorTitle, { color: colors.foreground }]}>IPO not found</Text>
          <Text style={[styles.errorSub, { color: colors.mutedForeground }]}>
            This IPO may have been removed or is unavailable.
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={[styles.backBtn, { backgroundColor: colors.primary }]}
          >
            <Feather name="arrow-left" size={15} color="#FFF" />
            <Text style={styles.backBtnText}>Go Back</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={colors.primary}
            />
          }
          contentContainerStyle={[
            styles.content,
            { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 60 },
          ]}
        >
          {/* ── 1. HERO: full name + dates + quick stats ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.heroRow}>
              <View
                style={[
                  styles.logo,
                  {
                    backgroundColor: ipo.logoColor + "20",
                    borderColor: ipo.logoColor + "40",
                  },
                ]}
              >
                <Text style={[styles.logoText, { color: ipo.logoColor }]}>
                  {ipo.logoInitial}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.heroName, { color: colors.primary }]}>
                  {ipo.name} IPO
                </Text>
                <Text style={[styles.heroDate, { color: colors.mutedForeground }]}>
                  Offer Date: {ipo.openDate} – {ipo.closeDate}
                </Text>
              </View>
            </View>
            <View style={[styles.quickStats, { borderColor: colors.border }]}>
              <View style={styles.quickStat}>
                <Text style={[styles.quickStatLabel, { color: colors.mutedForeground }]}>
                  ₹ Offer Price
                </Text>
                <Text style={[styles.quickStatValue, { color: colors.foreground }]}>
                  {ipo.priceRange}
                </Text>
              </View>
              <View style={[styles.quickStatDivider, { backgroundColor: colors.border }]} />
              <View style={styles.quickStat}>
                <Text style={[styles.quickStatLabel, { color: colors.mutedForeground }]}>
                  ≡ Lot Size
                </Text>
                <Text style={[styles.quickStatValue, { color: colors.foreground }]}>
                  {(ipo.lotSize ?? 0) > 0 ? `${ipo.lotSize} shares` : "TBA"}
                </Text>
              </View>
            </View>
          </View>

          {/* ── 2. EXPECTED PREMIUM / GMP ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 10 }]}>
            <SectionTitle title="Expected Premium" />
            <View style={styles.gmpRow}>
              <Text style={[styles.gmpKey, { color: colors.mutedForeground }]}>
                Exp. Premium*:
              </Text>
              <Text
                style={[
                  styles.gmpVal,
                  {
                    color:
                      (ipo.gmp ?? 0) === 0
                        ? colors.foreground
                        : gmpPositive
                        ? colors.success
                        : colors.liveRed,
                  },
                ]}
              >
                {(ipo.gmp ?? 0) === 0
                  ? "—"
                  : `${gmpPositive ? "+" : ""}₹${ipo.gmp} (${gmpPositive ? "+" : ""}${ipo.gmpPercent}%) per Share`}
              </Text>
            </View>
            <View style={styles.gmpRow}>
              <Text style={[styles.gmpKey, { color: colors.mutedForeground }]}>
                As Heard On:
              </Text>
              <Text style={[styles.gmpVal, { color: colors.foreground }]}>
                {ipo.lastUpdated ?? "—"}
              </Text>
            </View>
            <Text style={[styles.noteText, { color: colors.mutedForeground }]}>
              *Expected Premium provided in this app is derived from market rumors. It is not a guaranteed indicator of the actual listing price and should be interpreted with caution.
            </Text>
          </View>

          {/* ── 3. LIVE MARKET PRICE (listed IPOs only) ── */}
          {hasLivePrice && (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 12 }]}>
              <SectionTitle title="Live Market Price" />
              <View style={styles.livePriceRow}>
                <Text style={[styles.livePrice, { color: colors.foreground }]}>
                  ₹
                  {(ipo.livePrice ?? 0).toLocaleString("en-IN", {
                    maximumFractionDigits: 2,
                  })}
                </Text>
                <View
                  style={[
                    styles.changeBadge,
                    {
                      backgroundColor: priceUp
                        ? colors.successLight
                        : colors.liveRedLight,
                    },
                  ]}
                >
                  <Feather
                    name={priceUp ? "trending-up" : "trending-down"}
                    size={13}
                    color={priceUp ? colors.success : colors.liveRed}
                  />
                  <Text
                    style={[
                      styles.changeText,
                      { color: priceUp ? colors.success : colors.liveRed },
                    ]}
                  >
                    {priceUp ? "+" : ""}
                    {(ipo.priceChange ?? 0).toFixed(2)} ({priceUp ? "+" : ""}
                    {(ipo.priceChangePercent ?? 0).toFixed(2)}%)
                  </Text>
                </View>
              </View>
              {ipo.listingDate && (
                <Text style={[styles.listedOnText, { color: colors.mutedForeground }]}>
                  Listed on {ipo.listingDate}
                </Text>
              )}
            </View>
          )}

          {/* ── 4. IPO DETAILS (timeline + fields) ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 16 }]}>
            <SectionTitle title="IPO Details" />

            {/* Timeline */}
            <View style={styles.timelineWrap}>
              <View style={styles.timelineTrack}>
                <View style={[styles.tlFlag, { backgroundColor: colors.primary }]}>
                  <Feather name="flag" size={9} color="#FFF" />
                </View>
                <View style={[styles.tlLine, { backgroundColor: colors.primary, flex: 1 }]} />
                <View style={[styles.tlDot, { backgroundColor: colors.warning }]} />
                <View style={[styles.tlLine, { backgroundColor: colors.muted, flex: 1 }]} />
                <View style={[styles.tlPin, { borderColor: colors.mutedForeground }]}>
                  <View style={[styles.tlPinDot, { backgroundColor: colors.mutedForeground }]} />
                </View>
              </View>
              <View style={styles.timelineLabels}>
                <View style={styles.tlItem}>
                  <Text style={[styles.tlDate, { color: colors.foreground }]}>
                    {ipo.openDate}
                  </Text>
                  <Text style={[styles.tlLabel, { color: colors.mutedForeground }]}>Open</Text>
                </View>
                <View style={[styles.tlItem, { alignItems: "center" }]}>
                  <Text style={[styles.tlDate, { color: colors.foreground }]}>
                    {ipo.closeDate}
                  </Text>
                  <Text style={[styles.tlLabel, { color: colors.mutedForeground }]}>Close</Text>
                </View>
                <View style={[styles.tlItem, { alignItems: "flex-end" }]}>
                  <Text style={[styles.tlDate, { color: colors.foreground }]}>
                    {ipo.listingDate ?? "—"}
                  </Text>
                  <Text style={[styles.tlLabel, { color: colors.mutedForeground }]}>
                    Listing*
                  </Text>
                </View>
              </View>
            </View>

            {/* Details grid */}
            <View style={[styles.detailGrid, { borderColor: colors.border }]}>
              <View style={[styles.detailRow, { borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                <View style={[styles.detailCell, { borderRightWidth: 1, borderRightColor: colors.border }]}>
                  <Text style={[styles.detailLabel, { color: colors.mutedForeground }]}>
                    Issue Price
                  </Text>
                  <Text style={[styles.detailValue, { color: colors.foreground }]}>
                    {ipo.priceRange} per equity share
                  </Text>
                </View>
                <View style={styles.detailCell}>
                  <Text style={[styles.detailLabel, { color: colors.mutedForeground }]}>
                    Face Value
                  </Text>
                  <Text style={[styles.detailValue, { color: colors.foreground }]}>—</Text>
                </View>
              </View>
              <View style={styles.detailRow}>
                <View style={[{ flex: 1, padding: 12 }]}>
                  <Text style={[styles.detailLabel, { color: colors.mutedForeground }]}>
                    Issue Size
                  </Text>
                  <Text style={[styles.detailValue, { color: colors.foreground }]}>
                    {ipo.issueSize}
                  </Text>
                </View>
              </View>
            </View>

            <Text style={[styles.noteText, { color: colors.mutedForeground }]}>
              * Subject to change
            </Text>
          </View>

          {/* ── 5. LOT SIZE DETAILS ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 14 }]}>
            <SectionTitle title="Lot Size Details" />
            <View style={[styles.table, { borderColor: colors.border }]}>
              <View style={[styles.tableRow, { backgroundColor: colors.muted, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth }]}>
                <Text style={[styles.thLeft, { color: colors.foreground }]}>Category</Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>Lots</Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>Shares</Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>Amount</Text>
              </View>
              {[
                {
                  cat: "Retail (Min)",
                  lots: 1,
                  shares: ipo.lotSize,
                  amount: perLotAmt,
                },
                {
                  cat: "sHNI (Min)",
                  lots: sHniLots,
                  shares: sHniLots * ipo.lotSize,
                  amount: sHniLots * perLotAmt,
                },
                {
                  cat: "bHNI (Min)",
                  lots: bHniLots,
                  shares: bHniLots * ipo.lotSize,
                  amount: bHniLots * perLotAmt,
                },
              ].map((row, i, arr) => (
                <View
                  key={row.cat}
                  style={[
                    styles.tableRow,
                    i < arr.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.tdLeft, { color: colors.foreground }]}>{row.cat}</Text>
                  <Text style={[styles.tdCell, { color: colors.foreground }]}>{row.lots}</Text>
                  <Text style={[styles.tdCell, { color: colors.foreground }]}>
                    {fmt(row.shares)}
                  </Text>
                  <Text style={[styles.tdCell, { color: colors.foreground }]}>
                    ₹{fmt(row.amount)}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          {/* Key Dates */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <SectionTitle title="Key Dates" />
            <View style={styles.datesGrid}>
              <View style={[styles.dateItem, { borderColor: colors.border }]}>
                <Feather name="calendar" size={14} color={colors.primary} />
                <Text style={[styles.dateLabel, { color: colors.mutedForeground }]}>Opens</Text>
                <Text style={[styles.dateValue, { color: colors.foreground }]}>{ipo.openDate}</Text>
              </View>
              <View style={[styles.dateItem, { borderColor: colors.border }]}>
                <Feather name="calendar" size={14} color={colors.warning} />
                <Text style={[styles.dateLabel, { color: colors.mutedForeground }]}>Closes</Text>
                <Text style={[styles.dateValue, { color: colors.foreground }]}>{ipo.closeDate}</Text>
              </View>
              <View style={[styles.dateItem, { borderColor: colors.border }]}>
                <Feather name="gift" size={14} color={colors.primary} />
                <Text style={[styles.dateLabel, { color: colors.mutedForeground }]}>Allotment</Text>
                <Text style={[styles.dateValue, { color: colors.foreground }]}>{ipo.allotmentDate}</Text>
              </View>
              <View style={[styles.dateItem, { borderColor: colors.border }]}>
                <Feather name="trending-up" size={14} color={colors.success} />
                <Text style={[styles.dateLabel, { color: colors.mutedForeground }]}>Listing</Text>
                <Text style={[styles.dateValue, { color: colors.foreground }]}>{ipo.listingDate}</Text>
              </View>
            </View>
          </View>

          {/* ── 6. SUBSCRIPTION DETAILS ── */}
          {!hasSubscription && ipo.status === "upcoming" && (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 10 }]}>
              <SectionTitle title="Subscription Details" />
              <View style={{ alignItems: "center", paddingVertical: 16, gap: 6 }}>
                <Feather name="clock" size={28} color={colors.mutedForeground} />
                <Text style={[styles.noteText, { color: colors.mutedForeground, textAlign: "center" }]}>
                  Awaited — subscription data will appear once this IPO opens.
                </Text>
              </View>
            </View>
          )}
          {hasSubscription && (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 14 }]}>
              <View style={styles.sectionRow}>
                <SectionTitle title="Subscription Details" />
                <View
                  style={[
                    styles.subTotalBadge,
                    {
                      backgroundColor:
                        (ipo.subscriptionTimes ?? 0) >= 5
                          ? colors.successLight
                          : (ipo.subscriptionTimes ?? 0) >= 1
                          ? colors.secondary
                          : colors.warningLight,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.subTotalText,
                      {
                        color:
                          (ipo.subscriptionTimes ?? 0) >= 5
                            ? colors.success
                            : (ipo.subscriptionTimes ?? 0) >= 1
                            ? colors.primary
                            : colors.warning,
                      },
                    ]}
                  >
                    {(ipo.subscriptionTimes ?? 0).toFixed(2)}x overall
                  </Text>
                </View>
              </View>
              <View style={styles.subBars}>
                <SubscriptionBar
                  label="Retail (RII)"
                  value={ipo.subscriptionData.retail}
                  max={maxSubscription}
                />
                <SubscriptionBar
                  label="QIB"
                  value={ipo.subscriptionData.qib}
                  max={maxSubscription}
                />
                <SubscriptionBar
                  label="NII (HNI)"
                  value={ipo.subscriptionData.nii}
                  max={maxSubscription}
                />
              </View>
              <View style={[styles.subTable, { borderColor: colors.border }]}>
                {[
                  { label: "Retail (RII)", val: ipo.subscriptionData.retail },
                  { label: "QIB", val: ipo.subscriptionData.qib },
                  { label: "NII (HNI)", val: ipo.subscriptionData.nii },
                  { label: "Overall", val: ipo.subscriptionTimes ?? 0 },
                ].map((row, idx, arr) => (
                  <View
                    key={row.label}
                    style={[
                      styles.subTableRow,
                      { borderBottomColor: colors.border },
                      idx < arr.length - 1 && styles.subTableRowBorder,
                      idx === arr.length - 1 && { backgroundColor: colors.muted },
                    ]}
                  >
                    <Text
                      style={[
                        styles.subTableLabel,
                        {
                          color:
                            idx === arr.length - 1
                              ? colors.foreground
                              : colors.mutedForeground,
                          fontFamily:
                            idx === arr.length - 1
                              ? "Inter_600SemiBold"
                              : "Inter_400Regular",
                        },
                      ]}
                    >
                      {row.label}
                    </Text>
                    <Text
                      style={[
                        styles.subTableVal,
                        {
                          color:
                            idx === arr.length - 1
                              ? colors.primary
                              : row.val >= 5
                              ? colors.success
                              : row.val >= 1
                              ? colors.foreground
                              : colors.warning,
                          fontFamily:
                            idx === arr.length - 1
                              ? "Inter_700Bold"
                              : "Inter_600SemiBold",
                        },
                      ]}
                    >
                      {row.val > 0 ? `${row.val.toFixed(2)}x` : "—"}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* ── 7. VALUATIONS ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 14 }]}>
            <SectionTitle title="Valuations" />
            <View style={[styles.valGrid, { borderColor: colors.border }]}>
              {([
                ["EPS Pre IPO", "—"],
                ["EPS Post IPO", "—"],
                ["P/E Pre IPO", "—"],
                ["P/E Post IPO", "—"],
                ["ROE", "—"],
                ["ROCE", "—"],
                ["Debt/Equity", "—"],
                ["RoNW", "—"],
                ["PAT Margin", "—"],
                ["Price to Book Value", "—"],
              ] as [string, string][]).map(([label, value], i) => (
                <View
                  key={label}
                  style={[
                    styles.valCell,
                    {
                      borderBottomColor: colors.border,
                      borderRightColor: colors.border,
                      borderRightWidth: i % 2 === 0 ? 1 : 0,
                      borderBottomWidth: i < 8 ? StyleSheet.hairlineWidth : 0,
                    },
                  ]}
                >
                  <Text style={[styles.valLabel, { color: colors.mutedForeground }]}>
                    {label}
                  </Text>
                  <Text style={[styles.valValue, { color: colors.foreground }]}>{value}</Text>
                </View>
              ))}
            </View>
            <View style={[styles.mktCapRow, { borderColor: colors.border, borderTopColor: colors.border }]}>
              <Text style={[styles.valLabel, { color: colors.mutedForeground }]}>Market Cap.</Text>
              <Text style={[styles.valValue, { color: colors.foreground }]}>— Cr.</Text>
            </View>
          </View>

          {/* ── 8. COMPANY FINANCIALS ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 14 }]}>
            <SectionTitle title="Company Financials (in Crs)" />
            <View style={[styles.table, { borderColor: colors.border }]}>
              <View
                style={[
                  styles.tableRow,
                  {
                    backgroundColor: colors.muted,
                    borderBottomColor: colors.border,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text style={[styles.thLeft, { color: colors.foreground, flex: 1.6 }]}>{""}</Text>
                {["FY25", "FY24", "FY23"].map((y) => (
                  <Text key={y} style={[styles.thCell, { color: colors.foreground }]}>
                    {y}
                  </Text>
                ))}
              </View>
              {[
                "Assets",
                "Revenue",
                "Profit After Tax",
                "Net Worth",
                "Reserves & Surplus",
                "Total Borrowing",
              ].map((row, i, arr) => (
                <View
                  key={row}
                  style={[
                    styles.tableRow,
                    i < arr.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.tdLeft, { color: colors.foreground, flex: 1.6 }]}>
                    {row}
                  </Text>
                  {["—", "—", "—"].map((v, j) => (
                    <Text key={j} style={[styles.tdCell, { color: colors.mutedForeground }]}>
                      {v}
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          </View>

          {/* ── 9. RESERVATION CATEGORY WISE ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 14 }]}>
            <SectionTitle title="Reservation Category Wise" />
            <View style={[styles.table, { borderColor: colors.border }]}>
              <View
                style={[
                  styles.tableRow,
                  {
                    backgroundColor: colors.muted,
                    borderBottomColor: colors.border,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text style={[styles.thLeft, { color: colors.foreground }]}>Category</Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>Shares</Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>%</Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>Allottees</Text>
              </View>
              {[
                "Anchor Investor",
                "QIB",
                "NII",
                "bHNI",
                "sHNI",
                "Retail",
                "Total",
              ].map((cat, i, arr) => (
                <View
                  key={cat}
                  style={[
                    styles.tableRow,
                    i < arr.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: colors.border,
                    },
                    cat === "Total" && { backgroundColor: colors.muted },
                  ]}
                >
                  <Text style={[styles.tdLeft, { color: colors.foreground }]}>{cat}</Text>
                  <Text style={[styles.tdCell, { color: colors.mutedForeground }]}>—</Text>
                  <Text style={[styles.tdCell, { color: colors.mutedForeground }]}>—</Text>
                  <Text style={[styles.tdCell, { color: colors.mutedForeground }]}>—</Text>
                </View>
              ))}
            </View>
          </View>

          {/* ── 10. PEERS COMPARISON ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 14 }]}>
            <SectionTitle title="Peers Comparison" />
            <View style={[styles.table, { borderColor: colors.border }]}>
              <View
                style={[
                  styles.tableRow,
                  {
                    backgroundColor: colors.muted,
                    borderBottomColor: colors.border,
                    borderBottomWidth: StyleSheet.hairlineWidth,
                  },
                ]}
              >
                <Text style={[styles.thLeft, { color: colors.foreground, flex: 1.8 }]}>
                  Company
                </Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>P/B</Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>P/E</Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>RoNW</Text>
                <Text style={[styles.thCell, { color: colors.foreground }]}>Rev (Cr)</Text>
              </View>
              <View style={styles.tableRow}>
                <Text style={[styles.tdLeft, { color: colors.foreground, flex: 1.8 }]}>
                  {ipo.name}
                </Text>
                {["—", "—", "—", "—"].map((v, j) => (
                  <Text key={j} style={[styles.tdCell, { color: colors.mutedForeground }]}>
                    {v}
                  </Text>
                ))}
              </View>
            </View>
          </View>

          {/* ── 11. ABOUT COMPANY ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 10 }]}>
            <SectionTitle title="About Company" />
            <Text style={[styles.bodyText, { color: colors.mutedForeground }]}>
              Company description not available.
            </Text>
          </View>

          {/* ── 12. PROMOTERS ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 12 }]}>
            <SectionTitle title="Promoter(s)" />
            <InfoRow label="Pre Issue Share Holding" value="—" />
            <InfoRow label="Post Issue Share Holding" value="—" last />
            <Text style={[styles.subSectionTitle, { color: colors.foreground }]}>
              Company Promoter(s)
            </Text>
            <Text style={[styles.bodyText, { color: colors.mutedForeground }]}>
              — Not available
            </Text>
          </View>

          {/* ── 13. ISSUE OBJECTIVES ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 10 }]}>
            <SectionTitle title="Issue Objective(s)" />
            <Text style={[styles.bodyText, { color: colors.mutedForeground }]}>
              Issue objectives not available.
            </Text>
          </View>

          {/* ── 14. ANCHOR INVESTORS ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 10 }]}>
            <View style={styles.sectionRow}>
              <SectionTitle title="Anchor Investors" />
              <Text style={styles.anchorEmoji}>⚓</Text>
            </View>
            <Text style={[styles.bodyText, { color: colors.mutedForeground }]}>
              Anchor investor details not available.
            </Text>
          </View>

          {/* ── 15. KNOW BEFORE INVESTING ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 12 }]}>
            <SectionTitle title="Know Before Investing" />
            <View style={[styles.kbiTabRow, { borderBottomColor: colors.border }]}>
              <Pressable
                onPress={() => setKbiTab("strengths")}
                style={[
                  styles.kbiTab,
                  kbiTab === "strengths" && {
                    borderBottomWidth: 2,
                    borderBottomColor: colors.primary,
                  },
                ]}
              >
                <Feather
                  name="thumbs-up"
                  size={14}
                  color={kbiTab === "strengths" ? colors.primary : colors.mutedForeground}
                />
                <Text
                  style={[
                    styles.kbiTabText,
                    { color: kbiTab === "strengths" ? colors.primary : colors.mutedForeground },
                  ]}
                >
                  Strengths
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setKbiTab("risks")}
                style={[
                  styles.kbiTab,
                  kbiTab === "risks" && {
                    borderBottomWidth: 2,
                    borderBottomColor: colors.liveRed,
                  },
                ]}
              >
                <Feather
                  name="alert-triangle"
                  size={14}
                  color={kbiTab === "risks" ? colors.liveRed : colors.mutedForeground}
                />
                <Text
                  style={[
                    styles.kbiTabText,
                    { color: kbiTab === "risks" ? colors.liveRed : colors.mutedForeground },
                  ]}
                >
                  Risks
                </Text>
              </Pressable>
            </View>
            <Text style={[styles.bodyText, { color: colors.mutedForeground }]}>
              {kbiTab === "strengths"
                ? "Strength details not available."
                : "Risk details not available."}
            </Text>
          </View>

          {/* ── 16. COMPANY CONTACT ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 12 }]}>
            <SectionTitle title="Company Contact Details" />
            <InfoRow label="Name" value={`${ipo.name} IPO`} />
            <InfoRow label="Address" value="—" />
            <InfoRow label="Phone" value="—" />
            <InfoRow label="Email" value="—" />
            <InfoRow label="Website" value="—" last />
          </View>

          {/* ── 17. REGISTRAR CONTACT ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 12 }]}>
            <SectionTitle title="Registrar Contact Details" />
            <InfoRow label="Name" value="—" />
            <InfoRow label="Phone" value="—" />
            <InfoRow label="Email" value="—" />
            <InfoRow label="Website" value="—" last />
          </View>

          {/* ── 18. DISCLAIMER ── */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, gap: 8 }]}>
            <SectionTitle title="Disclaimer" />
            <Text style={[styles.bodyText, { color: colors.mutedForeground }]}>
              No financial information whatsoever published anywhere, within this application, should be considered as an advice to buy or sell securities or as advice to invest or not invest in any company. This app is purely for educational and informational purposes.
            </Text>
          </View>

          <Text style={[styles.lastUpdated, { color: colors.mutedForeground }]}>
            Last updated: {ipo.lastUpdated}
          </Text>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingBottom: 14,
    zIndex: 10,
    ...Platform.select({
      ios: {
        shadowColor: "#1A1A2E",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: { elevation: 3 },
      web: { boxShadow: "0 4px 10px rgba(26,26,46,0.06)" },
    }),
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerCenter: { flex: 1 },
  headerTitle: { fontSize: 17, fontFamily: "Inter_700Bold", letterSpacing: -0.2 },
  headerSub: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 1 },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
    gap: 4,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.5 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 32,
  },
  loadingText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  errorTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  errorSub: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 20,
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
    marginTop: 8,
  },
  backBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#FFF" },
  content: { padding: 16, gap: 14 },

  card: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    gap: 14,
    ...Platform.select({
      ios: {
        shadowColor: "#1A1A2E",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: { elevation: 2 },
      web: { boxShadow: "0 2px 8px rgba(26,26,46,0.05)" },
    }),
  },

  sectionTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  sectionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  heroRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  logo: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  logoText: { fontSize: 22, fontFamily: "Inter_700Bold" },
  heroName: { fontSize: 16, fontFamily: "Inter_700Bold", letterSpacing: -0.2, lineHeight: 22 },
  heroDate: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 3 },
  quickStats: {
    flexDirection: "row",
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
    marginTop: 4,
  },
  quickStat: { flex: 1, padding: 12, gap: 4 },
  quickStatDivider: { width: 1 },
  quickStatLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  quickStatValue: { fontSize: 16, fontFamily: "Inter_700Bold" },

  gmpRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  gmpKey: { fontSize: 13, fontFamily: "Inter_500Medium", width: 110 },
  gmpVal: { fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1 },

  noteText: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    lineHeight: 17,
    fontStyle: "italic",
  },

  livePriceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  livePrice: { fontSize: 28, fontFamily: "Inter_800ExtraBold", letterSpacing: -0.5 },
  changeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  changeText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  listedOnText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  datesGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  dateItem: {
    width: "47%",
    alignItems: "center",
    gap: 4,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  dateLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  dateValue: { fontSize: 12, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  subHeader: {
    flexDirection: "row",
    alignItems: "center",
    height: 24,
  },

  timelineWrap: { gap: 8 },
  timelineTrack: {
    flexDirection: "row",
    alignItems: "center",
    height: 24,
  },
  tlFlag: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  tlLine: { height: 3, borderRadius: 2 },
  tlDot: { width: 14, height: 14, borderRadius: 7 },
  tlPin: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  tlPinDot: { width: 6, height: 6, borderRadius: 3 },
  timelineLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  tlItem: { flex: 1, gap: 2 },
  tlDate: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  tlLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },

  detailGrid: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
  detailRow: { flexDirection: "row" },
  detailCell: { flex: 1, padding: 12, gap: 4 },
  detailLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  detailValue: { fontSize: 13, fontFamily: "Inter_600SemiBold", lineHeight: 20 },

  table: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
  tableRow: { flexDirection: "row", alignItems: "center" },
  thLeft: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  thCell: {
    flex: 1,
    paddingHorizontal: 6,
    paddingVertical: 10,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    textAlign: "right",
  },
  tdLeft: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  tdCell: {
    flex: 1,
    paddingHorizontal: 6,
    paddingVertical: 12,
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "right",
  },

  subTotalBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  subTotalText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  subBars: { gap: 14 },
  subBar: { gap: 6 },
  subBarHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  subBarLabel: { fontSize: 13, fontFamily: "Inter_500Medium" },
  subBarValue: { fontSize: 13, fontFamily: "Inter_700Bold" },
  subBarTrack: { height: 8, borderRadius: 4 },
  subBarFill: { height: 8, borderRadius: 4 },
  subTable: { borderRadius: 12, borderWidth: 1, overflow: "hidden" },
  subTableRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  subTableRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth },
  subTableLabel: { fontSize: 13 },
  subTableVal: { fontSize: 14 },

  valGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
  valCell: { width: "50%", padding: 12, gap: 4 },
  valLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  valValue: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  mktCapRow: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },

  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    paddingVertical: 8,
    gap: 16,
  },
  infoLabel: { fontSize: 13, fontFamily: "Inter_400Regular", flex: 1 },
  infoValue: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    flex: 1.5,
    textAlign: "right",
  },

  subSectionTitle: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    marginTop: 4,
  },
  bodyText: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 20 },

  anchorEmoji: { fontSize: 18 },

  kbiTabRow: {
    flexDirection: "row",
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 4,
  },
  kbiTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  kbiTabText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },

  lastUpdated: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    paddingTop: 4,
  },
});
