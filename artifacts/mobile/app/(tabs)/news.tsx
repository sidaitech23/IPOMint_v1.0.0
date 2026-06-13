import { useListNews } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useRef, useState } from "react";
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
import type { NewsItem } from "@workspace/api-client-react";

const CATEGORIES = ["All", "IPO Update", "GMP Alert", "Buyback", "Regulatory", "Analysis", "Market"];

export default function NewsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [selectedCat, setSelectedCat] = useState("All");
  const [alertsEnabled, setAlertsEnabled] = useState(true);
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const { data: news = [], isLoading, refetch } = useListNews();

  const filtered = selectedCat === "All" ? news : news.filter((n) => n.category === selectedCat);
  const alertCount = news.filter((n) => n.isAlert).length;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.card, paddingTop: topPad + 12 }]}>
        <View style={styles.headerRow}>
          <View>
            <Text style={[styles.title, { color: colors.foreground }]}>News & Alerts</Text>
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
              {isLoading ? "Loading…" : `${alertCount} new alerts today`}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setAlertsEnabled(!alertsEnabled);
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            }}
            style={[
              styles.alertToggle,
              { backgroundColor: alertsEnabled ? colors.secondary : colors.muted },
            ]}
          >
            <Feather
              name={alertsEnabled ? "bell" : "bell-off"}
              size={16}
              color={alertsEnabled ? colors.primary : colors.mutedForeground}
            />
            <Text
              style={[
                styles.alertToggleText,
                { color: alertsEnabled ? colors.primary : colors.mutedForeground },
              ]}
            >
              Alerts {alertsEnabled ? "On" : "Off"}
            </Text>
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catScroll}
        >
          {CATEGORIES.map((cat) => (
            <Pressable
              key={cat}
              onPress={() => { setSelectedCat(cat); Haptics.selectionAsync(); }}
              style={[
                styles.catChip,
                selectedCat === cat
                  ? { backgroundColor: colors.primary }
                  : { backgroundColor: colors.muted },
              ]}
            >
              <Text
                style={[
                  styles.catChipText,
                  { color: selectedCat === cat ? colors.primaryForeground : colors.mutedForeground },
                ]}
              >
                {cat}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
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
              Loading news…
            </Text>
          </View>
        ) : (
          filtered.map((item, i) => <NewsCard key={item.id} item={item} index={i} colors={colors} />)
        )}
      </ScrollView>
    </View>
  );
}

function NewsCard({ item, index, colors }: { item: NewsItem; index: number; colors: any }) {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(20)).current;

  React.useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, { toValue: 1, duration: 400, delay: index * 60, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 400, delay: index * 60, useNativeDriver: true }),
    ]).start();
  }, []);

  const catColor =
    item.category === "GMP Alert" ? colors.success
    : item.category === "IPO Update" ? colors.primary
    : item.category === "Buyback" ? colors.warning
    : item.category === "Regulatory" ? colors.liveRed
    : colors.mutedForeground;

  const catBg =
    item.category === "GMP Alert" ? colors.successLight
    : item.category === "IPO Update" ? colors.secondary
    : item.category === "Buyback" ? colors.warningLight
    : item.category === "Regulatory" ? colors.liveRedLight
    : colors.muted;

  return (
    <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
      <Pressable style={[styles.newsCard, { backgroundColor: colors.card }]}>
        {item.isAlert && <View style={[styles.alertStripe, { backgroundColor: colors.primary }]} />}
        <View style={styles.newsContent}>
          <View style={styles.newsTop}>
            <View style={[styles.catBadge, { backgroundColor: catBg }]}>
              <Text style={[styles.catBadgeText, { color: catColor }]}>{item.category}</Text>
            </View>
            {item.isAlert && (
              <View style={[styles.alertBadge, { backgroundColor: colors.secondary }]}>
                <Feather name="bell" size={10} color={colors.primary} />
                <Text style={[styles.alertBadgeText, { color: colors.primary }]}>Alert</Text>
              </View>
            )}
            <Text style={[styles.newsTime, { color: colors.mutedForeground }]}>{item.time}</Text>
          </View>
          <Text style={[styles.newsTitle, { color: colors.foreground }]}>{item.title}</Text>
          <Text style={[styles.newsSummary, { color: colors.mutedForeground }]} numberOfLines={2}>
            {item.summary}
          </Text>
          <View style={styles.newsFooter}>
            <View style={[styles.sourceLogoBox, { backgroundColor: item.logoColor + "20" }]}>
              <Text style={[styles.sourceLogoText, { color: item.logoColor }]}>{item.logoInitial}</Text>
            </View>
            <Text style={[styles.sourceText, { color: colors.mutedForeground }]}>{item.source}</Text>
            <Feather name="arrow-right" size={14} color={colors.mutedForeground} style={styles.arrow} />
          </View>
        </View>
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
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 14,
  },
  title: { fontSize: 22, fontFamily: "Inter_700Bold", marginBottom: 2 },
  subtitle: { fontSize: 13, fontFamily: "Inter_400Regular" },
  alertToggle: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 6,
  },
  alertToggleText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  catScroll: { paddingHorizontal: 16, gap: 8 },
  catChip: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20 },
  catChipText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  content: { padding: 16, gap: 12 },
  loadingState: { alignItems: "center", paddingTop: 60, gap: 14 },
  loadingText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  newsCard: {
    borderRadius: 16,
    overflow: "hidden",
    flexDirection: "row",
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 2 },
      web: { boxShadow: "0 2px 10px rgba(26,26,46,0.06)" },
    }),
  },
  alertStripe: { width: 4 },
  newsContent: { flex: 1, padding: 14 },
  newsTop: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8 },
  catBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  catBadgeText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  alertBadge: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 20,
    gap: 3,
  },
  alertBadgeText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  newsTime: { fontSize: 11, fontFamily: "Inter_400Regular", marginLeft: "auto" },
  newsTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", lineHeight: 20, marginBottom: 6 },
  newsSummary: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17, marginBottom: 10 },
  newsFooter: { flexDirection: "row", alignItems: "center", gap: 6 },
  sourceLogoBox: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  sourceLogoText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  sourceText: { fontSize: 11, fontFamily: "Inter_400Regular" },
  arrow: { marginLeft: "auto" },
});
