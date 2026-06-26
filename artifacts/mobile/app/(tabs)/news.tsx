import { useListNews, getListNewsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { useFocusEffect } from "expo-router";
import React, { useCallback, useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Animated,
  Linking,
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
import type { NewsItem } from "@workspace/api-client-react";
import { AppHeader } from "@/components/AppHeader";

async function openArticle(url: string): Promise<void> {
  if (!url) return;
  try {
    await WebBrowser.openBrowserAsync(url, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.FORM_SHEET,
    });
  } catch {
    try { await Linking.openURL(url); } catch {}
  }
}

export default function NewsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { data: news = [], isLoading, refetch, isRefetching } = useListNews();

  // Refetch whenever the News tab gains focus
  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  // Auto-refresh every 5 minutes (matches server cache TTL)
  useEffect(() => {
    const interval = setInterval(() => { refetch(); }, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [refetch]);

  const onRefresh = useCallback(async () => {
    const domain = process.env.EXPO_PUBLIC_DOMAIN;
    const base = domain ? `https://${domain}` : "";
    try { await fetch(`${base}/api/news?refresh=true`); } catch {}
    await queryClient.invalidateQueries({ queryKey: getListNewsQueryKey() });
    refetch();
  }, [refetch, queryClient]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 80 }]}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {isLoading ? (
          <View style={styles.loadingState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>Loading live IPO news…</Text>
          </View>
        ) : news.length === 0 ? (
          <View style={styles.emptyState}>
            <Feather name="file-text" size={40} color={colors.mutedForeground} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>No IPO news available</Text>
            <Pressable onPress={onRefresh} style={[styles.retryBtn, { backgroundColor: colors.secondary }]}>
              <Feather name="refresh-cw" size={14} color={colors.primary} />
              <Text style={[styles.retryText, { color: colors.primary }]}>Try again</Text>
            </Pressable>
          </View>
        ) : (
          news.map((item, i) => <NewsCard key={item.id} item={item} index={i} colors={colors} />)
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
      Animated.timing(fadeAnim, { toValue: 1, duration: 380, delay: index * 55, useNativeDriver: true }),
      Animated.timing(slideAnim, { toValue: 0, duration: 380, delay: index * 55, useNativeDriver: true }),
    ]).start();
  }, []);

  const catColors: Record<string, string> = {
    "GMP Alert":   colors.warning,
    "Allotment":   colors.success,
    "Listing":     colors.primary,
    "Subscription": "#8B5CF6",
    "DRHP / SEBI": "#0EA5E9",
    "Buyback":     "#F59E0B",
    "Analysis":    "#6B7280",
    "IPO Update":  colors.primary,
  };
  const catColor = catColors[item.category] ?? colors.primary;
  const hasImage = Boolean(item.imageUrl);

  return (
    <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
      <Pressable
        onPress={() => openArticle(item.link)}
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: colors.card, opacity: pressed ? 0.92 : 1 },
        ]}
      >
        {/* Thumbnail or coloured left stripe */}
        {hasImage ? (
          <Image
            source={{ uri: item.imageUrl }}
            style={styles.thumbnail}
            contentFit="cover"
            transition={200}
          />
        ) : (
          <View style={[styles.logoBox, { backgroundColor: item.logoColor + "18", borderColor: item.logoColor + "40" }]}>
            <Text style={[styles.logoText, { color: item.logoColor }]}>{item.logoInitial}</Text>
          </View>
        )}

        {/* Content */}
        <View style={styles.content2}>
          {/* Row 1: category badge + time */}
          <View style={styles.topRow}>
            <View style={[styles.catBadge, { backgroundColor: catColor + "18" }]}>
              <Text style={[styles.catBadgeText, { color: catColor }]}>{item.category}</Text>
            </View>
            <Text style={[styles.timeText, { color: colors.mutedForeground }]}>{item.time}</Text>
          </View>

          {/* Row 2: headline */}
          <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={2}>
            {item.title}
          </Text>

          {/* Row 3: source + read more */}
          <View style={styles.footer}>
            <View style={[styles.sourceLogoBox, { backgroundColor: item.logoColor + "20" }]}>
              <Text style={[styles.sourceLogoText, { color: item.logoColor }]}>{item.logoInitial}</Text>
            </View>
            <Text style={[styles.sourceText, { color: colors.mutedForeground }]} numberOfLines={1}>
              {item.source}
            </Text>
            <View style={[styles.readMore, { backgroundColor: colors.secondary }]}>
              <Text style={[styles.readMoreText, { color: colors.primary }]}>Read</Text>
              <Feather name="arrow-right" size={10} color={colors.primary} />
            </View>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 10 },
  loadingState: { alignItems: "center", paddingTop: 60, gap: 14 },
  loadingText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  emptyState: { alignItems: "center", paddingTop: 80, gap: 14 },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center" },
  retryBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, marginTop: 4 },
  retryText: { fontSize: 13, fontFamily: "Inter_500Medium" },

  card: {
    borderRadius: 16,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "stretch",
    ...Platform.select({
      ios:     { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 2 },
      web:     { boxShadow: "0 2px 10px rgba(26,26,46,0.06)" },
    }),
  },

  thumbnail: { width: 90, height: 90 },

  logoBox: {
    width: 56,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
  },
  logoText: { fontSize: 20, fontFamily: "Inter_700Bold" },

  content2: { flex: 1, padding: 12, gap: 6 },

  topRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  catBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
  catBadgeText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  timeText: { fontSize: 10, fontFamily: "Inter_400Regular", marginLeft: "auto" },

  title: { fontSize: 13, fontFamily: "Inter_600SemiBold", lineHeight: 18 },

  footer: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 },
  sourceLogoBox: { width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  sourceLogoText: { fontSize: 9, fontFamily: "Inter_700Bold" },
  sourceText: { fontSize: 11, fontFamily: "Inter_400Regular", flex: 1 },
  readMore: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  readMoreText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
});
