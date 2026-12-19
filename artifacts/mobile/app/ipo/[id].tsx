import { readGmp } from "@/utils/gmpDisplay";
import {
  parsePriceNumber,
  calculateOneLotValue,
  calculateEstimatedListing,
  getTimelineStepStatuses,
  formatMintScoreDisplay,
  formatPriceBand,
} from "@/utils/ipoCalculations";
import { useGetIpo } from "@workspace/api-client-react";
import { Feather, Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  StatusBar,
  Share,
  Linking,
  Animated,
  useWindowDimensions,
  LayoutChangeEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useWatchlist } from "@/context/WatchlistContext";
import { CompanyLogo } from "@/components/CompanyLogo";
import { IPODetailSkeleton } from "@/components/loading/IPODetailSkeleton";
import { BlurView } from "expo-blur";
import Svg, { Circle } from "react-native-svg";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/apiFetch";
import Reanimated, {
  FadeInDown,
  FadeInUp,
} from "react-native-reanimated";

type TabName = "Overview" | "Details" | "Subscription" | "Financials" | "GMP" | "Documents";

const TABS: TabName[] = ["Overview", "Details", "Subscription", "Financials", "GMP", "Documents"];

function fmt(n: number | null | undefined): string {
  if (n == null || isNaN(n)) return "—";
  return n.toLocaleString("en-IN");
}


