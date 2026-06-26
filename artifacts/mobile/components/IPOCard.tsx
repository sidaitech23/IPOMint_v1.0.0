import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useEffect, useRef } from "react";
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useColors } from "@/hooks/useColors";
import { useWatchlist } from "@/context/WatchlistContext";
import { LivePulse } from "@/components/LivePulse";
import type { Ipo } from "@workspace/api-client-react";

interface IPOCardProps {
  ipo: Ipo;
  index?: number;
}

export function IPOCard({ ipo, index = 0 }: IPOCardProps) {
  const colors = useColors();
  const router = useRouter();
  const { isInWatchlist, toggleWatchlist } = useWatchlist();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const translateAnim = useRef(new Animated.Value(24)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const inWatchlist = isInWatchlist(ipo.id);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 400,
        delay: index * 80,
        useNativeDriver: true,
      }),
      Animated.timing(translateAnim, {
        toValue: 0,
        duration: 400,
        delay: index * 80,
        useNativeDriver: true,
      }),
    ]).start();
  }, [fadeAnim, translateAnim, index]);

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.97, duration: 80, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 1, duration: 120, useNativeDriver: true }),
    ]).start(() => {
      router.push(`/ipo/${ipo.id}` as any);
    });
  };

  const handleWatchlist = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    toggleWatchlist(ipo.id);
  };

  const statusColor =
    ipo.status === "live"
      ? colors.success
      : ipo.status === "upcoming"
      ? colors.warning
      : colors.mutedForeground;

  const statusBg =
    ipo.status === "live"
      ? colors.successLight
      : ipo.status === "upcoming"
      ? colors.warningLight
      : colors.muted;

  const statusLabel =
    ipo.status === "live" ? "LIVE" : ipo.status === "upcoming" ? "UPCOMING" : "CLOSED";

  const gmpPositive = (ipo.gmp ?? 0) >= 0;
  const barWidth = Math.min((ipo.subscriptionTimes ?? 0) / 10, 1);

  const hasLivePrice = ipo.livePrice != null && ipo.status === "closed";
  const priceUp = (ipo.priceChangePercent ?? 0) >= 0;

  return (
    <Animated.View
      style={[
        { opacity: fadeAnim, transform: [{ translateY: translateAnim }, { scale: scaleAnim }] },
      ]}
    >
      <Pressable onPress={handlePress} style={[styles.card, { backgroundColor: colors.card }]}>
        <View style={styles.header}>
          <View style={styles.logoRow}>
            <View
              style={[
                styles.logo,
                { backgroundColor: ipo.logoColor + "20", borderColor: ipo.logoColor + "40" },
              ]}
            >
              <Text style={[styles.logoText, { color: ipo.logoColor }]}>
                {ipo.logoInitial}
              </Text>
            </View>
            <View style={styles.nameBlock}>
              <Text style={[styles.name, { color: colors.foreground }]}>{ipo.name}</Text>
              <Text style={[styles.industry, { color: colors.mutedForeground }]}>
                {ipo.industry} · {ipo.category.toUpperCase()}
              </Text>
            </View>
          </View>
          <View style={styles.rightHeader}>
            <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
              {ipo.status === "live" && (
                <LivePulse color={statusColor} size={6} />
              )}
              {ipo.status !== "live" && (
                <View
                  style={[styles.statusDot, { backgroundColor: statusColor }]}
                />
              )}
              <Text style={[styles.statusText, { color: statusColor }]}>{statusLabel}</Text>
            </View>
            <Pressable onPress={handleWatchlist} style={styles.watchBtn}>
              <Feather
                name="bookmark"
                size={18}
                color={inWatchlist ? colors.primary : colors.mutedForeground}
              />
            </Pressable>
          </View>
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        {hasLivePrice ? (
          <View style={styles.livePriceRow}>
            <View>
              <Text style={[styles.livePriceLabel, { color: colors.mutedForeground }]}>
                Live Market Price
              </Text>
              <Text style={[styles.livePrice, { color: colors.foreground }]}>
                ₹{(ipo.livePrice ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}
              </Text>
            </View>
            <View style={[
              styles.changeBadge,
              { backgroundColor: priceUp ? colors.successLight : colors.liveRedLight },
            ]}>
              <Feather
                name={priceUp ? "trending-up" : "trending-down"}
                size={12}
                color={priceUp ? colors.success : colors.liveRed}
              />
              <Text style={[
                styles.changeText,
                { color: priceUp ? colors.success : colors.liveRed },
              ]}>
                {priceUp ? "+" : ""}{(ipo.priceChange ?? 0).toFixed(2)} ({priceUp ? "+" : ""}{(ipo.priceChangePercent ?? 0).toFixed(2)}%)
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Price Band</Text>
              <Text style={[styles.statValue, { color: colors.foreground }]}>{ipo.priceRange}</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
            <View style={styles.stat}>
              <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Lot Size</Text>
              <Text style={[styles.statValue, { color: colors.foreground }]}>{ipo.lotSize}</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
            <View style={styles.stat}>
              <Text style={[styles.statLabel, { color: colors.mutedForeground }]}>Issue Size</Text>
              <Text style={[styles.statValue, { color: colors.foreground }]}>{ipo.issueSize}</Text>
            </View>
          </View>
        )}

        {(ipo.status === "live" || ipo.status === "closed") && (
          <View style={styles.subscriptionBlock}>
            <View style={styles.subRow}>
              <Text style={[styles.subLabel, { color: colors.mutedForeground }]}>
                Subscription
              </Text>
              <Text style={[styles.subValue, { color: colors.primary }]}>
                {(ipo.subscriptionTimes ?? 0).toFixed(1)}x
              </Text>
            </View>
            <View style={[styles.barBg, { backgroundColor: colors.muted }]}>
              <View
                style={[
                  styles.barFill,
                  {
                    width: `${barWidth * 100}%` as any,
                    backgroundColor:
                      (ipo.subscriptionTimes ?? 0) >= 5
                        ? colors.success
                        : (ipo.subscriptionTimes ?? 0) >= 1
                        ? colors.primary
                        : colors.warning,
                  },
                ]}
              />
            </View>
            <View style={styles.subBreakdown}>
              {[
                { label: "Retail", val: ipo.subscriptionData.retail },
                { label: "QIB", val: ipo.subscriptionData.qib },
                { label: "NII", val: ipo.subscriptionData.nii },
              ].map((item) => (
                <View key={item.label} style={styles.breakdownItem}>
                  <Text style={[styles.bdLabel, { color: colors.mutedForeground }]}>
                    {item.label}
                  </Text>
                  <Text style={[styles.bdValue, { color: colors.foreground }]}>
                    {item.val > 0 ? `${item.val.toFixed(1)}x` : "—"}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <View style={styles.footer}>
          <View style={styles.dateBlock}>
            <Feather name="calendar" size={12} color={colors.mutedForeground} />
            <Text style={[styles.dateText, { color: colors.mutedForeground }]}>
              {ipo.status === "upcoming"
                ? `Opens ${ipo.openDate}`
                : ipo.status === "live"
                ? `Closes ${ipo.closeDate}`
                : `Listed ${ipo.listingDate}`}
            </Text>
          </View>
          {(ipo.gmp ?? 0) !== 0 && !hasLivePrice && (
            <View
              style={[
                styles.gmpBadge,
                {
                  backgroundColor: gmpPositive ? colors.successLight : colors.liveRedLight,
                },
              ]}
            >
              <Feather
                name={gmpPositive ? "trending-up" : "trending-down"}
                size={11}
                color={gmpPositive ? colors.success : colors.liveRed}
              />
              <Text
                style={[
                  styles.gmpText,
                  { color: gmpPositive ? colors.success : colors.liveRed },
                ]}
              >
                GMP {gmpPositive ? "+" : ""}
                {ipo.gmp} ({gmpPositive ? "+" : ""}
                {ipo.gmpPercent}%)
              </Text>
            </View>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 16,
    marginBottom: 12,
    borderRadius: 16,
    padding: 16,
    ...Platform.select({
      ios: {
        shadowColor: "#000000",
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.35,
        shadowRadius: 12,
      },
      android: { elevation: 6 },
      web: { boxShadow: "0 4px 16px rgba(0,0,0,0.40)" },
    }),
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  logoRow: { flexDirection: "row", alignItems: "center", flex: 1 },
  logo: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    marginRight: 10,
  },
  logoText: { fontSize: 18, fontFamily: "Inter_700Bold" },
  nameBlock: { flex: 1 },
  name: { fontSize: 15, fontFamily: "Inter_600SemiBold", marginBottom: 2 },
  industry: { fontSize: 12, fontFamily: "Inter_400Regular" },
  rightHeader: { alignItems: "flex-end", gap: 8 },
  statusBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 20,
    gap: 4,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 10, fontFamily: "Inter_700Bold", letterSpacing: 0.5 },
  watchBtn: { padding: 2 },
  divider: { height: 1, marginBottom: 12 },
  livePriceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  livePriceLabel: { fontSize: 11, fontFamily: "Inter_400Regular", marginBottom: 2 },
  livePrice: { fontSize: 20, fontFamily: "Inter_700Bold" },
  changeBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
  },
  changeText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  statsRow: { flexDirection: "row", marginBottom: 12 },
  stat: { flex: 1, alignItems: "center" },
  statLabel: { fontSize: 11, fontFamily: "Inter_400Regular", marginBottom: 3 },
  statValue: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  statDivider: { width: 1, marginHorizontal: 4 },
  subscriptionBlock: { marginBottom: 10 },
  subRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6 },
  subLabel: { fontSize: 12, fontFamily: "Inter_400Regular" },
  subValue: { fontSize: 13, fontFamily: "Inter_700Bold" },
  barBg: { height: 5, borderRadius: 3, marginBottom: 8 },
  barFill: { height: 5, borderRadius: 3 },
  subBreakdown: { flexDirection: "row", justifyContent: "space-around" },
  breakdownItem: { alignItems: "center" },
  bdLabel: { fontSize: 10, fontFamily: "Inter_400Regular", marginBottom: 2 },
  bdValue: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  dateBlock: { flexDirection: "row", alignItems: "center", gap: 4 },
  dateText: { fontSize: 11, fontFamily: "Inter_400Regular" },
  gmpBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 20,
    gap: 3,
  },
  gmpText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
});
