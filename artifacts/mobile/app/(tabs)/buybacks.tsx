import { useListBuybacks } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import type { Buyback, BuybackStatus } from "@workspace/api-client-react";

type BuybackFilter = BuybackStatus | "all";

const FILTERS: { key: BuybackFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "upcoming", label: "Upcoming" },
  { key: "closed", label: "Closed" },
];

export default function BuybacksScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<BuybackFilter>("all");
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const { data: allBuybacks = [], isLoading, refetch, isRefetching } = useListBuybacks();

  const filtered: Buyback[] =
    filter === "all" ? allBuybacks : allBuybacks.filter((b) => b.status === filter);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.card, paddingTop: topPad + 12 }]}>
        <View style={styles.titleRow}>
          <View>
            <Text style={[styles.title, { color: colors.foreground }]}>Buybacks</Text>
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
              Share buyback offers & premiums
            </Text>
          </View>
          <Pressable
            onPress={() => refetch()}
            style={[styles.refreshBtn, { backgroundColor: colors.muted }]}
          >
            <Feather
              name="refresh-cw"
              size={16}
              color={isRefetching ? colors.primary : colors.mutedForeground}
            />
          </Pressable>
        </View>

        <View style={styles.filterRow}>
          {FILTERS.map((f) => (
            <Pressable
              key={f.key}
              onPress={() => {
                setFilter(f.key);
                Haptics.selectionAsync();
              }}
              style={[
                styles.filterBtn,
                filter === f.key
                  ? { backgroundColor: colors.primary }
                  : { backgroundColor: colors.muted },
              ]}
            >
              <Text
                style={[
                  styles.filterBtnText,
                  { color: filter === f.key ? colors.primaryForeground : colors.mutedForeground },
                ]}
              >
                {f.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 },
        ]}
      >
        <View style={[styles.summaryCard, { backgroundColor: colors.card }]}>
          <View style={styles.summaryRow}>
            {[
              { label: "Total", val: allBuybacks.length.toString(), icon: "package" },
              { label: "Open Now", val: allBuybacks.filter((b) => b.status === "open").length.toString(), icon: "zap" },
              { label: "Upcoming", val: allBuybacks.filter((b) => b.status === "upcoming").length.toString(), icon: "calendar" },
            ].map((s) => (
              <View key={s.label} style={styles.summaryItem}>
                <View style={[styles.summaryIconBox, { backgroundColor: colors.secondary }]}>
                  <Feather name={s.icon as any} size={16} color={colors.primary} />
                </View>
                <Text style={[styles.summaryVal, { color: colors.foreground }]}>{s.val}</Text>
                <Text style={[styles.summaryLabel, { color: colors.mutedForeground }]}>{s.label}</Text>
              </View>
            ))}
          </View>
        </View>

        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>
              Loading buyback data…
            </Text>
          </View>
        ) : (
          filtered.map((bb, i) => <BuybackCard key={bb.id} buyback={bb} index={i} colors={colors} />)
        )}
      </ScrollView>
    </View>
  );
}

