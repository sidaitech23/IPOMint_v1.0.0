import { useListIpos } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import React, { useCallback } from "react";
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
import { IPOCard } from "@/components/IPOCard";
import { LivePulse } from "@/components/LivePulse";

const STATUS_FILTERS = [
  { key: "upcoming" as const, label: "Upcoming", icon: "calendar" },
  { key: "live"     as const, label: "Live",     icon: "radio" },
  { key: "closed"   as const, label: "Closed",   icon: "check-circle" },
];

type StatusFilter = "upcoming" | "live" | "closed" | "all";

export default function SMEScreen() {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const { data: allIpos = [], isLoading, refetch, isRefetching } = useListIpos();

  const [statusFilter, setStatus] = React.useState<StatusFilter>("upcoming");

  const smeIpos = allIpos.filter((ipo) => {
    if (ipo.category !== "sme") return false;
    if (statusFilter !== "all" && ipo.status !== statusFilter) return false;
    return true;
  });

  const liveCount = allIpos.filter((i) => i.category === "sme" && i.status === "live").length;
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const toggleStatus = useCallback((key: StatusFilter) => {
    setStatus((prev) => (prev === key ? "all" : key));
  }, []);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          { backgroundColor: colors.card, paddingTop: topPad + 14, borderBottomColor: colors.border },
        ]}
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.title, { color: colors.foreground }]}>SME IPOs</Text>
            <View style={styles.liveRow}>
              <View style={[styles.liveDot, { backgroundColor: liveCount > 0 ? colors.success : colors.mutedForeground }]} />
              <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
                {liveCount > 0 ? `${liveCount} live now` : "Small & Medium Enterprises"}
              </Text>
            </View>
          </View>
          <View style={[styles.categoryChip, { backgroundColor: colors.successLight }]}>
            <Feather name="bar-chart-2" size={13} color={colors.success} />
            <Text style={[styles.categoryChipText, { color: colors.success }]}>SME</Text>
          </View>
        </View>

        {/* Status filters */}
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
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} tintColor={colors.primary} />}
        contentContainerStyle={[styles.listContent, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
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
              {statusFilter !== "all" ? "Try a different status filter" : "No SME IPOs available right now"}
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
  header: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingBottom: 12,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 3 },
      web: { boxShadow: "0 4px 10px rgba(26,26,46,0.06)" },
    }),
    zIndex: 10,
  },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  title: { fontSize: 22, fontFamily: "Inter_800ExtraBold", letterSpacing: -0.3 },
  liveRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  subtitle: { fontSize: 12, fontFamily: "Inter_400Regular" },
  categoryChip: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 20 },
  categoryChipText: { fontSize: 12, fontFamily: "Inter_700Bold" },
  filterRow: { flexDirection: "row", gap: 8 },
  filterPill: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1.5, gap: 5, flex: 1, justifyContent: "center" },
  filterText: { fontSize: 12 },
  listContent: { paddingTop: 16 },
  centeredState: { alignItems: "center", paddingTop: 80, gap: 12, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 17, fontFamily: "Inter_600SemiBold" },
  stateText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
});
