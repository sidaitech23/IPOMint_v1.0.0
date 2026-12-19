import { useListIpos } from "@workspace/api-client-react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiFetch } from "@/lib/apiFetch";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { sortIposByStatus } from "@/utils/sorting";
import { IPOCardSkeleton } from "@/components/IPOCardSkeleton";
import { IPOMintLoader } from "@/components/loading/IPOMintLoader";
import { TopProgressBar } from "@/components/loading/TopProgressBar";
import { useDrawer } from "@/context/DrawerContext";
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
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { IPOCard } from "@/components/IPOCard";
import { FilterRow } from "@/components/FilterRow";
import { AppHeader } from "@/components/AppHeader";
import { useWatchlist } from "@/context/WatchlistContext";
import { GestureDetector } from "react-native-gesture-handler";
import Reanimated from "react-native-reanimated";
import { useIpoFilterSwipe } from "@/hooks/useIpoFilterSwipe";

const ipoMintLogo = require("@/assets/images/ipo-mint-logo.png");

const STATUS_FILTERS = [
  { key: "upcoming" as const, label: "Upcoming", icon: "calendar" },
  { key: "live"     as const, label: "Live",     icon: "radio" },
  { key: "closed"   as const, label: "Closed",   icon: "check-circle" },
];

type StatusFilter = "upcoming" | "live" | "closed" | "all";

function formatTime(d: Date): string {
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

export default function SMEScreen() {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const router  = useRouter();
  const { watchlist } = useWatchlist();
  const { data: allIpos = [], isLoading, refetch, isRefetching, isError: queryIsError, isSuccess, dataUpdatedAt } = useListIpos();
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const manualRefreshInFlight = useRef(false);

  const { openDrawer, isOpen } = useDrawer();
  const allSmeIpos        = allIpos.filter((i) => i.category === "sme");
  
  const [cachedIpos, setCachedIpos] = useState<any[]>([]);
  const [cacheTime, setCacheTime] = useState<string | null>(null);
  const [isCacheLoading, setIsCacheLoading] = useState(true);

  const [statusFilter, setStatus] = useState<StatusFilter>("upcoming");
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery]     = useState("");
  const [lastUpdated, setLastUpdated]     = useState<Date>(new Date());
  const searchInputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const lastManualRefreshRef = useRef<number>(0);

  const isError           = Boolean(queryIsError);
  const isShowingCached   = isError && cachedIpos.length > 0;
  const isSmeProviderDown = isError && cachedIpos.length === 0;

  // Load cache on mount
  useEffect(() => {
    async function loadCache() {
      try {
        const stored = await AsyncStorage.getItem("ipo_cache_sme_v2");
        const storedTime = await AsyncStorage.getItem("ipo_cache_time_sme_v2");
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
      setCachedIpos(allSmeIpos);
      const timeStr = new Date().toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      });
      setCacheTime(timeStr);
      AsyncStorage.setItem("ipo_cache_sme_v2", JSON.stringify(allSmeIpos));
      AsyncStorage.setItem("ipo_cache_time_sme_v2", timeStr);
    }
  }, [allIpos, isSuccess]);

  const liveCount = (allSmeIpos.length > 0 ? allSmeIpos : cachedIpos).filter((i) => i.status === "live").length;

  // Refetch when the SME tab regains focus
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

  const toggleSearch = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (searchVisible) {
      setSearchQuery("");
      Keyboard.dismiss();
    } else {
      setTimeout(() => searchInputRef.current?.focus(), 80);
    }
    setSearchVisible((v) => !v);
  }, [searchVisible]);

  const toggleStatus = useCallback((key: StatusFilter) => {
    setStatus(key);
  }, []);

  const smeIpos = useMemo(() => {
    // Deduplicate cachedIpos by id to guarantee uniqueness
    const seen = new Set<string>();
    const uniqueIpos = (isSuccess ? allSmeIpos : cachedIpos).filter((ipo) => {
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
    setStatus(key);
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
      <Animated.View style={[styles.header, { backgroundColor: colors.card, paddingTop: topPad + 12 }]}>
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

        {/* Search bar */}
        {searchVisible && (
          <View style={styles.searchBarWrap}>
            <View style={[styles.searchBar, { backgroundColor: colors.muted, borderColor: colors.border }]}>
              <Feather name="search" size={15} color={colors.mutedForeground} />
              <TextInput
                ref={searchInputRef}
                style={[styles.searchInput, { color: colors.foreground }]}
                placeholder="Search SME IPOs by name…"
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
          </View>
        )}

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

      {/* List wrapped in GestureDetector */}
      <GestureDetector gesture={panGesture}>
        <Reanimated.View style={[{ flex: 1 }, filterSwipeAnimatedStyle]}>
          <FlatList
            ref={flatListRef}
            data={smeIpos}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.listContent, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
            refreshControl={<RefreshControl refreshing={isManualRefreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
            initialNumToRender={8}
            maxToRenderPerBatch={10}
            windowSize={5}
            removeClippedSubviews={Platform.OS !== "web"}
            ListHeaderComponent={
              isShowingCached ? (
                <View style={[styles.cachedBanner, { backgroundColor: colors.warningLight, borderColor: colors.border }]}>
                  <Feather name="alert-triangle" size={14} color={colors.warning} />
                  <Text style={[styles.cachedBannerText, { color: colors.warning }]}>
                    Offline or Live data unavailable. Showing cache from {cacheTime}.
                  </Text>
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              isCacheLoading || (isLoading && smeIpos.length === 0) ? (
                <View style={{ gap: 12 }}>
                  <IPOCardSkeleton />
                  <IPOCardSkeleton />
                  <IPOCardSkeleton />
                </View>
              ) : isSmeProviderDown ? (
                <View style={styles.centeredState}>
                  <Feather name="clock" size={44} color={colors.mutedForeground} />
                  <Text style={[styles.emptyTitle, { color: colors.foreground }]}>Live Data Unavailable</Text>
                  <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
                    Our data provider is offline or being configured. Please check your internet connection and try again.
                  </Text>
                  <Pressable onPress={onRefresh} style={[styles.refreshBtn, { backgroundColor: colors.primary }]}>
                    <Feather name="refresh-cw" size={14} color="#FFF" />
                    <Text style={styles.refreshBtnText}>Try Again</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.centeredState}>
                  <Feather name="bar-chart-2" size={44} color={colors.mutedForeground} />
                  <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No SME IPOs</Text>
                  <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
                    {searchQuery ? "No results for your search" : statusFilter !== "all" ? "Try a different status filter" : "No SME IPOs available right now"}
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
  headerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, marginBottom: 14 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  wordmarkImg: { height: 24, width: 128 },
  headerActions: { flexDirection: "row", gap: 8 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  watchlistBadge: { position: "absolute", top: 6, right: 6, minWidth: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 3, borderWidth: 1.5, borderColor: "#FFF" },
  watchlistBadgeText: { fontSize: 9, fontFamily: "Inter_700Bold", color: "#FFF" },
  searchBarWrap: { overflow: "hidden", paddingHorizontal: 16, paddingBottom: 2 },
  searchBar: { flexDirection: "row", alignItems: "center", borderRadius: 12, borderWidth: 1.5, paddingHorizontal: 12, paddingVertical: Platform.OS === "web" ? 10 : 8, gap: 8 },
  searchInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular", padding: 0, outlineWidth: 0, outlineStyle: "none" } as any,
  listContent: { paddingTop: 16 },
  centeredState: { alignItems: "center", paddingTop: 80, gap: 12, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 17, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  stateText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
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
