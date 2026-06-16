import { useListNews } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import React, { useRef } from "react";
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
import { AppHeader } from "@/components/AppHeader";

export default function NewsScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { data: news = [], isLoading } = useListNews();

  const ipoNews = news.filter((n) => n.category === "IPO Update");

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <AppHeader />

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
        ) : ipoNews.length === 0 ? (
          <View style={styles.emptyState}>
            <Feather name="file-text" size={40} color={colors.mutedForeground} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              No IPO news available right now
            </Text>
          </View>
        ) : (
          ipoNews.map((item, i) => <NewsCard key={item.id} item={item} index={i} colors={colors} />)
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

  return (
    <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
      <Pressable style={[styles.newsCard, { backgroundColor: colors.card }]}>
        {item.isAlert && <View style={[styles.alertStripe, { backgroundColor: colors.primary }]} />}
        <View style={styles.newsContent}>
          <View style={styles.newsTop}>
            <View style={[styles.catBadge, { backgroundColor: colors.secondary }]}>
              <Text style={[styles.catBadgeText, { color: colors.primary }]}>IPO Update</Text>
            </View>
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
  content: { padding: 16, gap: 12 },
  loadingState: { alignItems: "center", paddingTop: 60, gap: 14 },
  loadingText: { fontSize: 14, fontFamily: "Inter_400Regular" },
  emptyState: { alignItems: "center", paddingTop: 80, gap: 14 },
  emptyText: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center" },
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
  newsTime: { fontSize: 11, fontFamily: "Inter_400Regular", marginLeft: "auto" },
  newsTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", lineHeight: 20, marginBottom: 6 },
  newsSummary: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 17, marginBottom: 10 },
  newsFooter: { flexDirection: "row", alignItems: "center", gap: 6 },
  sourceLogoBox: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  sourceLogoText: { fontSize: 11, fontFamily: "Inter_700Bold" },
  sourceText: { fontSize: 11, fontFamily: "Inter_400Regular" },
  arrow: { marginLeft: "auto" },
});
