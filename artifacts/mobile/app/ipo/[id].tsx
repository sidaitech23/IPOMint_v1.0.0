import { useGetIpo } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React from "react";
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

function StatCard({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  const colors = useColors();
  return (
    <View style={[styles.statCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.statCardLabel, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[styles.statCardValue, { color: accent ? colors.primary : colors.foreground }]}>
        {value}
      </Text>
    </View>
  );
}

function SectionTitle({ title }: { title: string }) {
  const colors = useColors();
  return (
    <Text style={[styles.sectionTitle, { color: colors.foreground }]}>{title}</Text>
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
  const hasLivePrice = ipo?.livePrice != null && (ipo?.status === "listed" || ipo?.status === "closed");
  const priceUp = (ipo?.priceChangePercent ?? 0) >= 0;

  const maxSubscription = Math.max(
    ipo?.subscriptionData?.retail ?? 0,
    ipo?.subscriptionData?.qib ?? 0,
    ipo?.subscriptionData?.nii ?? 0,
    ipo?.subscriptionTimes ?? 0,
    1
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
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
                <Text style={[styles.headerTitle, { color: colors.foreground }]} numberOfLines={1}>
                  {ipo.name}
                </Text>
                <Text style={[styles.headerSub, { color: colors.mutedForeground }]}>
                  {ipo.industry} · {ipo.category.toUpperCase()}
                </Text>
              </>
            ) : (
              <Text style={[styles.headerTitle, { color: colors.foreground }]}>IPO Detail</Text>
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
                  <Text style={[styles.statusText, { color: statusColor }]}>{statusLabel}</Text>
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

      {/* Content */}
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
          {/* Logo + Ticker row */}
          <View style={[styles.logoSection, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.logo, { backgroundColor: ipo.logoColor + "20", borderColor: ipo.logoColor + "40" }]}>
              <Text style={[styles.logoText, { color: ipo.logoColor }]}>{ipo.logoInitial}</Text>
            </View>
            <View style={styles.logoInfo}>
              <Text style={[styles.ipoFullName, { color: colors.foreground }]}>{ipo.name}</Text>
              <Text style={[styles.ipoTicker, { color: colors.mutedForeground }]}>
                {ipo.ticker} · {ipo.industry}
              </Text>
            </View>
          </View>

          {/* Live market price (listed IPOs) */}
          {hasLivePrice && (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <SectionTitle title="Live Market Price" />
              <View style={styles.livePriceRow}>
                <Text style={[styles.livePrice, { color: colors.foreground }]}>
                  ₹{(ipo.livePrice ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                </Text>
                <View
                  style={[
                    styles.changeBadge,
                    { backgroundColor: priceUp ? colors.successLight : colors.liveRedLight },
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

          {/* GMP Badge */}
          {(ipo.gmp ?? 0) !== 0 && !hasLivePrice && (
            <View
              style={[
                styles.gmpCard,
                {
                  backgroundColor: gmpPositive ? colors.successLight : colors.liveRedLight,
                  borderColor: gmpPositive ? colors.success + "40" : colors.liveRed + "40",
                },
              ]}
            >
              <Feather
                name={gmpPositive ? "trending-up" : "trending-down"}
                size={18}
                color={gmpPositive ? colors.success : colors.liveRed}
              />
              <View>
                <Text
                  style={[
                    styles.gmpLabel,
                    { color: gmpPositive ? colors.success : colors.liveRed },
                  ]}
                >
                  Grey Market Premium (GMP)
                </Text>
                <Text
                  style={[
                    styles.gmpValue,
                    { color: gmpPositive ? colors.success : colors.liveRed },
                  ]}
                >
                  {gmpPositive ? "+" : ""}₹{ipo.gmp} ({gmpPositive ? "+" : ""}{ipo.gmpPercent}%)
                </Text>
              </View>
            </View>
          )}

          {/* Key Stats */}
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <SectionTitle title="Issue Details" />
            <View style={styles.statsGrid}>
              <StatCard label="Price Band" value={ipo.priceRange} />
              <StatCard label="Lot Size" value={`${ipo.lotSize} shares`} />
              <StatCard label="Issue Size" value={ipo.issueSize} />
              {ipo.rating > 0 && (
                <StatCard label="Rating" value={`${ipo.rating}/10`} accent />
              )}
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
                <Feather name="trending-up" size={14} color={colors.success} />
                <Text style={[styles.dateLabel, { color: colors.mutedForeground }]}>Listing</Text>
                <Text style={[styles.dateValue, { color: colors.foreground }]}>{ipo.listingDate}</Text>
              </View>
            </View>
          </View>

          {/* Subscription Section */}
          {(ipo.status === "live" || ipo.status === "closed" || ipo.status === "listed") && (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.subHeader}>
                <SectionTitle title="Subscription" />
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

              {/* Summary table */}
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
                          color: idx === arr.length - 1 ? colors.foreground : colors.mutedForeground,
                          fontFamily: idx === arr.length - 1 ? "Inter_600SemiBold" : "Inter_400Regular",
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
                          fontFamily: idx === arr.length - 1 ? "Inter_700Bold" : "Inter_600SemiBold",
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

          {/* Last updated */}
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
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 3 },
      web: { boxShadow: "0 4px 10px rgba(26,26,46,0.06)" },
    }),
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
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
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 32 },
  loadingText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  errorTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  errorSub: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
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
  logoSection: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  logo: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  logoText: { fontSize: 22, fontFamily: "Inter_700Bold" },
  logoInfo: { flex: 1 },
  ipoFullName: { fontSize: 16, fontFamily: "Inter_700Bold", letterSpacing: -0.2 },
  ipoTicker: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  card: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    gap: 14,
  },
  sectionTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  statCard: {
    flex: 1,
    minWidth: "44%",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  statCardLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  statCardValue: { fontSize: 14, fontFamily: "Inter_700Bold" },
  gmpCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  gmpLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  gmpValue: { fontSize: 18, fontFamily: "Inter_700Bold", marginTop: 2 },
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
  datesGrid: { flexDirection: "row", gap: 10 },
  dateItem: {
    flex: 1,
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
    justifyContent: "space-between",
  },
  subTotalBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
  },
  subTotalText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  subBars: { gap: 14 },
  subBar: { gap: 6 },
  subBarHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  subBarLabel: { fontSize: 13, fontFamily: "Inter_500Medium" },
  subBarValue: { fontSize: 13, fontFamily: "Inter_700Bold" },
  subBarTrack: { height: 8, borderRadius: 4 },
  subBarFill: { height: 8, borderRadius: 4 },
  subTable: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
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
  lastUpdated: { fontSize: 11, fontFamily: "Inter_400Regular", textAlign: "center", paddingTop: 4 },
});
