import { useListIpos } from "@workspace/api-client-react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "@/lib/apiFetch";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import {
  ActivityIndicator,
  Animated,
  FlatList,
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
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { IPOCard } from "@/components/IPOCard";
import { LivePulse } from "@/components/LivePulse";
import { FilterRow } from "@/components/FilterRow";
import { useDrawer } from "@/context/DrawerContext";
import { useWatchlist } from "@/context/WatchlistContext";
import type { IpoStatus } from "@workspace/api-client-react";
import { sortIposByStatus } from "@/utils/sorting";
import { IPOCardSkeleton } from "@/components/IPOCardSkeleton";
import { IPOMintLoader } from "@/components/loading/IPOMintLoader";
import { TopProgressBar } from "@/components/loading/TopProgressBar";
import { NotificationCard } from "@/components/NotificationCard";
import { GestureDetector } from "react-native-gesture-handler";
import Reanimated from "react-native-reanimated";
import { useIpoFilterSwipe } from "@/hooks/useIpoFilterSwipe";

const ipoMintLogo = require("@/assets/images/ipo-mint-logo.png");

type StatusFilter = IpoStatus | "listed" | "all";

const STATUS_FILTERS: { key: StatusFilter; label: string; icon: string }[] = [
  { key: "upcoming", label: "Upcoming", icon: "calendar" },
  { key: "live",     label: "Live",     icon: "radio" },
  { key: "closed",   label: "Closed",   icon: "check-circle" },
];

