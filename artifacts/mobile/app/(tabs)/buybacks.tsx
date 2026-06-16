import { useListBuybacks } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  LayoutChangeEvent,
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
import { AppHeader } from "@/components/AppHeader";

const FILTERS: { key: BuybackStatus; label: string }[] = [
  { key: "upcoming", label: "Upcoming" },
  { key: "open", label: "Open" },
  { key: "closed", label: "Closed" },
];

export default function BuybacksScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<BuybackStatus>("upcoming");
  const { data: allBuybacks = [], isLoading } = useListBuybacks();

  const filtered: Buyback[] = allBuybacks.filter((b) => b.status === filter);

  // Animated sliding pill
  const pillX = useRef(new Animated.Value(0)).current;
  const tabWidths = useRef<number[]>([]);
  const tabOffsets = useRef<number[]>([]);
  const [pillW, setPillW] = useState(0);

  const handleTabLayout = (idx: number) => (e: LayoutChangeEvent) => {
    tabWidths.current[idx] = e.nativeEvent.layout.width;
    tabOffsets.current[idx] = e.nativeEvent.layout.x;
    if (idx === FILTERS.findIndex((f) => f.key === filter)) {
      setPillW(e.nativeEvent.layout.width);
      pillX.setValue(e.nativeEvent.layout.x);
    }
  };

  const selectFilter = (key: BuybackStatus, idx: number) => {
    Haptics.selectionAsync();
    setFilter(key);
    const w = tabWidths.current[idx] ?? 0;
    const x = tabOffsets.current[idx] ?? 0;
    setPillW(w);
    Animated.spring(pillX, { toValue: x, useNativeDriver: false, tension: 70, friction: 10 }).start();
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader />
      <View style={[styles.filterHeader, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <View style={styles.filterTrack}>
          {/* Sliding pill */}
          <Animated.View
            style={[
              styles.filterPill,
              { backgroundColor: colors.primary, width: pillW || 90, left: pillX },
            ]}
          />
          {FILTERS.map((f, idx) => (
            <Pressable
              key={f.key}
              onLayout={handleTabLayout(idx)}
              onPress={() => selectFilter(f.key, idx)}
              style={styles.filterTab}
            >
              <Text
                style={[
                  styles.filterTabText,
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

        <View style={styles.detailsRow}>
          {[
            { label: "Issue Size", val: buyback.issueSize, icon: "package" },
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

      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  filterHeader: {
    borderBottomWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  filterTrack: {
    flexDirection: "row",
    position: "relative",
    backgroundColor: "#F0F0F0",
    borderRadius: 24,
    padding: 4,
    alignSelf: "flex-start",
    gap: 0,
  },
  filterPill: {
    position: "absolute",
    top: 4,
    bottom: 4,
    borderRadius: 20,
  },
  filterTab: { paddingHorizontal: 20, paddingVertical: 8, borderRadius: 20, zIndex: 1 },
  filterTabText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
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