function BuybackCard({ buyback, index, colors }: { buyback: Buyback; index: number; colors: any }) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(24)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 400, delay: index * 80, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 400, delay: index * 80, useNativeDriver: true }),
    ]).start();
  }, []);

  const statusColor =
    buyback.status === "open"
      ? colors.success
      : buyback.status === "upcoming"
      ? colors.warning
      : colors.mutedForeground;

  const statusBg =
    buyback.status === "open"
      ? colors.successLight
      : buyback.status === "upcoming"
      ? colors.warningLight
      : colors.muted;

  const premiumPct = ((buyback.offerPrice - buyback.marketPrice) / buyback.marketPrice) * 100;
  const dayChangeUp = (buyback.priceChangePercent ?? 0) >= 0;

  return (
    <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
      <Pressable style={[styles.card, { backgroundColor: colors.card }]}>
        <View style={styles.cardHeader}>
          <View style={styles.logoRow}>
            <View style={[styles.logo, { backgroundColor: buyback.logoColor + "18", borderColor: buyback.logoColor + "40" }]}>
              <Text style={[styles.logoText, { color: buyback.logoColor }]}>{buyback.logoInitial}</Text>
            </View>
            <View>
              <Text style={[styles.name, { color: colors.foreground }]}>{buyback.name}</Text>
              <Text style={[styles.industry, { color: colors.mutedForeground }]}>{buyback.industry}</Text>
            </View>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
            <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
            <Text style={[styles.statusText, { color: statusColor }]}>{buyback.status.toUpperCase()}</Text>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <View style={styles.priceRow}>
          <View style={styles.priceBlock}>
            <Text style={[styles.priceLabel, { color: colors.mutedForeground }]}>Offer Price</Text>
            <Text style={[styles.priceVal, { color: colors.foreground }]}>₹{buyback.offerPrice.toLocaleString()}</Text>
          </View>
          <View style={[styles.arrowBox, { backgroundColor: colors.successLight }]}>
            <Feather name="trending-up" size={18} color={colors.success} />
            <Text style={[styles.premiumPct, { color: colors.success }]}>+{premiumPct.toFixed(1)}%</Text>
          </View>
          <View style={styles.priceBlock}>
            <Text style={[styles.priceLabel, { color: colors.mutedForeground }]}>Market Price</Text>
            <Text style={[styles.priceVal, { color: colors.foreground }]}>₹{buyback.marketPrice.toLocaleString()}</Text>
            {buyback.priceChange != null && (
              <Text style={[
                styles.dayChange,
                { color: dayChangeUp ? colors.success : colors.liveRed },
              ]}>
                {dayChangeUp ? "▲" : "▼"} {Math.abs(buyback.priceChangePercent ?? 0).toFixed(2)}% today
              </Text>
            )}
          </View>
        </View>

        <View style={[styles.premiumRow, { backgroundColor: colors.secondary }]}>
          <Feather name="gift" size={14} color={colors.primary} />
          <Text style={[styles.premiumText, { color: colors.primary }]}>
            Premium: ₹{buyback.premium} per share ({buyback.premiumPercent}%)
          </Text>
        </View>

        <View style={styles.detailsRow}>
          {[
            { label: "Issue Size", val: buyback.issueSize, icon: "dollar-sign" },
            { label: "Record Date", val: buyback.recordDate, icon: "bookmark" },
            { label: "Close Date", val: buyback.closeDate, icon: "calendar" },
          ].map((d) => (
            <View key={d.label} style={styles.detailItem}>
              <Feather name={d.icon as any} size={11} color={colors.mutedForeground} />
              <View>
                <Text style={[styles.detailLabel, { color: colors.mutedForeground }]}>{d.label}</Text>
                <Text style={[styles.detailVal, { color: colors.foreground }]}>{d.val}</Text>
              </View>
            </View>
          ))}
        </View>

        {buyback.status === "open" && (
          <Pressable
            onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)}
            style={[styles.applyBtn, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.applyBtnText, { color: colors.primaryForeground }]}>Apply Now</Text>
            <Feather name="arrow-right" size={15} color={colors.primaryForeground} />
          </Pressable>
        )}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingBottom: 12,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 3 },
      web: { boxShadow: "0 2px 8px rgba(26,26,46,0.06)" },
    }),
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  title: { fontSize: 22, fontFamily: "Inter_700Bold", marginBottom: 2 },
  subtitle: { fontSize: 13, fontFamily: "Inter_400Regular" },
  refreshBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  filterRow: { flexDirection: "row", paddingHorizontal: 16, gap: 8 },
  filterBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
  filterBtnText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  content: { padding: 16, gap: 12 },
  summaryCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 4,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 2 },
      web: { boxShadow: "0 2px 10px rgba(26,26,46,0.06)" },
    }),
  },
  summaryRow: { flexDirection: "row", justifyContent: "space-around" },
  summaryItem: { alignItems: "center", gap: 6 },
  summaryIconBox: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  summaryVal: { fontSize: 20, fontFamily: "Inter_700Bold" },
  summaryLabel: { fontSize: 11, fontFamily: "Inter_400Regular" },
  loadingState: { alignItems: "center", paddingTop: 60, gap: 14 },
  loadingText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  card: {
    borderRadius: 16,
    padding: 16,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 2 },
      web: { boxShadow: "0 2px 10px rgba(26,26,46,0.06)" },
    }),
  },
  cardHeader: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 12 },
  logoRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  logoText: { fontSize: 18, fontFamily: "Inter_700Bold" },
  name: { fontSize: 15, fontFamily: "Inter_600SemiBold", marginBottom: 2 },
  industry: { fontSize: 12, fontFamily: "Inter_400Regular" },
  statusBadge: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 20, gap: 4 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.5 },
  divider: { height: 1, marginBottom: 14 },
  priceRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 12 },
  priceBlock: { alignItems: "center" },
  priceLabel: { fontSize: 11, fontFamily: "Inter_400Regular", marginBottom: 4 },
  priceVal: { fontSize: 16, fontFamily: "Inter_700Bold" },
  arrowBox: { alignItems: "center", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, gap: 2 },
  premiumPct: { fontSize: 12, fontFamily: "Inter_700Bold" },
  premiumRow: { flexDirection: "row", alignItems: "center", borderRadius: 10, padding: 10, gap: 8, marginBottom: 12 },
  premiumText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  detailsRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 14 },
  detailItem: { flexDirection: "row", alignItems: "flex-start", gap: 5 },
  detailLabel: { fontSize: 10, fontFamily: "Inter_400Regular", marginBottom: 2 },
  detailVal: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  dayChange: { fontSize: 10, fontFamily: "Inter_600SemiBold", marginTop: 2 },
  applyBtn: { height: 46, borderRadius: 12, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  applyBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
});