export default function IPODetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { isInWatchlist, toggleWatchlist } = useWatchlist();

  const [activeTab, setActiveTab] = useState<TabName>("Overview");
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [objectsExpanded, setObjectsExpanded] = useState(false);
  const [heroHeight, setHeroHeight] = useState(320);

  const mainScrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const tabScrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const tabLayouts = useRef<Record<string, { x: number; width: number }>>({}).current;
  const scrollY = useRef(new Animated.Value(0)).current;

  // Query Primary IPO Detail Data
  const { data: ipo, isLoading, isError, refetch, isRefetching } = useGetIpo(id as string, {
    query: {
      enabled: !!id,
      staleTime: 60 * 1000,
    } as any,
  });

  // Queries for Sub-tables
  const { data: gmpHistory = [] } = useQuery<any[]>({
    queryKey: ["gmp-history", id],
    queryFn: async () => {
      const res = await apiFetch(`/api/ipos/${id}/gmp-history`);
      return res.ok ? res.json() : [];
    },
    enabled: !!id,
  });

  const { data: subHistory = [] } = useQuery<any[]>({
    queryKey: ["subscription-history", id],
    queryFn: async () => {
      const res = await apiFetch(`/api/ipos/${id}/subscription-history`);
      return res.ok ? res.json() : [];
    },
    enabled: !!id,
  });

  const { data: financials = [] } = useQuery<any[]>({
    queryKey: ["financials", id],
    queryFn: async () => {
      const res = await apiFetch(`/api/ipos/${id}/financials`);
      return res.ok ? res.json() : [];
    },
    enabled: !!id,
  });

  const { data: documents = [] } = useQuery<any[]>({
    queryKey: ["documents", id],
    queryFn: async () => {
      const res = await apiFetch(`/api/ipos/${id}/documents`);
      return res.ok ? res.json() : [];
    },
    enabled: !!id,
  });

  const { data: insights } = useQuery<any>({
    queryKey: ["insights", id],
    queryFn: async () => {
      const res = await apiFetch(`/api/ipos/${id}/insights`);
      return res.ok ? res.json() : null;
    },
    enabled: !!id,
  });

  const inWatchlist = ipo ? isInWatchlist(ipo.id) : false;
  const topPad = Platform.OS === "web" ? 12 : Math.max(insets.top, StatusBar.currentHeight || 24);

  // Derived Calculations
  const maxPrice = useMemo(() => parsePriceNumber(ipo?.priceRange), [ipo]);
  const lotSizeVal = ipo?.lotSize || 0;
  const minInvestment = useMemo(
    () => calculateOneLotValue(maxPrice, lotSizeVal),
    [maxPrice, lotSizeVal]
  );

  const statusBg =
    ipo?.status === "live"
      ? colors.primarySoft || "#E6FDF5"
      : ipo?.status === "upcoming"
      ? "#FEF3C7"
      : colors.muted;

  const statusColor =
    ipo?.status === "live"
      ? colors.primary
      : ipo?.status === "upcoming"
      ? "#D97706"
      : colors.textSecondary;

  const statusLabel =
    ipo?.status === "live"
      ? "● LIVE"
      : ipo?.status === "upcoming"
      ? "UPCOMING"
      : ipo?.status === "closed"
      ? "CLOSED"
      : "LISTED";

  const rhp = (ipo as any)?.rhpDetails || {};
  const aboutCompanyText = rhp.aboutCompany || "Company description is not available in IPO-Mint yet.";

  const objectsList = useMemo(() => {
    if ((ipo as any)?.company?.objectsOfIssue && Array.isArray((ipo as any).company.objectsOfIssue)) {
      return (ipo as any).company.objectsOfIssue;
    }
    return [];
  }, [ipo]);

  const handleWatchlist = () => {
    if (!ipo) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    toggleWatchlist(ipo.id, ipo.name);
  };

  const handleShare = async () => {
    if (!ipo) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const { value: gmpNum } = readGmp(ipo);
    try {
      await Share.share({
        message: `Check out ${ipo.name} IPO on IPO Mint! Price: ${ipo.priceRange}, Lot Size: ${ipo.lotSize || "—"}, GMP: ${gmpNum != null ? `₹${gmpNum}` : "TBA"}`,
      });
    } catch {}
  };

  // Tab Change Handler (Auto-scroll tab & Scroll content to start of tab content)
  const handleSelectTab = (tab: TabName) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActiveTab(tab);

    // Auto-scroll Horizontal Tab Bar so selected tab is visible
    const layout = tabLayouts[tab];
    if (layout && tabScrollViewRef.current) {
      const scrollX = Math.max(0, layout.x - (windowWidth / 2 - layout.width / 2));
      tabScrollViewRef.current.scrollTo({ x: scrollX, animated: true });
    }

    // Scroll vertical offset to tab content start if scrolled far down
    if (mainScrollViewRef.current && heroHeight > 0) {
      mainScrollViewRef.current.scrollTo({ y: heroHeight, animated: true });
    }
  };

  if (isLoading) {
    return <IPODetailSkeleton />;
  }

  if (isError || !ipo) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <Feather name="alert-circle" size={40} color={colors.liveRed} />
        <Text style={[styles.errorTitle, { color: colors.foreground }]}>IPO Not Found</Text>
        <Text style={[styles.errorSub, { color: colors.mutedForeground }]}>
          This IPO may have been removed or is temporarily unavailable.
        </Text>
        <Pressable onPress={() => router.back()} style={[styles.backBtn, { backgroundColor: colors.primary }]}>
          <Feather name="arrow-left" size={15} color="#FFF" />
          <Text style={styles.backBtnText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* ─── FIXED Top App Header ─── */}
      <View style={[styles.fixedHeader, { backgroundColor: colors.card, borderBottomColor: colors.border, paddingTop: topPad }]}>
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.back();
            }}
            style={[styles.iconBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name="chevron-left" size={24} color={colors.foreground} />
          </Pressable>

          <View style={{ flex: 1, paddingHorizontal: 8 }}>
            <Text style={[styles.headerTitle, { color: colors.foreground }]} numberOfLines={1}>
              {ipo.name}
            </Text>
          </View>

          <View style={styles.headerActions}>
            <Pressable onPress={handleWatchlist} style={[styles.iconBtn, { backgroundColor: colors.muted }]}>
              <Ionicons
                name={inWatchlist ? "bookmark" : "bookmark-outline"}
                size={18}
                color={inWatchlist ? colors.primary : colors.foreground}
              />
            </Pressable>
            <Pressable onPress={handleShare} style={[styles.iconBtn, { backgroundColor: colors.muted }]}>
              <Feather name="share-2" size={18} color={colors.foreground} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* ─── ScrollView with stickyHeaderIndices={[1]} ─── */}
      <Animated.ScrollView
        ref={mainScrollViewRef}
        stickyHeaderIndices={[1]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 60 }]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} tintColor={colors.primary} />}
      >
        {/* INDEX 0: Hero Summary Card (Scrolls away cleanly!) */}
        <View onLayout={(e: LayoutChangeEvent) => setHeroHeight(e.nativeEvent.layout.height)}>
          <Reanimated.View
            entering={FadeInDown.duration(300).delay(20)}
            style={[styles.heroCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            {/* Top Identity Row */}
            <View style={styles.heroTopRow}>
              <CompanyLogo
                logo={(ipo as any).logo}
                logoUrl={(ipo as any).logoUrl || (ipo as any).company?.logoUrl}
                symbol={(ipo as any).symbol || ipo.ticker}
                name={ipo.name}
                width={88}
                height={48}
              />
              <View style={styles.heroTitleCol}>
                <Text style={[styles.heroCompanyName, { color: colors.foreground }]} numberOfLines={1}>
                  {ipo.name}
                </Text>
                <View style={styles.heroMetaBadges}>
                  <Text style={[styles.typeBadgeText, { color: colors.textSecondary }]}>
                    {(ipo as any).type || "Mainboard"} • {(ipo as any).exchange || "NSE"}
                  </Text>
                  <View style={[styles.compactStatusChip, { backgroundColor: statusBg }]}>
                    <Text style={[styles.compactStatusText, { color: statusColor }]}>{statusLabel}</Text>
                  </View>
                </View>
              </View>
            </View>

            {/* Offer Date Row */}
            <View style={[styles.offerDateRow, { backgroundColor: colors.muted }]}>
              <Feather name="calendar" size={13} color={colors.primary} />
              <Text style={[styles.offerDateLabel, { color: colors.mutedForeground }]}>Offer Dates:</Text>
              <Text style={[styles.offerDateValue, { color: colors.foreground }]}>
                {ipo.openDate} – {ipo.closeDate}
              </Text>
            </View>

            {/* Live / Delayed Secondary Market Quote Banner (if listed) */}
            {(ipo as any).quote && (() => {
              const q = (ipo as any).quote;
              const hasChange = q.change != null;
              const isUp = hasChange ? q.change >= 0 : null;
              const bgColor = hasChange ? (isUp ? "#ECFDF5" : "#FEF2F2") : "#F8FAFC";
              const borderColor = hasChange ? (isUp ? "#A7F3D0" : "#FECACA") : "#E2E8F0";
              const textColor = hasChange ? (isUp ? "#059669" : "#DC2626") : "#64748B";
              const changeStr = hasChange ? ` (${isUp ? "+" : ""}${q.changePercent}%)` : " (—)";

              return (
                <View style={[styles.offerDateRow, { backgroundColor: bgColor, borderColor, borderWidth: 1, marginTop: 6 }]}>
                  <Feather name={isUp === false ? "trending-down" : "trending-up"} size={14} color={textColor} />
                  <Text style={{ fontSize: 13, fontFamily: "Inter_700Bold", color: textColor }}>
                    CMP: ₹{q.price}{changeStr}
                  </Text>
                  <Text style={{ fontSize: 11, fontFamily: "Inter_500Medium", color: colors.mutedForeground, marginLeft: "auto" }}>
                    {q.isStale
                      ? (q.asOf
                          ? `Delayed • Last updated ${new Date(q.asOf).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })}`
                          : "Delayed")
                      : (q.asOf
                          ? `Live • ${new Date(q.asOf).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })}`
                          : "Live")}
                  </Text>
                </View>
              );
            })()}
            {(ipo as any).quote?.previousClose != null && (
              <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 2, marginRight: 4 }}>
                <Text style={{ fontSize: 11, fontFamily: "Inter_500Medium", color: colors.mutedForeground }}>
                  Previous Close: ₹{(ipo as any).quote.previousClose}
                </Text>
              </View>
            )}

            {/* 2x2 Compact Metric Grid */}
            <View style={[styles.heroMetricGrid, { borderColor: colors.border }]}>
              {/* Top-Left: Price Band */}
              <View style={[styles.metricCell, styles.cellBorderRight, styles.cellBorderBottom, { borderColor: colors.border }]}>
                <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>PRICE BAND</Text>
                <Text style={[styles.metricValue, { color: colors.foreground }]}>{formatPriceBand(ipo.priceRange)}</Text>
              </View>

              {/* Top-Right: Lot Size */}
              <View style={[styles.metricCell, styles.cellBorderBottom, { borderColor: colors.border }]}>
                <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>LOT SIZE</Text>
                <Text style={[styles.metricValue, { color: colors.foreground }]}>
                  {ipo.lotSize ? `${ipo.lotSize} Shares` : "—"}
                </Text>
              </View>

              {/* Bottom-Left: Issue Size */}
              <View style={[styles.metricCell, styles.cellBorderRight, { borderColor: colors.border }]}>
                <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>ISSUE SIZE</Text>
                <Text style={[styles.metricValue, { color: colors.foreground }]}>{ipo.issueSize || "—"}</Text>
              </View>

              {/* Bottom-Right: Min Investment */}
              <View style={styles.metricCell}>
                <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>ONE LOT VALUE</Text>
                <Text style={[styles.metricValue, { color: colors.primary }]}>{minInvestment > 0 ? `₹${fmt(minInvestment)}` : "—"}</Text>
              </View>
            </View>

            {/* 3-Column Footer Row */}
            <View style={styles.heroFooter3Col}>
              <View style={styles.col3Item}>
                <Text style={[styles.col3Label, { color: colors.textSecondary }]}>Face Value</Text>
                <Text style={[styles.col3Val, { color: colors.foreground }]}>₹10</Text>
              </View>
              <View style={styles.col3Item}>
                <Text style={[styles.col3Label, { color: colors.textSecondary }]}>Issue Type</Text>
                <Text style={[styles.col3Val, { color: colors.foreground }]}>{(ipo as any).issue?.issueType || "—"}</Text>
              </View>
              <View style={styles.col3Item}>
                <Text style={[styles.col3Label, { color: colors.textSecondary }]}>Listing At</Text>
                <Text style={[styles.col3Val, { color: colors.foreground }]}>{(ipo as any).exchange || "NSE / BSE"}</Text>
              </View>
            </View>
          </Reanimated.View>
        </View>

        {/* INDEX 1: STICKY DETAIL NAVIGATION TAB BAR (Sticks directly below fixed header!) */}
        <View style={[styles.stickyTabContainer, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <ScrollView
            ref={tabScrollViewRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.stickyTabScrollContent}
          >
            {TABS.map((tab) => {
              const isSelected = activeTab === tab;
              return (
                <Pressable
                  key={tab}
                  onLayout={(e: LayoutChangeEvent) => {
                    tabLayouts[tab] = { x: e.nativeEvent.layout.x, width: e.nativeEvent.layout.width };
                  }}
                  onPress={() => handleSelectTab(tab)}
                  style={styles.tabItemBtn}
                >
                  <Text
                    style={[
                      styles.tabItemText,
                      {
                        color: isSelected ? "#10B981" : "#64748B",
                        fontFamily: isSelected ? "Inter_600SemiBold" : "Inter_500Medium",
                      },
                    ]}
                  >
                    {tab}
                  </Text>
                  {isSelected && <View style={styles.activeMintIndicator} />}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* INDEX 2: TAB CONTENT PANELS */}
        <View style={styles.tabPanelWrapper}>
          {activeTab === "Overview" && (
            <Reanimated.View entering={FadeInDown.duration(200)} style={styles.panelGap}>
              {/* 1. IPO Mint Score */}
              <View style={[styles.cardElevated, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>IPO MINT SCORE</Text>
                <View style={styles.scoreRow}>
                  {(() => {
                    const { scoreText, verdictText, arcPercent } = formatMintScoreDisplay(
                      insights?.mintScore?.score,
                      insights?.mintScore?.verdict
                    );
                    return (
                      <>
                        <View style={styles.scoreDonutWrap}>
                          <Svg width="72" height="72" viewBox="0 0 72 72">
                            <Circle cx="36" cy="36" r="28" stroke={colors.muted || "#E2E8F0"} strokeWidth="6" fill="none" />
                            <Circle
                              cx="36"
                              cy="36"
                              r="28"
                              stroke="#10B981"
                              strokeWidth="6"
                              strokeDasharray={`${(arcPercent / 100) * 175.9} 175.9`}
                              strokeLinecap="round"
                              fill="none"
                              transform="rotate(-90 36 36)"
                            />
                          </Svg>
                          <View style={styles.scoreTextOverlay}>
                            <Text style={[styles.scoreVal, { color: colors.foreground }]}>{scoreText}</Text>
                          </View>
                        </View>

                        <View style={styles.scoreDetailCol}>
                          <Text style={[styles.scoreVerdict, { color: "#10B981" }]}>{verdictText}</Text>
                          <Text style={[styles.scoreSubtitle, { color: colors.mutedForeground }]}>
                            Based on available valuation, subscription, GMP & financial metrics.
                          </Text>
                        </View>
                      </>
                    );
                  })()}
                </View>
              </View>

              {/* 2. Timeline */}
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>IPO TIMELINE</Text>
                <View style={styles.timelineRow}>
                  {(() => {
                    const steps = getTimelineStepStatuses(ipo.status);
                    return [
                      { title: "Offer Start", date: ipo.openDate, status: steps.offerStart },
                      { title: "Offer End", date: ipo.closeDate, status: steps.offerEnd },
                      { title: "Allotment", date: ipo.allotmentDate || "TBA", status: steps.allotment },
                      { title: "Listing", date: ipo.listingDate || "TBA", status: steps.listing },
                    ];
                  })().map((item, idx, arr) => (
                    <View key={item.title} style={styles.timelineStep}>
                      <View style={{ flexDirection: "row", alignItems: "center" }}>
                        <View
                          style={[
                            styles.timelineDot,
                            {
                              backgroundColor:
                                item.status === "completed"
                                  ? "#10B981"
                                  : item.status === "current"
                                  ? "#10B981"
                                  : colors.border,
                            },
                          ]}
                        >
                          {item.status === "completed" && <Feather name="check" size={10} color="#FFF" />}
                        </View>
                        {idx < arr.length - 1 && (
                          <View style={[styles.timelineLine, { backgroundColor: item.status === "completed" ? "#10B981" : colors.border }]} />
                        )}
                      </View>
                      <Text style={[styles.timelineStepTitle, { color: colors.foreground }]}>{item.title}</Text>
                      <Text style={[styles.timelineStepDate, { color: colors.mutedForeground }]}>{item.date}</Text>
                    </View>
                  ))}
                </View>
              </View>

              {/* 3. GMP Section */}
              <View style={[styles.cardGmpAccent, { backgroundColor: colors.card, borderColor: "#D1FAE5" }]}>
                <View style={styles.cardHeaderRow}>
                  <Text style={[styles.cardTitleText, { color: colors.foreground }]}>EXPECTED PREMIUM (GMP)</Text>
                  <View style={styles.unofficialChip}>
                    <Text style={[styles.unofficialText, { color: colors.mutedForeground }]}>Unofficial Market Indicator</Text>
                  </View>
                </View>

                {(() => {
                  const { value: gmpVal, percent: gmpPct } = readGmp(ipo);

                  if (gmpVal == null || Number(gmpVal) === 0) {
                    return (
                      <View style={styles.gmpEmptyBox}>
                        <Feather name="clock" size={18} color={colors.mutedForeground} />
                        <View>
                          <Text style={[styles.gmpEmptyTitle, { color: colors.foreground }]}>GMP Not Available Yet</Text>
                          <Text style={[styles.gmpEmptySub, { color: colors.mutedForeground }]}>
                            Verified GMP data is not available in IPO-Mint yet.
                          </Text>
                        </View>
                      </View>
                    );
                  }

                  const numVal = Number(gmpVal) || 0;
                  const numPct = gmpPct != null ? Number(gmpPct) : null;
                  const estListing = calculateEstimatedListing(maxPrice, gmpVal);

                  return (
                    <View style={styles.gmpGrid}>
                      <View style={styles.gmpItem}>
                        <Text style={[styles.gmpLabel, { color: colors.textSecondary }]}>GMP Value</Text>
                        <Text style={[styles.gmpVal, { color: numVal >= 0 ? "#10B981" : "#EF4444" }]}>₹{numVal}</Text>
                      </View>
                      <View style={styles.gmpItem}>
                        <Text style={[styles.gmpLabel, { color: colors.textSecondary }]}>Expected Premium</Text>
                        <Text style={[styles.gmpVal, { color: (numPct ?? 0) >= 0 ? "#10B981" : "#EF4444" }]}>
                          {numPct != null ? `${numPct >= 0 ? "+" : ""}${numPct}%` : "—"}
                        </Text>
                      </View>
                      <View style={styles.gmpItem}>
                        <Text style={[styles.gmpLabel, { color: colors.textSecondary }]}>Estimated Listing</Text>
                        <Text style={[styles.gmpVal, { color: colors.foreground }]}>{estListing != null ? `₹${fmt(estListing)}` : "—"}</Text>
                      </View>
                    </View>
                  );
                })()}
              </View>

              {/* 4. Quick Details Grid */}
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>QUICK IPO DETAILS</Text>
                <View style={styles.quickGrid}>
                  <View style={styles.quickCol}>
                    <Text style={[styles.quickLabel, { color: colors.textSecondary }]}>Face Value</Text>
                    <Text style={[styles.quickVal, { color: colors.foreground }]}>₹10 per share</Text>
                  </View>
                  <View style={styles.quickCol}>
                    <Text style={[styles.quickLabel, { color: colors.textSecondary }]}>Price Band</Text>
                    <Text style={[styles.quickVal, { color: colors.foreground }]}>{formatPriceBand(ipo.priceRange)}</Text>
                  </View>
                  <View style={styles.quickCol}>
                    <Text style={[styles.quickLabel, { color: colors.textSecondary }]}>Lot Size</Text>
                    <Text style={[styles.quickVal, { color: colors.foreground }]}>{ipo.lotSize ? `${ipo.lotSize} Shares` : "—"}</Text>
                  </View>
                  <View style={styles.quickCol}>
                    <Text style={[styles.quickLabel, { color: colors.textSecondary }]}>Issue Size</Text>
                    <Text style={[styles.quickVal, { color: colors.foreground }]}>{ipo.issueSize || "—"}</Text>
                  </View>
                  <View style={styles.quickCol}>
                    <Text style={[styles.quickLabel, { color: colors.textSecondary }]}>Issue Type</Text>
                    <Text style={[styles.quickVal, { color: colors.foreground }]}>{(ipo as any).issue?.issueType || "—"}</Text>
                  </View>
                  <View style={styles.quickCol}>
                    <Text style={[styles.quickLabel, { color: colors.textSecondary }]}>Listing At</Text>
                    <Text style={[styles.quickVal, { color: colors.foreground }]}>{(ipo as any).exchange || "NSE / BSE"}</Text>
                  </View>
                </View>
              </View>

              {/* 5. About Company */}
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>ABOUT COMPANY</Text>
                <Text style={[styles.bodyText, { color: colors.textSecondary }]} numberOfLines={aboutExpanded ? undefined : 4}>
                  {aboutCompanyText}
                </Text>
                <Pressable onPress={() => setAboutExpanded(!aboutExpanded)} style={styles.expandBtn}>
                  <Text style={[styles.expandBtnText, { color: "#10B981" }]}>
                    {aboutExpanded ? "Show Less ▲" : "Read More ▼"}
                  </Text>
                </Pressable>
              </View>

              {/* 6. Objects of Issue */}
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>OBJECTS OF THE ISSUE</Text>
                {objectsList.length === 0 && <Text style={{ color: colors.mutedForeground }}>Verified issue objectives are not available in IPO-Mint yet.</Text>}
                {objectsList.slice(0, objectsExpanded ? objectsList.length : 3).map((obj: string, i: number) => (
                  <View key={i} style={styles.objectRow}>
                    <Feather name="check-circle" size={15} color="#10B981" />
                    <Text style={[styles.objectText, { color: colors.foreground }]}>{obj}</Text>
                  </View>
                ))}
                {objectsList.length > 3 && (
                  <Pressable onPress={() => setObjectsExpanded(!objectsExpanded)} style={styles.expandBtn}>
                    <Text style={[styles.expandBtnText, { color: "#10B981" }]}>
                      {objectsExpanded ? "View Less ▲" : "View All Objects ▼"}
                    </Text>
                  </Pressable>
                )}
              </View>

              {/* 7. Subscription Snapshot */}
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.cardHeaderRow}>
                  <Text style={[styles.cardTitleText, { color: colors.foreground }]}>SUBSCRIPTION SNAPSHOT</Text>
                  <Text style={[styles.snapshotVal, { color: "#10B981" }]}>
                    {(ipo as any).subscription?.total != null ? `${Number((ipo as any).subscription.total).toFixed(2)}x` : (ipo.subscriptionTimes != null ? `${Number(ipo.subscriptionTimes).toFixed(2)}x` : "NA")}
                  </Text>
                </View>
                <View style={styles.snapshotGrid}>
                  <View style={styles.snapshotItem}>
                    <Text style={[styles.snapshotLabel, { color: colors.textSecondary }]}>Retail</Text>
                    <Text style={[styles.snapshotNum, { color: colors.foreground }]}>
                      {(ipo as any).subscription?.retail != null ? `${Number((ipo as any).subscription.retail).toFixed(2)}x` : ((ipo as any).subscriptionData?.retail != null ? `${Number((ipo as any).subscriptionData.retail).toFixed(2)}x` : "NA")}
                    </Text>
                  </View>
                  <View style={styles.snapshotItem}>
                    <Text style={[styles.snapshotLabel, { color: colors.textSecondary }]}>QIB</Text>
                    <Text style={[styles.snapshotNum, { color: colors.foreground }]}>
                      {(ipo as any).subscription?.qib != null ? `${Number((ipo as any).subscription.qib).toFixed(2)}x` : ((ipo as any).subscriptionData?.qib != null ? `${Number((ipo as any).subscriptionData.qib).toFixed(2)}x` : "NA")}
                    </Text>
                  </View>
                  <View style={styles.snapshotItem}>
                    <Text style={[styles.snapshotLabel, { color: colors.textSecondary }]}>NII</Text>
                    <Text style={[styles.snapshotNum, { color: colors.foreground }]}>
                      {(ipo as any).subscription?.nii != null ? `${Number((ipo as any).subscription.nii).toFixed(2)}x` : ((ipo as any).subscriptionData?.nii != null ? `${Number((ipo as any).subscriptionData.nii).toFixed(2)}x` : "NA")}
                    </Text>
                  </View>
                </View>
                <Pressable onPress={() => handleSelectTab("Subscription")} style={styles.linkCtaBtn}>
                  <Text style={[styles.linkCtaText, { color: "#10B981" }]}>View Subscription →</Text>
                </Pressable>
              </View>

              {/* 8. Financial Snapshot & Table */}
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>FINANCIAL PERFORMANCE (₹ CR.)</Text>

                {Array.isArray(financials) && financials.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tableScrollWrap}>
                    <View style={styles.finTableContainer}>
                      <View style={styles.finTableHeaderRow}>
                        <Text style={[styles.finMetricColHeader, { color: colors.textSecondary }]}>Metric</Text>
                        {financials.map((f: any, idx: number) => (
                          <Text
                            key={f.financialYear || idx}
                            style={[
                              styles.finYearColHeader,
                              { color: idx === financials.length - 1 ? "#10B981" : colors.textSecondary },
                            ]}
                          >
                            {f.financialYear || `Year ${idx + 1}`}
                          </Text>
                        ))}
                      </View>
                      {[
                        { key: "revenue", label: "Revenue" },
                        { key: "pat", label: "PAT" },
                        { key: "netWorth", label: "Net Worth" },
                        { key: "totalAssets", label: "Assets" },
                        { key: "borrowings", label: "Borrowings" },
                      ].map((m) => (
                        <View key={m.key} style={[styles.finTableBodyRow, { borderTopColor: colors.border }]}>
                          <Text style={[styles.finMetricCell, { color: colors.foreground }]}>{m.label}</Text>
                          {financials.map((f: any, idx: number) => (
                            <Text
                              key={f.financialYear || idx}
                              style={[
                                styles.finYearCell,
                                {
                                  color: idx === financials.length - 1 ? "#10B981" : colors.foreground,
                                  fontWeight: idx === financials.length - 1 ? "700" : "400",
                                },
                              ]}
                            >
                              {f[m.key] != null ? `₹${Number(f[m.key]).toLocaleString()}` : "—"}
                            </Text>
                          ))}
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                ) : (
                  <View style={styles.gmpEmptyBox}>
                    <Feather name="file-text" size={18} color={colors.mutedForeground} />
                    <View>
                      <Text style={[styles.gmpEmptyTitle, { color: colors.foreground }]}>Financials Not Available Yet</Text>
                      <Text style={[styles.gmpEmptySub, { color: colors.mutedForeground }]}>
                        Verified financial data is not available in IPO-Mint yet.
                      </Text>
                    </View>
                  </View>
                )}

                <Pressable onPress={() => handleSelectTab("Financials")} style={styles.linkCtaBtn}>
                  <Text style={[styles.linkCtaText, { color: "#10B981" }]}>View Detailed Financials →</Text>
                </Pressable>
              </View>
            </Reanimated.View>
          )}

          {activeTab === "Details" && (
            <Reanimated.View entering={FadeInDown.duration(200)} style={styles.panelGap}>
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>LOT SIZE CALCULATOR</Text>
                {lotSizeVal > 0 && minInvestment > 0 ? (
                  [
                    { category: "One lot value (upper price band)", lots: 1, shares: lotSizeVal, amount: minInvestment },
                  ].map((row) => (
                    <View key={row.category} style={[styles.calcRow, { borderBottomColor: colors.border }]}>
                      <View>
                        <Text style={[styles.calcCat, { color: colors.foreground }]}>{row.category}</Text>
                        <Text style={[styles.calcSub, { color: colors.mutedForeground }]}>
                          {row.lots} Lot ({row.shares} Shares)
                        </Text>
                      </View>
                      <Text style={[styles.calcAmount, { color: "#10B981" }]}>₹{fmt(row.amount)}</Text>
                    </View>
                  ))
                ) : (
                  <View style={{ paddingVertical: 12 }}>
                    <Text style={{ color: colors.mutedForeground, fontSize: 13, textAlign: "center" }}>
                      Verified lot size and price data are not available in IPO-Mint yet.
                    </Text>
                  </View>
                )}
              </View>
            </Reanimated.View>
          )}

          {activeTab === "Subscription" && (
            <Reanimated.View entering={FadeInDown.duration(200)} style={styles.panelGap}>
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>SUBSCRIPTION STATUS</Text>
                {[
                  { label: "QIB Subscription", val: ipo.subscriptionData?.qib },
                  { label: "NII Subscription", val: ipo.subscriptionData?.nii },
                  { label: "Retail Subscription", val: ipo.subscriptionData?.retail },
                  { label: "Total Bids", val: ipo.subscriptionTimes },
                ].map((s) => (
                  <View key={s.label} style={styles.subProgressRow}>
                    <View style={styles.subLabelRow}>
                      <Text style={[styles.subLabel, { color: colors.foreground }]}>{s.label}</Text>
                      <Text style={[styles.subVal, { color: "#10B981" }]}>
                        {s.val != null ? `${Number(s.val).toFixed(2)}x` : "NA"}
                      </Text>
                    </View>
                    <View style={[styles.progressBarTrack, { backgroundColor: colors.muted }]}>
                      <View
                        style={[
                          styles.progressBarFill,
                          {
                            backgroundColor: "#10B981",
                            width: s.val != null ? `${Math.min(100, (Number(s.val) / 10) * 100)}%` : "0%",
                          },
                        ]}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </Reanimated.View>
          )}

          {activeTab === "Financials" && (
            <Reanimated.View entering={FadeInDown.duration(200)} style={styles.panelGap}>
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>FINANCIAL PERFORMANCE (₹ CR.)</Text>
                {Array.isArray(financials) && financials.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    <View style={styles.finTableContainer}>
                      <View style={styles.finTableHeaderRow}>
                        <Text style={[styles.finMetricColHeader, { color: colors.textSecondary }]}>Metric</Text>
                        {financials.map((f: any, idx: number) => (
                          <Text
                            key={f.financialYear || idx}
                            style={[
                              styles.finYearColHeader,
                              { color: idx === financials.length - 1 ? "#10B981" : colors.textSecondary },
                            ]}
                          >
                            {f.financialYear || `Year ${idx + 1}`}
                          </Text>
                        ))}
                      </View>
                      {[
                        { key: "revenue", label: "Revenue" },
                        { key: "pat", label: "Profit After Tax (PAT)" },
                        { key: "netWorth", label: "Net Worth" },
                        { key: "totalAssets", label: "Total Assets" },
                        { key: "borrowings", label: "Total Borrowings" },
                      ].map((m) => (
                        <View key={m.key} style={[styles.finTableBodyRow, { borderTopColor: colors.border }]}>
                          <Text style={[styles.finMetricCell, { color: colors.foreground }]}>{m.label}</Text>
                          {financials.map((f: any, idx: number) => (
                            <Text
                              key={f.financialYear || idx}
                              style={[
                                styles.finYearCell,
                                {
                                  color: idx === financials.length - 1 ? "#10B981" : colors.foreground,
                                  fontWeight: idx === financials.length - 1 ? "700" : "400",
                                },
                              ]}
                            >
                              {f[m.key] != null ? `₹${Number(f[m.key]).toLocaleString()}` : "—"}
                            </Text>
                          ))}
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                ) : (
                  <View style={styles.gmpEmptyBox}>
                    <Feather name="file-text" size={18} color={colors.mutedForeground} />
                    <View>
                      <Text style={[styles.gmpEmptyTitle, { color: colors.foreground }]}>Financials Not Available Yet</Text>
                      <Text style={[styles.gmpEmptySub, { color: colors.mutedForeground }]}>
                        Verified financial data is not available in IPO-Mint yet.
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            </Reanimated.View>
          )}

          {activeTab === "GMP" && (
            <Reanimated.View entering={FadeInDown.duration(200)} style={styles.panelGap}>
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>GREY MARKET PREMIUM HISTORY</Text>
                {(() => {
                  const gmpList: any[] = Array.isArray(gmpHistory) ? gmpHistory : ((gmpHistory as any)?.data ?? []);
                  if (gmpList.length === 0) {
                    return (
                      <View style={styles.gmpEmptyBox}>
                        <Feather name="clock" size={18} color={colors.mutedForeground} />
                        <View>
                          <Text style={[styles.gmpEmptyTitle, { color: colors.foreground }]}>GMP History Not Available</Text>
                          <Text style={[styles.gmpEmptySub, { color: colors.mutedForeground }]}>
                            Historical grey market tracking has not recorded previous snapshots for this IPO.
                          </Text>
                        </View>
                      </View>
                    );
                  }
                  return (
                    <View style={styles.gmpHistTable}>
                      <View style={styles.gmpHistHeader}>
                        <Text style={[styles.gmpHistHeaderCell, { color: colors.textSecondary }]}>Date</Text>
                        <Text style={[styles.gmpHistHeaderCell, { color: colors.textSecondary }]}>GMP Value</Text>
                        <Text style={[styles.gmpHistHeaderCell, { color: colors.textSecondary }]}>Estimated Price</Text>
                      </View>
                      {gmpList.map((row: any, idx: number) => {
                        const dateStr = row.recordedAt ? new Date(row.recordedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : `Day ${idx + 1}`;
                        const estVal = row.estimatedListingPrice != null ? `₹${row.estimatedListingPrice}` : (maxPrice > 0 && row.gmp != null ? `₹${maxPrice + row.gmp}` : "—");
                        return (
                          <View key={row.id || idx} style={[styles.gmpHistRow, { borderTopColor: colors.border }]}>
                            <Text style={[styles.gmpHistCell, { color: colors.foreground }]}>{dateStr}</Text>
                            <Text style={[styles.gmpHistCell, { color: "#10B981" }]}>₹{row.gmp ?? 0}</Text>
                            <Text style={[styles.gmpHistCell, { color: colors.foreground }]}>{estVal}</Text>
                          </View>
                        );
                      })}
                    </View>
                  );
                })()}
              </View>
            </Reanimated.View>
          )}

          {activeTab === "Documents" && (
            <Reanimated.View entering={FadeInDown.duration(200)} style={styles.panelGap}>
              <View style={[styles.cardStandard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[styles.cardTitleText, { color: colors.foreground }]}>OFFICIAL IPO DOCUMENTS</Text>
                {(() => {
                  const docList: any[] = Array.isArray(documents) ? documents : ((documents as any)?.data ?? []);
                  if (docList.length === 0) {
                    return (
                      <View style={styles.gmpEmptyBox}>
                        <Feather name="file-text" size={18} color={colors.mutedForeground} />
                        <View>
                          <Text style={[styles.gmpEmptyTitle, { color: colors.foreground }]}>Documents Not Available</Text>
                          <Text style={[styles.gmpEmptySub, { color: colors.mutedForeground }]}>
                            Official documents have not been linked in IPO-Mint yet.
                          </Text>
                        </View>
                      </View>
                    );
                  }
                  return docList.map((doc: any, idx: number) => {
                    const docName = doc.documentName || `${doc.documentType} Document`;
                    const docTypeLabel = `PDF · ${doc.documentType || "Regulatory Filing"}`;
                    return (
                      <View key={doc.id || idx} style={[styles.docRow, { borderBottomColor: colors.border }]}>
                        <Feather name="file-text" size={20} color="#10B981" />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.docName, { color: colors.foreground }]}>{docName}</Text>
                          <Text style={[styles.docType, { color: colors.mutedForeground }]}>{docTypeLabel}</Text>
                        </View>
                        {doc.documentUrl ? (
                          <Pressable
                            onPress={() => Linking.openURL(doc.documentUrl)}
                            style={[styles.viewDocBtn, { backgroundColor: "#D1FAE5" }]}
                          >
                            <Text style={[styles.viewDocText, { color: "#10B981" }]}>View →</Text>
                          </Pressable>
                        ) : null}
                      </View>
                    );
                  });
                })()}
              </View>
            </Reanimated.View>
          )}
        </View>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  errorTitle: { fontSize: 18, fontWeight: "700" },
  errorSub: { fontSize: 13, textAlign: "center" },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 },
  backBtnText: { fontSize: 14, fontWeight: "600", color: "#FFF" },

  // FIXED App Header at top
  fixedHeader: {
    paddingHorizontal: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    zIndex: 20,
  },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerTitle: { fontSize: 16, fontFamily: "Inter_700Bold" },
  headerActions: { flexDirection: "row", gap: 8 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },

  scrollContent: { paddingBottom: 40 },

  // Hero Card
  heroCard: { margin: 16, borderRadius: 16, borderWidth: 1, padding: 14, gap: 12 },
  heroTopRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  heroTitleCol: { flex: 1, gap: 4 },
  heroCompanyName: { fontSize: 17, fontFamily: "Inter_700Bold", letterSpacing: -0.3 },
  heroMetaBadges: { flexDirection: "row", alignItems: "center", gap: 8 },
  typeBadgeText: { fontSize: 11, fontFamily: "Inter_500Medium" },
  compactStatusChip: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12 },
  compactStatusText: { fontSize: 10, fontFamily: "Inter_700Bold" },

  offerDateRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  offerDateLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  offerDateValue: { fontSize: 11, fontFamily: "Inter_700Bold" },

  heroMetricGrid: { borderRadius: 12, borderWidth: 1, overflow: "hidden", flexDirection: "row", flexWrap: "wrap" },
  metricCell: { width: "50%", padding: 10 },
  cellBorderRight: { borderRightWidth: 1 },
  cellBorderBottom: { borderBottomWidth: 1 },
  metricLabel: { fontSize: 9, fontFamily: "Inter_700Bold", letterSpacing: 0.5, marginBottom: 2 },
  metricValue: { fontSize: 14, fontFamily: "Inter_700Bold" },

  heroFooter3Col: { flexDirection: "row", justifyContent: "space-between", paddingTop: 4 },
  col3Item: { alignItems: "center" },
  col3Label: { fontSize: 10, fontFamily: "Inter_400Regular" },
  col3Val: { fontSize: 11, fontFamily: "Inter_600SemiBold" },

  // STICKY DETAIL NAVIGATION BAR
  stickyTabContainer: {
    height: 46,
    borderBottomWidth: 1,
    zIndex: 15,
    justifyContent: "center",
  },
  stickyTabScrollContent: {
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 20,
  },
  tabItemBtn: {
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 2,
  },
  tabItemText: {
    fontSize: 13,
  },
  activeMintIndicator: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 2.5,
    backgroundColor: "#10B981",
    borderRadius: 2,
  },

  // Tab Content Panels Wrapper
  tabPanelWrapper: { padding: 16 },
  panelGap: { gap: 14 },

  cardStandard: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  cardElevated: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  cardGmpAccent: { borderRadius: 14, borderWidth: 1.5, padding: 14, gap: 10 },
  cardTitleText: { fontSize: 11, fontFamily: "Inter_700Bold", letterSpacing: 0.6 },
  cardHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },

  // Score
  scoreRow: { flexDirection: "row", alignItems: "center", gap: 16 },
  scoreDonutWrap: { width: 72, height: 72, alignItems: "center", justifyContent: "center" },
  scoreTextOverlay: { position: "absolute", alignItems: "center" },
  scoreVal: { fontSize: 20, fontFamily: "Inter_700Bold" },
  scoreDetailCol: { flex: 1, gap: 2 },
  scoreVerdict: { fontSize: 16, fontFamily: "Inter_700Bold" },
  scoreSubtitle: { fontSize: 11, fontFamily: "Inter_400Regular", lineHeight: 16 },

  // Timeline
  timelineRow: { flexDirection: "row", justifyContent: "space-between", paddingTop: 8 },
  timelineStep: { flex: 1, alignItems: "center", gap: 4 },
  timelineDot: { width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  timelineLine: { flex: 1, height: 2, alignSelf: "center", marginHorizontal: -10 },
  timelineStepTitle: { fontSize: 10, fontFamily: "Inter_700Bold", textAlign: "center", marginTop: 4 },
  timelineStepDate: { fontSize: 9, fontFamily: "Inter_400Regular", textAlign: "center" },

  // GMP
  unofficialChip: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  unofficialText: { fontSize: 10, fontFamily: "Inter_400Regular" },
  gmpGrid: { flexDirection: "row", justifyContent: "space-between" },
  gmpItem: { alignItems: "center" },
  gmpLabel: { fontSize: 10, fontFamily: "Inter_500Medium", marginBottom: 2 },
  gmpVal: { fontSize: 15, fontFamily: "Inter_700Bold" },
  gmpEmptyBox: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  gmpEmptyTitle: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  gmpEmptySub: { fontSize: 11, fontFamily: "Inter_400Regular" },

  // Quick Details
  quickGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: 10 },
  quickCol: { width: "50%" },
  quickLabel: { fontSize: 10, fontFamily: "Inter_400Regular", marginBottom: 2 },
  quickVal: { fontSize: 12, fontFamily: "Inter_600SemiBold" },

  // Expandable Body
  bodyText: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 18 },
  expandBtn: { alignSelf: "flex-start", marginTop: 2 },
  expandBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },

  // Objects
  objectRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginVertical: 1 },
  objectText: { fontSize: 12, fontFamily: "Inter_400Regular", flex: 1 },

  // Snapshots
  snapshotVal: { fontSize: 16, fontFamily: "Inter_700Bold" },
  snapshotGrid: { flexDirection: "row", justifyContent: "space-around", paddingVertical: 4 },
  snapshotItem: { alignItems: "center" },
  snapshotLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  snapshotNum: { fontSize: 14, fontFamily: "Inter_700Bold" },
  linkCtaBtn: { alignSelf: "flex-end", marginTop: 4 },
  linkCtaText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },

  // Financial Table
  tableScrollWrap: { marginVertical: 4 },
  finTableContainer: { gap: 6 },
  finTableHeaderRow: { flexDirection: "row", alignItems: "center", paddingBottom: 6 },
  finMetricColHeader: { width: 130, fontSize: 11, fontFamily: "Inter_700Bold" },
  finYearColHeader: { width: 80, fontSize: 11, fontFamily: "Inter_700Bold", textAlign: "right" },
  finTableBodyRow: { flexDirection: "row", alignItems: "center", paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  finMetricCell: { width: 130, fontSize: 12, fontFamily: "Inter_500Medium" },
  finYearCell: { width: 80, fontSize: 12, textAlign: "right" },

  // Lot Calculator
  calcRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  calcCat: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  calcSub: { fontSize: 10, fontFamily: "Inter_400Regular" },
  calcAmount: { fontSize: 13, fontFamily: "Inter_700Bold" },

  // Subscription Progress
  subProgressRow: { gap: 4, marginVertical: 4 },
  subLabelRow: { flexDirection: "row", justifyContent: "space-between" },
  subLabel: { fontSize: 12, fontFamily: "Inter_500Medium" },
  subVal: { fontSize: 12, fontFamily: "Inter_700Bold" },
  progressBarTrack: { height: 6, borderRadius: 3, overflow: "hidden" },
  progressBarFill: { height: "100%", borderRadius: 3 },

  // GMP History Table
  gmpHistTable: { gap: 6 },
  gmpHistHeader: { flexDirection: "row", justifyContent: "space-between", paddingBottom: 6 },
  gmpHistHeaderCell: { flex: 1, fontSize: 11, fontFamily: "Inter_700Bold", textAlign: "center" },
  gmpHistRow: { flexDirection: "row", justifyContent: "space-between", paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  gmpHistCell: { flex: 1, fontSize: 12, fontFamily: "Inter_500Medium", textAlign: "center" },

  // Documents
  docRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  docName: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  docType: { fontSize: 10, fontFamily: "Inter_400Regular" },
  viewDocBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  viewDocText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
});
