import { useListIpos } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import { LivePulse } from "@/components/LivePulse";
import { AppHeader } from "@/components/AppHeader";

const STATUS_FILTERS = [
  { key: "upcoming" as const, label: "Upcoming", icon: "calendar" },
  { key: "live"     as const, label: "Open",     icon: "radio" },
  { key: "closed"   as const, label: "Closed",   icon: "check-circle" },
  { key: "listed"   as const, label: "Listed",   icon: "trending-up" },
];

type StatusFilter = "upcoming" | "live" | "closed" | "listed" | "all";

function formatTime(d: Date): string {
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

export default function SMEScreen() {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const router  = useRouter();
  const { data: allIpos = [], isLoading, refetch, isRefetching } = useListIpos();

  const [statusFilter, setStatus] = useState<StatusFilter>("upcoming");
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery]     = useState("");
  const [lastUpdated, setLastUpdated]     = useState<Date>(new Date());
  const searchInputRef = useRef<TextInput>(null);

  const liveCount = allIpos.filter((i) => i.category === "sme" && i.status === "live").length;

  // Auto-refresh every 5 minutes
  useEffect(() => {
    const interval = setInterval(() => { refetch(); setLastUpdated(new Date()); }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [refetch]);

  const onRefresh = useCallback(() => { refetch(); setLastUpdated(new Date()); }, [refetch]);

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
    Haptics.selectionAsync();
    setStatus((prev) => (prev === key ? "all" : key));
  }, []);

  const smeIpos = allIpos.filter((ipo) => {
    if (ipo.category !== "sme") return false;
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

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader
        rightSlot={
          <View style={styles.headerActions}>
            <Pressable
              onPress={onRefresh}
              style={[styles.iconBtn, { backgroundColor: isRefetching ? colors.secondary : colors.muted }]}
            >
              <Feather name="refresh-cw" size={18} color={isRefetching ? colors.primary : colors.foreground} />
            </Pressable>
            <Pressable
              onPress={toggleSearch}
              style={[styles.iconBtn, { backgroundColor: searchVisible ? colors.primary : colors.muted }]}
            >
              <Feather name={searchVisible ? "x" : "search"} size={19} color={searchVisible ? "#FFF" : colors.foreground} />
            </Pressable>
          </View>
        }
      />

      {/* Sub-header: last updated */}
      <View style={[styles.subHeader, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={styles.syncRow}>
          <View style={[styles.liveDot, { backgroundColor: isLoading || isRefetching ? colors.warning : colors.success }]} />
          <Text style={[styles.syncText, { color: colors.mutedForeground }]}>
            {isLoading || isRefetching ? "Refreshing SME IPOs…" : `Updated ${formatTime(lastUpdated)}`}
          </Text>
        </View>
        <Text style={[styles.smeLabel, { color: colors.mutedForeground }]}>SME Exchange</Text>
      </View>

      {/* Search bar */}
      {searchVisible && (
        <View style={[styles.searchWrap, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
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
              <Pressable onPress={() => setSearchQuery("")}>
                <Feather name="x-circle" size={15} color={colors.mutedForeground} />
              </Pressable>
            )}
          </View>
        </View>
      )}

      {/* Status filters */}
      <View style={[styles.filterHeader, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={styles.filterRow}>
          {STATUS_FILTERS.map((f) => {
            const active = statusFilter === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => toggleStatus(f.key)}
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
                  <Feather name={f.icon as any} size={13} color={active ? colors.success : colors.mutedForeground} />
                )}
                <Text style={[styles.filterText, { color: active ? colors.success : colors.mutedForeground, fontFamily: active ? "Inter_600SemiBold" : "Inter_400Regular" }]}>
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* List */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.listContent, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {isLoading ? (
          <View style={styles.centeredState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.stateText, { color: colors.mutedForeground }]}>Fetching SME IPOs…</Text>
          </View>
        ) : smeIpos.length === 0 ? (
          <View style={styles.centeredState}>
            <Feather name="bar-chart-2" size={44} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No SME IPOs</Text>
            <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
              {searchQuery ? "No results for your search" : statusFilter !== "all" ? "Try a different status filter" : "No SME IPOs available right now"}
            </Text>
          </View>
        ) : (
          smeIpos.map((ipo, i) => <IPOCard key={ipo.id} ipo={ipo as any} index={i} />)
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerActions: { flexDirection: "row", gap: 8 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  subHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  syncRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  syncText: { fontSize: 12, fontFamily: "Inter_400Regular" },
  smeLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  searchWrap: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    padding: 0,
  },
  filterHeader: {
    borderBottomWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  filterRow: { flexDirection: "row", gap: 8 },
  filterPill: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1.5, gap: 5, flex: 1, justifyContent: "center" },
  filterText: { fontSize: 12 },
  listContent: { paddingTop: 16 },
  centeredState: { alignItems: "center", paddingTop: 80, gap: 12, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 17, fontFamily: "Inter_600SemiBold" },
  stateText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
});
