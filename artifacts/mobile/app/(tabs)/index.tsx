import { useListIpos } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Image,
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
import { useWatchlist } from "@/context/WatchlistContext";
import { IPOCard } from "@/components/IPOCard";

import type { Ipo, IpoStatus, IpoCategory } from "@workspace/api-client-react";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");

type CategoryTab = IpoCategory | "watchlist" | "all";
type StatusFilter = IpoStatus | "all";

const CATEGORY_TABS: { key: CategoryTab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "mainboard", label: "Mainboard" },
  { key: "sme", label: "SME" },
  { key: "watchlist", label: "My Watchlist" },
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
  const [categoryTab, setCategoryTab] = useState<CategoryTab>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("live");
  const scrollY = useRef(new Animated.Value(0)).current;

  const { data: allIpos = [], isLoading, refetch, isRefetching } = useListIpos();

  useEffect(() => {
    const interval = setInterval(() => { refetch(); }, 30_000);
    return () => clearInterval(interval);
  }, [refetch]);

  const headerShadowOpacity = scrollY.interpolate({
    inputRange: [0, 30],
    outputRange: [0, 0.08],
    extrapolate: "clamp",
  });

  const onRefresh = useCallback(() => { refetch(); }, [refetch]);

  const filteredIPOs = allIpos.filter((ipo) => {
    if (categoryTab === "watchlist") return watchlist.includes(ipo.id);
    if (categoryTab !== "all" && ipo.category !== categoryTab) return false;
    if (statusFilter !== "all" && ipo.status !== statusFilter) return false;
    return true;
  });

  const liveCount = allIpos.filter((i) => i.status === "live").length;

  const handleCategoryChange = (key: CategoryTab) => {
    Haptics.selectionAsync();
    setCategoryTab(key);
  };

  const handleStatusChange = (key: StatusFilter) => {
    Haptics.selectionAsync();
    setStatusFilter(key);
  };

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Animated.View
        style={[
          styles.header,
          {
            backgroundColor: colors.card,
            paddingTop: topPad + 12,
            shadowOpacity: headerShadowOpacity as any,
          },
        ]}
      >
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
                <Text style={[styles.liveCount, { color: colors.mutedForeground }]}>
                  {isLoading ? "Fetching live data..." : `${liveCount} IPOs live now`}
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.headerActions}>
            <Pressable style={[styles.iconBtn, { backgroundColor: colors.muted }]}>
              <Feather name="search" size={20} color={colors.foreground} />
            </Pressable>
            <Pressable style={[styles.iconBtn, { backgroundColor: colors.muted }]}>
              <Feather name="bell" size={20} color={colors.foreground} />
              <View style={[styles.notifDot, { backgroundColor: colors.liveRed }]} />
            </Pressable>
          </View>
        </View>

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
              <Text
                style={[
                  styles.categoryTabText,
                  categoryTab === tab.key
                    ? { color: colors.primaryForeground }
                    : { color: colors.mutedForeground },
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
                        categoryTab === tab.key ? "rgba(255,255,255,0.3)" : colors.primary,
                    },
                  ]}
                >
                  <Text style={[styles.countBadgeText, { color: colors.primaryForeground }]}>
                    {watchlist.length}
                  </Text>
                </View>
              )}
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.filterRow}>
          {STATUS_FILTERS.map((f) => (
            <Pressable
              key={f.key}
              onPress={() => handleStatusChange(f.key)}
              style={[
                styles.filterPill,
                statusFilter === f.key
                  ? { backgroundColor: colors.successLight, borderColor: colors.success }
                  : { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              {f.key === "live" && statusFilter === f.key ? (
                <View style={[styles.liveDotSmall, { backgroundColor: colors.success }]} />
              ) : (
                <Feather
                  name={f.icon as any}
                  size={13}
                  color={statusFilter === f.key ? colors.success : colors.mutedForeground}
                />
              )}
              <Text
                style={[
                  styles.filterText,
                  {
                    color: statusFilter === f.key ? colors.success : colors.mutedForeground,
                    fontFamily: statusFilter === f.key ? "Inter_600SemiBold" : "Inter_400Regular",
                  },
                ]}
              >
                {f.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </Animated.View>

      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
          useNativeDriver: false,
        })}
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
              {categoryTab === "watchlist" ? "No watchlisted IPOs" : "No IPOs found"}
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              {categoryTab === "watchlist"
                ? "Bookmark IPOs to track them here"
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
  header: {
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 4 }, shadowRadius: 12 },
      android: { elevation: 4 },
      web: { boxShadow: "0 4px 12px rgba(26,26,46,0.08)" },
    }),
    zIndex: 10,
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
  logoBoxText: { color: "#FFFFFF", fontSize: 20, fontFamily: "Inter_700Bold" },
  redDot: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#fff",
  },
  brandNameRow: { flexDirection: "row", alignItems: "baseline" },
  brandName: { fontSize: 18, fontFamily: "Inter_700Bold" },
  liveIndicator: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  liveDotSmall: { width: 6, height: 6, borderRadius: 3 },
  liveCount: { fontSize: 11, fontFamily: "Inter_400Regular" },
  headerActions: { flexDirection: "row", gap: 8 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  notifDot: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: "#fff",
  },
  categoryScroll: { paddingHorizontal: 16, gap: 8 },
  categoryTab: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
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
  listContent: { paddingTop: 16 },
  loadingState: { alignItems: "center", paddingTop: 80, gap: 14 },
  loadingText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  emptyState: { alignItems: "center", paddingTop: 80, gap: 10 },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  emptySubtitle: { fontSize: 13, fontFamily: "Inter_400Regular" },
});
