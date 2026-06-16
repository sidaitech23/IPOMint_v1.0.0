import { useListIpos } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
  Keyboard,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useWatchlist } from "@/context/WatchlistContext";
import { IPOCard } from "@/components/IPOCard";
import { LivePulse } from "@/components/LivePulse";

import type { Ipo, IpoStatus, IpoCategory } from "@workspace/api-client-react";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");

type CategoryTab = IpoCategory | "watchlist" | null;
type StatusFilter = IpoStatus | "all";

const CATEGORY_TABS: { key: Exclude<CategoryTab, null>; label: string; icon: string }[] = [
  { key: "mainboard", label: "Mainboard", icon: "trending-up" },
  { key: "sme", label: "SME", icon: "bar-chart-2" },
  { key: "watchlist", label: "Watchlist", icon: "bookmark" },
];

const STATUS_FILTERS: { key: StatusFilter; label: string; icon: string }[] = [
  { key: "upcoming", label: "Upcoming", icon: "calendar" },
  { key: "live", label: "Live", icon: "radio" },
  { key: "closed", label: "Closed", icon: "check-circle" },
];

export default function DashboardScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { watchlist } = useWatchlist();

  const [categoryTab, setCategoryTab] = useState<CategoryTab>("mainboard");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("upcoming");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchVisible, setSearchVisible] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [notifCleared, setNotifCleared] = useState(false);

  const scrollY = useRef(new Animated.Value(0)).current;
  const searchAnim = useRef(new Animated.Value(0)).current;
  const notifAnim = useRef(new Animated.Value(0)).current;
  const searchInputRef = useRef<TextInput>(null);
  const searchOpenRef = useRef(false);
  const notifOpenRef = useRef(false);

  const { data: allIpos = [], isLoading, refetch, isRefetching } = useListIpos();

  useEffect(() => {
    const interval = setInterval(() => { refetch(); }, 30_000);
    return () => clearInterval(interval);
  }, [refetch]);

  const liveIpos = allIpos.filter((i) => i.status === "live");
  const liveCount = liveIpos.length;

  // Reset "cleared" state when new live IPOs appear
  useEffect(() => {
    if (liveCount > 0) setNotifCleared(false);
  }, [liveCount]);

  const onRefresh = useCallback(() => { refetch(); }, [refetch]);

  // ─── Search toggle ────────────────────────────────────────────────────────
  const closeNotif = useCallback(() => {
    if (!notifOpenRef.current) return;
    notifOpenRef.current = false;
    Animated.timing(notifAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() =>
      setNotifOpen(false)
    );
  }, [notifAnim]);

  const closeSearch = useCallback(() => {
    if (!searchOpenRef.current) return;
    searchOpenRef.current = false;
    Keyboard.dismiss();
    Animated.timing(searchAnim, { toValue: 0, duration: 220, useNativeDriver: false }).start(() => {
      setSearchVisible(false);
      setSearchQuery("");
    });
  }, [searchAnim]);

  const toggleSearch = useCallback(() => {
    const opening = !searchOpenRef.current;
    searchOpenRef.current = opening;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (opening) {
      closeNotif();
      setSearchVisible(true);
      Animated.spring(searchAnim, {
        toValue: 1,
        useNativeDriver: false,
        tension: 120,
        friction: 10,
      }).start(() => setTimeout(() => searchInputRef.current?.focus(), 50));
    } else {
      Keyboard.dismiss();
      Animated.timing(searchAnim, { toValue: 0, duration: 220, useNativeDriver: false }).start(() => {
        setSearchVisible(false);
        setSearchQuery("");
      });
    }
  }, [searchAnim, closeNotif]);

  const toggleNotif = useCallback(() => {
    const opening = !notifOpenRef.current;
    notifOpenRef.current = opening;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (opening) {
      closeSearch();
      setNotifOpen(true);
      Animated.spring(notifAnim, {
        toValue: 1,
        useNativeDriver: true,
        tension: 160,
        friction: 12,
      }).start();
    } else {
      Animated.timing(notifAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() =>
        setNotifOpen(false)
      );
    }
  }, [notifAnim, closeSearch]);

  // ─── Animated derived values ───────────────────────────────────────────────
  const headerShadowOpacity = scrollY.interpolate({
    inputRange: [0, 30],
    outputRange: [0, 0.08],
    extrapolate: "clamp",
  });
  const searchBarHeight = searchAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 54] });
  const searchBarOpacity = searchAnim.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0, 1] });
  const notifPanelOpacity = notifAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  const notifPanelTranslateY = notifAnim.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] });
  const notifPanelScale = notifAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] });

  // ─── Filtering ─────────────────────────────────────────────────────────────
  const filteredIPOs = allIpos.filter((ipo) => {
    if (categoryTab === "watchlist") return watchlist.includes(ipo.id);
    if (categoryTab !== null && ipo.category !== categoryTab) return false;
    if (statusFilter !== "all" && ipo.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        ipo.name.toLowerCase().includes(q) ||
        (ipo.industry?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  const handleCategoryChange = (key: Exclude<CategoryTab, null>) => {
    Haptics.selectionAsync();
    setCategoryTab((prev) => (prev === key ? null : key));
  };

  const handleStatusChange = (key: StatusFilter) => {
    Haptics.selectionAsync();
    setStatusFilter((prev) => (prev === key ? "all" : key));
  };

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>

      {/* ── Header ── */}
      <Animated.View
        onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
        style={[
          styles.header,
          {
            backgroundColor: colors.card,
            paddingTop: topPad + 12,
            shadowOpacity: headerShadowOpacity as any,
          },
        ]}
      >
        {/* Brand row */}
        <View style={styles.headerTop}>
          <View style={styles.brandRow}>
            <View style={[styles.logoBox, { backgroundColor: "#FFFFFF", borderColor: colors.border }]}>
              <Image source={mLogoImage} style={styles.logoImg} resizeMode="contain" />
            </View>
            <View>
              <View style={styles.brandNameRow}>
                <Text style={[styles.brandName, { color: colors.foreground }]}>IPO </Text>
                <Text style={[styles.brandName, { color: colors.primary }]}>Mint</Text>
              </View>
              <View style={styles.liveIndicator}>
                <View style={[styles.liveDotSmall, { backgroundColor: isLoading ? colors.warning : colors.success }]} />
                <Text style={[styles.liveText, { color: colors.mutedForeground }]}>
                  {isLoading ? "Fetching live data…" : `${liveCount} IPO${liveCount !== 1 ? "s" : ""} live now`}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.headerActions}>
            {/* Search */}
            <Pressable
              onPress={toggleSearch}
              style={[
                styles.iconBtn,
                {
                  backgroundColor: searchVisible ? colors.primary : colors.muted,
                },
              ]}
            >
              <Feather
                name={searchVisible ? "x" : "search"}
                size={19}
                color={searchVisible ? "#FFF" : colors.foreground}
              />
            </Pressable>

            {/* Bell */}
            <Pressable
              onPress={toggleNotif}
              style={[
                styles.iconBtn,
                { backgroundColor: notifOpen ? colors.primary : colors.muted },
              ]}
            >
              <Feather
                name="bell"
                size={19}
                color={notifOpen ? "#FFF" : colors.foreground}
              />
              {liveCount > 0 && !notifCleared && (
                <View style={[styles.notifBadge, { backgroundColor: colors.liveRed }]}>
                  <Text style={styles.notifBadgeText}>{liveCount}</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        {/* Animated search bar */}
        <Animated.View
          pointerEvents={searchVisible ? "auto" : "none"}
          style={[styles.searchBarWrap, { height: searchBarHeight, opacity: searchBarOpacity }]}
        >
          <View style={[styles.searchBar, { backgroundColor: colors.muted, borderColor: colors.border }]}>
            <Feather name="search" size={15} color={colors.mutedForeground} />
            <TextInput
              ref={searchInputRef}
              style={[styles.searchInput, { color: colors.foreground }]}
              placeholder="Search by name or industry…"
              placeholderTextColor={colors.mutedForeground}
              value={searchQuery}
              onChangeText={setSearchQuery}
              returnKeyType="search"
              onSubmitEditing={() => Keyboard.dismiss()}
            />
            {searchQuery.length > 0 && (
              <Pressable onPress={() => setSearchQuery("")} hitSlop={8}>
                <Feather name="x-circle" size={15} color={colors.mutedForeground} />
              </Pressable>
            )}
          </View>
        </Animated.View>

        {/* Category tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          {CATEGORY_TABS.map((tab) => (
            <Pressable
              key={tab.key}
              onPress={() => handleCategoryChange(tab.key)}
              style={[
                styles.categoryTab,
                categoryTab === tab.key
                  ? { backgroundColor: colors.primary }
                  : { backgroundColor: colors.muted },
              ]}
            >
              <Feather
                name={tab.icon as any}
                size={13}
                color={categoryTab === tab.key ? "#FFF" : colors.mutedForeground}
              />
              <Text
                style={[
                  styles.categoryTabText,
                  {
                    color: categoryTab === tab.key ? "#FFF" : colors.mutedForeground,
                  },
                ]}
              >
                {tab.label}
              </Text>
              {tab.key === "watchlist" && watchlist.length > 0 && (
                <View
                  style={[
                    styles.countBadge,
                    {
                      backgroundColor:
                        categoryTab === tab.key ? "rgba(255,255,255,0.28)" : colors.primary,
                    },
                  ]}
                >
                  <Text style={[styles.countBadgeText, { color: "#FFF" }]}>
                    {watchlist.length}
                  </Text>
                </View>
              )}
            </Pressable>
          ))}
        </ScrollView>

        {/* Status filter pills */}
        <View style={styles.filterRow}>
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => handleStatusChange(f.key)}
                style={[
                  styles.filterPill,
                  active
                    ? { backgroundColor: colors.successLight, borderColor: colors.success }
                    : { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                {f.key === "live" && active ? (
                  <LivePulse color={colors.success} size={6} />
                ) : (
                  <Feather
                    name={f.icon as any}
                    size={13}
                    color={active ? colors.success : colors.mutedForeground}
                  />
                )}
                <Text
                  style={[
                    styles.filterText,
                    {
                      color: active ? colors.success : colors.mutedForeground,
                      fontFamily: active ? "Inter_600SemiBold" : "Inter_400Regular",
                    },
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Animated.View>

      {/* ── Notification Popup — floating overlay ── */}
      {notifOpen && (
        <>
          {/* Transparent backdrop — tap to close */}
          <Pressable style={StyleSheet.absoluteFillObject} onPress={toggleNotif} />

          <Animated.View
            style={[
              styles.notifPanel,
              {
                top: headerHeight + 6,
                backgroundColor: colors.card,
                borderColor: colors.border,
                opacity: notifPanelOpacity,
                transform: [
                  { translateY: notifPanelTranslateY },
                  { scale: notifPanelScale },
                ],
              },
            ]}
          >
            {/* Panel header */}
            <View style={[styles.notifHeader, { borderBottomColor: colors.border }]}>
              <Text style={[styles.notifTitle, { color: colors.foreground }]}>
                Live IPO Alerts
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                {liveCount > 0 && !notifCleared && (
                  <View style={[styles.notifCountChip, { backgroundColor: colors.successLight }]}>
                    <LivePulse color={colors.success} size={5} />
                    <Text style={[styles.notifCountText, { color: colors.success }]}>
                      {liveCount} live
                    </Text>
                  </View>
                )}
                <Pressable onPress={toggleNotif} hitSlop={10}
                  style={[styles.notifCloseBtn, { backgroundColor: colors.muted }]}>
                  <Feather name="x" size={14} color={colors.mutedForeground} />
                </Pressable>
              </View>
            </View>

            {/* Items */}
            <ScrollView showsVerticalScrollIndicator={false}>
              {liveCount === 0 || notifCleared ? (
                <View style={styles.notifEmpty}>
                  <Feather name="bell-off" size={22} color={colors.mutedForeground} />
                  <Text style={[styles.notifEmptyText, { color: colors.mutedForeground }]}>
                    No IPOs are live right now
                  </Text>
                </View>
              ) : (
                liveIpos.map((ipo, idx) => (
                  <View
                    key={ipo.id}
                    style={[
                      styles.notifItem,
                      idx < liveIpos.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border },
                    ]}
                  >
                    <View style={[styles.notifDotLive, { backgroundColor: colors.success }]} />
                    <View style={styles.notifContent}>
                      <Text style={[styles.notifName, { color: colors.foreground }]} numberOfLines={1}>
                        {ipo.name}
                      </Text>
                      <Text style={[styles.notifMeta, { color: colors.mutedForeground }]}>
                        {ipo.subscriptionTimes != null
                          ? `${ipo.subscriptionTimes.toFixed(1)}x subscribed`
                          : "Subscription open"}{" "}
                        · Closes {ipo.closeDate}
                      </Text>
                    </View>
                    <View style={[styles.notifLivePill, { backgroundColor: colors.successLight }]}>
                      <Text style={[styles.notifLiveLabel, { color: colors.success }]}>LIVE</Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>

            {/* Footer — Clear all */}
            {liveCount > 0 && !notifCleared && (
              <Pressable
                style={[styles.notifClearBtn, { borderTopColor: colors.border }]}
                onPress={() => {
                  Haptics.selectionAsync();
                  setNotifCleared(true);
                }}
              >
                <Feather name="x-circle" size={14} color={colors.mutedForeground} />
                <Text style={[styles.notifClearText, { color: colors.mutedForeground }]}>
                  Clear all
                </Text>
              </Pressable>
            )}
          </Animated.View>
        </>
      )}

      {/* ── IPO List ── */}
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: false }
        )}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 },
        ]}
      >
        {searchQuery.trim() && (
          <View style={[styles.searchResultsBar, { borderBottomColor: colors.border }]}>
            <Feather name="search" size={13} color={colors.mutedForeground} />
            <Text style={[styles.searchResultsText, { color: colors.mutedForeground }]}>
              {filteredIPOs.length} result{filteredIPOs.length !== 1 ? "s" : ""} for{" "}
              <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold" }}>
                "{searchQuery}"
              </Text>
            </Text>
          </View>
        )}

        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>
              Fetching live IPO data…
            </Text>
          </View>
        ) : filteredIPOs.length === 0 ? (
          <View style={styles.emptyState}>
            <Feather name="inbox" size={40} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              {categoryTab === "watchlist"
                ? "No watchlisted IPOs"
                : searchQuery.trim()
                ? `No results for "${searchQuery}"`
                : "No IPOs found"}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              {categoryTab === "watchlist"
                ? "Bookmark IPOs to track them here"
                : searchQuery.trim()
                ? "Try a different search term"
                : "Try a different filter"}
            </Text>
          </View>
        ) : (
          filteredIPOs.map((ipo, i) => (
            <IPOCard key={ipo.id} ipo={ipo as any} index={i} />
          ))
        )}
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },

  // ── Header ──────────────────────────────────────────────────────────────────
  header: {
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 4 }, shadowRadius: 12 },
      android: { elevation: 4 },
      web: { boxShadow: "0 4px 12px rgba(26,26,46,0.08)" },
    }),
    zIndex: 20,
    paddingBottom: 12,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    overflow: "hidden",
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.10, shadowRadius: 6 },
      android: { elevation: 3 },
      web: { boxShadow: "0 2px 6px rgba(0,0,0,0.10)" },
    }),
  },
  logoImg: { width: 44, height: 44 },
  brandNameRow: { flexDirection: "row", alignItems: "baseline" },
  brandName: { fontSize: 22, fontFamily: "Inter_800ExtraBold", letterSpacing: -0.3 },
  liveIndicator: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  liveDotSmall: { width: 6, height: 6, borderRadius: 3 },
  liveText: { fontSize: 11, fontFamily: "Inter_400Regular" },
  headerActions: { flexDirection: "row", gap: 8 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },

  // ── Notification badge ───────────────────────────────────────────────────────
  notifBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
    borderWidth: 1.5,
    borderColor: "#FFF",
  },
  notifBadgeText: {
    fontSize: 9,
    fontFamily: "Inter_700Bold",
    color: "#FFF",
  },
  notifCloseBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },

  // ── Search bar ───────────────────────────────────────────────────────────────
  searchBarWrap: {
    overflow: "hidden",
    paddingHorizontal: 16,
    paddingBottom: 2,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "web" ? 10 : 8,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    padding: 0,
    outlineWidth: 0,
    outlineStyle: "none",
  } as any,

  // ── Category tabs ────────────────────────────────────────────────────────────
  categoryScroll: { paddingHorizontal: 16, gap: 8 },
  categoryTab: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  categoryTabText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  countBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  countBadgeText: { fontSize: 10, fontFamily: "Inter_700Bold" },

  // ── Status filter pills ──────────────────────────────────────────────────────
  filterRow: { flexDirection: "row", paddingHorizontal: 16, gap: 8, marginTop: 10 },
  filterPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1.5,
    gap: 5,
    flex: 1,
    justifyContent: "center",
  },
  filterText: { fontSize: 12 },

  // ── Notification panel ───────────────────────────────────────────────────────
  notifPanel: {
    position: "absolute",
    right: 12,
    width: 300,
    zIndex: 50,
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.14, shadowRadius: 20 },
      android: { elevation: 12 },
      web: { boxShadow: "0 8px 28px rgba(0,0,0,0.14)" },
    }),
  },
  notifHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  notifTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  notifCountChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 20,
  },
  notifCountText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  notifEmpty: { alignItems: "center", justifyContent: "center", paddingVertical: 24, gap: 8 },
  notifEmptyText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  notifItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  notifDotLive: { width: 8, height: 8, borderRadius: 4 },
  notifContent: { flex: 1 },
  notifName: { fontSize: 13, fontFamily: "Inter_600SemiBold", marginBottom: 2 },
  notifMeta: { fontSize: 11, fontFamily: "Inter_400Regular" },
  notifLivePill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 10,
  },
  notifLiveLabel: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.4 },
  notifClearBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderTopWidth: 1,
  },
  notifClearText: { fontSize: 12, fontFamily: "Inter_500Medium" },

  // ── IPO list ─────────────────────────────────────────────────────────────────
  searchResultsBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderBottomWidth: 1,
    marginBottom: 4,
  },
  searchResultsText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  listContent: { paddingTop: 16 },
  loadingState: { alignItems: "center", paddingTop: 80, gap: 14 },
  loadingText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  emptyState: { alignItems: "center", paddingTop: 80, gap: 10 },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  emptySubtitle: { fontSize: 13, fontFamily: "Inter_400Regular" },
});