function formatLastUpdated(d: Date): string {
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

export default function DashboardScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isOpen, openDrawer } = useDrawer();
  const { watchlist } = useWatchlist();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("upcoming");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchVisible, setSearchVisible] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [notifCleared, setNotifCleared] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());
  
  const [cachedIpos, setCachedIpos] = useState<any[]>([]);
  const [cacheTime, setCacheTime] = useState<string | null>(null);
  const [isCacheLoading, setIsCacheLoading] = useState(true);

  const scrollY = useRef(new Animated.Value(0)).current;
  const searchAnim = useRef(new Animated.Value(0)).current;
  const notifAnim = useRef(new Animated.Value(0)).current;
  const searchInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const searchOpenRef = useRef(false);
  const notifOpenRef = useRef(false);
  const lastManualRefreshRef = useRef<number>(0);

  const { data: allIpos = [], isLoading, refetch, isRefetching, isError: queryIsError, isSuccess, dataUpdatedAt } = useListIpos();
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const manualRefreshInFlight = useRef(false);

  const allMainboardIpos = allIpos.filter((i) => i.category === "mainboard");
  const isError          = Boolean(queryIsError);
  const isShowingCached  = isError && cachedIpos.length > 0;
  const isProviderDown   = isError && cachedIpos.length === 0;

  // Load cache on mount
  useEffect(() => {
    async function loadCache() {
      try {
        const stored = await AsyncStorage.getItem("ipo_cache_mainboard_v2");
        const storedTime = await AsyncStorage.getItem("ipo_cache_time_mainboard_v2");
        if (stored) {
          setCachedIpos(JSON.parse(stored));
        }
        if (storedTime) {
          setCacheTime(storedTime);
        }
      } catch (err) {
        console.warn("Failed to load local cache", err);
      } finally {
        setIsCacheLoading(false);
      }
    }
    loadCache();
  }, []);

  // Update cache on successful fetch
  useEffect(() => {
    if (isSuccess) {
      setCachedIpos(allMainboardIpos);
      const timeStr = new Date().toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
      setCacheTime(timeStr);
      AsyncStorage.setItem("ipo_cache_mainboard_v2", JSON.stringify(allMainboardIpos));
      AsyncStorage.setItem("ipo_cache_time_mainboard_v2", timeStr);
    }
  }, [allIpos, isSuccess]);

  // Refetch when the Mainboard tab regains focus (e.g. switching back from SME/News)
  useFocusEffect(
    useCallback(() => {
      if (Date.now() - dataUpdatedAt > 60_000) void refetch();
    }, [refetch, dataUpdatedAt])
  );

  // Auto-refresh every 5 minutes
  useEffect(() => {
    const interval = setInterval(() => { refetch(); setLastUpdated(new Date()); }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [refetch]);

  const liveIpos = (allMainboardIpos.length > 0 ? allMainboardIpos : cachedIpos).filter((i) => i.status === "live");
  const liveCount = liveIpos.length;

  useEffect(() => { if (liveCount > 0) setNotifCleared(false); }, [liveCount]);

  const onRefresh = useCallback(async () => {
    if (manualRefreshInFlight.current) return;
    manualRefreshInFlight.current = true;
    setIsManualRefreshing(true);
    try {
      const result = await refetch();
      if (!result.isError) setLastUpdated(new Date());
    } finally {
      manualRefreshInFlight.current = false;
      setIsManualRefreshing(false);
    }
  }, [refetch]);

  const closeNotif = useCallback(() => {
    if (!notifOpenRef.current) return;
    notifOpenRef.current = false;
    Animated.timing(notifAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setNotifOpen(false));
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
      Animated.spring(searchAnim, { toValue: 1, useNativeDriver: false, tension: 120, friction: 10 }).start(
        () => setTimeout(() => searchInputRef.current?.focus(), 50)
      );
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
      Animated.spring(notifAnim, { toValue: 1, useNativeDriver: true, tension: 160, friction: 12 }).start();
    } else {
      Animated.timing(notifAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setNotifOpen(false));
    }
  }, [notifAnim, closeSearch]);

  const headerBorderOpacity = scrollY.interpolate({ inputRange: [0, 20], outputRange: [0, 1], extrapolate: "clamp" });
  const searchBarHeight = searchAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 54] });
  const searchBarOpacity = searchAnim.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 0, 1] });
  const notifPanelOpacity = notifAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });
  const notifPanelTranslateY = notifAnim.interpolate({ inputRange: [0, 1], outputRange: [420, 0] });
  const notifPanelScale = notifAnim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] });

  const filteredIPOs = useMemo(() => {
    // Deduplicate cachedIpos by id to guarantee uniqueness
    const seen = new Set<string>();
    const uniqueIpos = (isSuccess ? allMainboardIpos : cachedIpos).filter((ipo) => {
      if (!ipo?.id || seen.has(ipo.id)) return false;
      seen.add(ipo.id);
      return true;
    });

    const filtered = uniqueIpos.filter((ipo) => {
      if (statusFilter !== "all") {
        if (statusFilter === "closed") {
          return ipo.status === "closed" || ipo.status === "listed";
        }
        return ipo.status === statusFilter;
      }
      return true;
    });

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return sortIposByStatus(
        filtered.filter(
          (ipo) =>
            ipo.name.toLowerCase().includes(q) ||
            (ipo.industry?.toLowerCase().includes(q) ?? false)
        ),
        statusFilter
      );
    }

    return sortIposByStatus(filtered, statusFilter);
  }, [cachedIpos, allIpos, isSuccess, statusFilter, searchQuery]);

  const flatListRef = useRef<FlatList<any>>(null);

  const handleStatusChange = useCallback((key: StatusFilter) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setStatusFilter(key);
    flatListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  const renderItem = useCallback(({ item, index }: { item: any; index: number }) => {
    return <IPOCard ipo={item} index={index} selectedFilter={statusFilter} />;
  }, [statusFilter]);

  const keyExtractor = useCallback((item: any) => item.id, []);

  const { panGesture, animatedStyle: filterSwipeAnimatedStyle } = useIpoFilterSwipe({
    selectedFilter: (statusFilter === "all" ? "upcoming" : statusFilter) as any,
    onFilterChange: (nextFilter) => {
      handleStatusChange(nextFilter as StatusFilter);
    },
  });

  if (!isCacheLoading && isLoading && cachedIpos.length === 0) {
    return <IPOMintLoader />;
  }

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* ── Header ── */}
      <Animated.View
        onLayout={(e) => setHeaderHeight(e.nativeEvent.layout.height)}
        style={[styles.header, { backgroundColor: colors.card, paddingTop: topPad + 12 }]}
      >
        <Animated.View
          style={[styles.headerBorder, { opacity: headerBorderOpacity, borderBottomColor: colors.border }]}
          pointerEvents="none"
        />
        {/* Brand row */}
        <View style={styles.headerTop}>
          <View style={styles.brandRow}>
            {!isOpen && (
              <Pressable
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openDrawer(); }}
                style={[styles.iconBtn, { backgroundColor: colors.muted }]}
              >
                <Feather name="menu" size={19} color={colors.foreground} />
              </Pressable>
            )}
            <Image
              source={ipoMintLogo}
              style={styles.wordmarkImg}
              resizeMode="contain"
            />
          </View>

          <View style={styles.headerActions}>
            {/* Search */}
            <Pressable
              onPress={toggleSearch}
              style={[styles.iconBtn, { backgroundColor: searchVisible ? colors.primary : colors.muted }]}
            >
              <Feather name={searchVisible ? "x" : "search"} size={19} color={searchVisible ? "#FFF" : colors.foreground} />
            </Pressable>

            {/* Watchlist */}
            <Pressable
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push("/watchlist-page"); }}
              style={[styles.iconBtn, { backgroundColor: colors.muted }]}
              accessibilityLabel={`Watchlist (${watchlist.length} items)`}
            >
              <Feather name="bookmark" size={19} color={colors.foreground} />
              {watchlist.length > 0 && (
                <View style={[styles.watchlistBadge, { backgroundColor: colors.primary }]}>
                  <Text style={styles.watchlistBadgeText}>{watchlist.length}</Text>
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

        {/* Status filter pills */}
        <FilterRow
          filters={STATUS_FILTERS}
          activeKey={statusFilter}
          onPress={(key) => handleStatusChange(key as StatusFilter)}
          liveKey="live"
          style={{ paddingVertical: 10 }}
        />
        {/* Background refresh keeps the existing list visible without a loading overlay. */}
      </Animated.View>

      {/* ── Notification Bottom Sheet ── */}
      {notifOpen && (
        <View style={StyleSheet.absoluteFill}>
          {/* Backdrop overlay */}
          <Pressable style={styles.backdrop} onPress={toggleNotif} />
          
          <Animated.View
            style={[
              styles.notifBottomSheet,
              {
                backgroundColor: colors.card,
                transform: [{ translateY: notifPanelTranslateY }],
              },
            ]}
          >
            {/* Grabber bar / Drag indicator */}
            <View style={[styles.sheetGrabber, { backgroundColor: colors.border }]} />

            <View style={styles.notifHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text style={[styles.notifTitle, { color: colors.foreground }]}>Notifications</Text>
                {liveCount > 0 && !notifCleared && (
                  <View style={[styles.notifCountChip, { backgroundColor: colors.successLight }]}>
                    <Text style={[styles.notifCountText, { color: colors.success }]}>
                      {liveCount > 99 ? "99+" : liveCount}
                    </Text>
                  </View>
                )}
              </View>
              {liveCount > 0 && !notifCleared && (
                <Pressable
                  style={styles.markAllReadBtn}
                  onPress={() => {
                    Haptics.selectionAsync();
                    setNotifCleared(true);
                  }}
                >
                  <Text style={[styles.markAllReadText, { color: colors.primary }]}>Mark all ✓</Text>
                </Pressable>
              )}
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.notifScrollContent}>
              {liveCount === 0 || notifCleared ? (
                <View style={styles.notifEmpty}>
                  <View style={[styles.emptyIconCircle, { backgroundColor: colors.primarySoft || "#E6FDF5" }]}>
                    <Feather name="check-circle" size={32} color={colors.primary} />
                  </View>
                  <Text style={[styles.notifEmptyTitle, { color: colors.foreground }]}>You're all caught up!</Text>
                  <Text style={[styles.notifEmptySub, { color: colors.mutedForeground }]}>
                    We'll alert you as soon as new IPO opportunities or allotment updates go live.
                  </Text>
                </View>
              ) : (
                liveIpos.map((ipo, idx) => (
                  <NotificationCard
                    key={ipo.id}
                    ipo={ipo}
                    index={idx}
                    colors={colors}
                    onPress={() => {
                      toggleNotif();
                      router.push(`/ipo/${ipo.id}` as any);
                    }}
                  />
                ))
              )}
            </ScrollView>

            <Pressable style={[styles.sheetCloseBtn, { backgroundColor: colors.muted }]} onPress={toggleNotif}>
              <Text style={[styles.sheetCloseText, { color: colors.foreground }]}>Close</Text>
            </Pressable>
          </Animated.View>
        </View>
      )}

      {/* ── IPO List ── */}
      <GestureDetector gesture={panGesture}>
        <Reanimated.View style={[{ flex: 1 }, filterSwipeAnimatedStyle]}>
          <Animated.FlatList
            ref={flatListRef}
            data={filteredIPOs}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
            scrollEventThrottle={16}
            refreshControl={<RefreshControl refreshing={isManualRefreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
            contentContainerStyle={[styles.listContent, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
            initialNumToRender={8}
            maxToRenderPerBatch={10}
            windowSize={5}
            removeClippedSubviews={Platform.OS !== "web"}
            ListHeaderComponent={
              <View>
                {isShowingCached && (
                  <View style={[styles.cachedBanner, { backgroundColor: colors.warningLight, borderColor: colors.border }]}>
                    <Feather name="alert-triangle" size={14} color={colors.warning} />
                    <Text style={[styles.cachedBannerText, { color: colors.warning }]}>
                      Offline or Live data unavailable. Showing cache from {cacheTime}.
                    </Text>
                  </View>
                )}

                {searchQuery.trim() ? (
                  <View style={[styles.searchResultsBar, { borderBottomColor: colors.border }]}>
                    <Feather name="search" size={13} color={colors.mutedForeground} />
                    <Text style={[styles.searchResultsText, { color: colors.mutedForeground }]}>
                      {filteredIPOs.length} result{filteredIPOs.length !== 1 ? "s" : ""} for{" "}
                      <Text style={{ color: colors.foreground, fontFamily: "Inter_600SemiBold" }}>"{searchQuery}"</Text>
                    </Text>
                  </View>
                ) : null}
              </View>
            }
            ListEmptyComponent={
              isCacheLoading || (isLoading && filteredIPOs.length === 0) ? (
                <View style={{ gap: 12 }}>
                  <IPOCardSkeleton />
                  <IPOCardSkeleton />
                  <IPOCardSkeleton />
                </View>
              ) : isProviderDown ? (
                <View style={styles.emptyState}>
                  <Feather name="clock" size={40} color={colors.mutedForeground} />
                  <Text style={[styles.emptyTitle, { color: colors.foreground }]}>Live Data Unavailable</Text>
                  <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
                    Our data provider is offline or being configured. Please check your internet connection and try again.
                  </Text>
                  <Pressable onPress={onRefresh} style={[styles.refreshBtn, { backgroundColor: colors.primary }]}>
                    <Feather name="refresh-cw" size={14} color="#FFF" />
                    <Text style={styles.refreshBtnText}>Try Again</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.emptyState}>
                  <Feather name="inbox" size={40} color={colors.mutedForeground} />
                  <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
                    {searchQuery.trim() ? "No IPOs match your search" : `No ${statusFilter} IPOs`}
                  </Text>
                  <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
                    {searchQuery.trim()
                      ? "Try a different search term"
                      : statusFilter === "live"
                      ? "No IPO is currently open for subscription."
                      : "Check back later for updated filings."}
                  </Text>
                </View>
              )
            }
          />
        </Reanimated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 4 }, shadowRadius: 12 },
      android: { elevation: 4 },
      web: { boxShadow: "0 4px 12px rgba(26,26,46,0.08)" },
    }),
    zIndex: 20,
    paddingBottom: 12,
  },
  headerBorder: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, marginBottom: 14 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  wordmarkImg: { height: 24, width: 128 },
  liveIndicator: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  liveDotSmall: { width: 6, height: 6, borderRadius: 3 },
  liveText: { fontSize: 11, fontFamily: "Inter_400Regular" },
  headerActions: { flexDirection: "row", gap: 8 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  watchlistBadge: { position: "absolute", top: 6, right: 6, minWidth: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 3, borderWidth: 1.5, borderColor: "#FFF" },
  watchlistBadgeText: { fontSize: 9, fontFamily: "Inter_700Bold", color: "#FFF" },
  notifBadge: { position: "absolute", top: 6, right: 6, minWidth: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 3, borderWidth: 1.5, borderColor: "#FFF" },
  notifBadgeText: { fontSize: 9, fontFamily: "Inter_700Bold", color: "#FFF" },
  notifCloseBtn: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  searchBarWrap: { overflow: "hidden", paddingHorizontal: 16, paddingBottom: 2 },
  searchBar: { flexDirection: "row", alignItems: "center", borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: Platform.OS === "web" ? 10 : 8, gap: 8 },
  searchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular", padding: 0, outlineWidth: 0, outlineStyle: "none" } as any,
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(15, 23, 42, 0.4)",
    zIndex: 40,
  },
  notifBottomSheet: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 420,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    zIndex: 50,
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.08, shadowRadius: 16 },
      android: { elevation: 20 },
      web: { boxShadow: "0 -4px 20px rgba(0,0,0,0.06)" },
    }),
  },
  sheetGrabber: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: "center",
    marginBottom: 16,
  },
  notifHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  notifTitle: {
    fontSize: 18,
    fontWeight: "700",
  },
  notifCountChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  notifCountText: {
    fontSize: 12,
    fontWeight: "700",
  },
  markAllReadBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  markAllReadText: {
    fontSize: 13,
    fontWeight: "600",
  },
  notifScrollContent: {
    paddingBottom: 24,
  },
  notifEmpty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    gap: 8,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  notifEmptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    marginTop: 8,
  },
  notifEmptySub: {
    fontSize: 13,
    textAlign: "center",
  },
  notifItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    gap: 12,
  },
  notifDotLive: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  notifContent: {
    flex: 1,
  },
  notifName: {
    fontSize: 14,
    fontWeight: "700",
  },
  notifMeta: {
    fontSize: 12,
    marginTop: 2,
  },
  sheetCloseBtn: {
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },
  sheetCloseText: {
    fontSize: 14,
    fontWeight: "700",
  },
  searchResultsBar: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  searchResultsText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  listContent: { paddingTop: 12, gap: 12 },
  loadingState: { alignItems: "center", paddingTop: 60, gap: 14 },
  loadingText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  emptyState: { alignItems: "center", paddingTop: 80, gap: 12, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  emptySubtitle: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
  refreshBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  refreshBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#FFF" },
  cachedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  cachedBannerText: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    flex: 1,
  },
});
