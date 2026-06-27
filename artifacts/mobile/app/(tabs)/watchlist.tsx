import { useListIpos } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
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
import { FilterRow } from "@/components/FilterRow";
import { AppHeader } from "@/components/AppHeader";

const STATUS_FILTERS = [
  { key: "upcoming" as const, label: "Upcoming", icon: "calendar" },
  { key: "live"     as const, label: "Open",     icon: "radio" },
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
  const { data: allIpos = [], isLoading, refetch, isRefetching } = useListIpos();

  const allSmeIpos        = allIpos.filter((i) => i.category === "sme");
  const isSmeProviderDown = !isLoading && !isRefetching && allSmeIpos.length === 0;

  const [statusFilter, setStatus] = useState<StatusFilter>("upcoming");
  const [searchVisible, setSearchVisible] = useState(false);
  const [searchQuery, setSearchQuery]     = useState("");
  const [lastUpdated, setLastUpdated]     = useState<Date>(new Date());
  const searchInputRef = useRef<TextInput>(null);

  const liveCount = allIpos.filter((i) => i.category === "sme" && i.status === "live").length;

  // Refetch when the SME tab regains focus
  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  // Auto-refresh every 5 minutes
  useEffect(() => {
    const interval = setInterval(() => { refetch(); setLastUpdated(new Date()); }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [refetch]);

  const onRefresh = useCallback(async () => {
    const domain = process.env.EXPO_PUBLIC_DOMAIN;
    const base = domain ? `https://${domain}` : "";
    try { await fetch(`${base}/api/ipos?refresh=true`); } catch {}
    refetch();
    setLastUpdated(new Date());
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
          <Pressable
            onPress={toggleSearch}
            style={[styles.iconBtn, { backgroundColor: searchVisible ? colors.primary : colors.muted }]}
          >
            <Feather name={searchVisible ? "x" : "search"} size={19} color={searchVisible ? "#FFF" : colors.foreground} />
          </Pressable>
        }
        filterSlot={
          <FilterRow
            filters={STATUS_FILTERS}
            activeKey={statusFilter}
            onPress={(key) => toggleStatus(key as StatusFilter)}
            liveKey="live"
          />
        }
      />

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
        ) : isSmeProviderDown ? (
          <View style={styles.centeredState}>
            <Feather name="clock" size={44} color={colors.mutedForeground} />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>Live Data Unavailable</Text>
            <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
              Our data provider is being configured.{"\n"}Pull down to refresh or check back soon.
            </Text>
            <Pressable onPress={onRefresh} style={[styles.refreshBtn, { backgroundColor: colors.primary }]}>
              <Feather name="refresh-cw" size={14} color="#FFF" />
              <Text style={styles.refreshBtnText}>Refresh</Text>
            </Pressable>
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
  listContent: { paddingTop: 16 },
  centeredState: { alignItems: "center", paddingTop: 80, gap: 12, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 17, fontFamily: "Inter_600SemiBold", textAlign: "center" },
  stateText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
  refreshBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4, paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 },
  refreshBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#FFF" },
});
