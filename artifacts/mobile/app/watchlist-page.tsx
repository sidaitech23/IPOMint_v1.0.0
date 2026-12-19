import { useListIpos } from "@workspace/api-client-react";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React from "react";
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
import { useWatchlist } from "@/context/WatchlistContext";
import { IPOCard } from "@/components/IPOCard";

export default function WatchlistPageScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { watchlist } = useWatchlist();
  const { data: allIpos = [], isLoading, refetch, isRefetching } = useListIpos();

  const watchlisted = allIpos.filter((ipo) => watchlist.includes(ipo.id));
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.card,
            paddingTop: topPad + 14,
            borderBottomColor: colors.border,
          },
        ]}
      >
        <View style={styles.headerRow}>
          {/* Back button */}
          <Pressable
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.back(); }}
            style={[styles.backBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name="arrow-left" size={20} color={colors.foreground} />
          </Pressable>

          {/* Title */}
          <View style={styles.titleBlock}>
            <Text style={[styles.title, { color: colors.foreground }]}>Watchlist</Text>
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
              {watchlist.length === 0
                ? "No IPOs bookmarked yet"
                : `${watchlisted.length} IPO${watchlisted.length !== 1 ? "s" : ""} tracked`}
            </Text>
          </View>

          {/* Count chip */}
          {watchlisted.length > 0 && (
            <View style={[styles.countChip, { backgroundColor: colors.successLight }]}>
              <Feather name="bookmark" size={12} color={colors.success} />
              <Text style={[styles.countText, { color: colors.success }]}>
                {watchlisted.length}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* List */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={() => { refetch(); }}
            tintColor={colors.primary}
          />
        }
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Platform.OS === "web" ? 100 : insets.bottom + 40 },
        ]}
      >
        {isLoading ? (
          <View style={styles.centeredState}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.stateText, { color: colors.mutedForeground }]}>Loading…</Text>
          </View>
        ) : watchlisted.length === 0 ? (
          <View style={styles.centeredState}>
            <View style={[styles.emptyIconWrap, { backgroundColor: colors.successLight }]}>
              <Feather name="bookmark" size={36} color={colors.success} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              Nothing bookmarked yet
            </Text>
            <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
              Tap the bookmark icon on any IPO card to add it here
            </Text>
            <Pressable
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.back(); }}
              style={[styles.browseBtn, { backgroundColor: colors.primary }]}
            >
              <Feather name="arrow-left" size={15} color="#FFF" />
              <Text style={styles.browseBtnText}>Browse IPOs</Text>
            </Pressable>
          </View>
        ) : (
          watchlisted.map((ipo, i) => (
            <IPOCard key={`${ipo.id}-${i}`} ipo={ipo as any} index={i} />
          ))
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
    paddingBottom: 16,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 3 },
      web: { boxShadow: "0 4px 10px rgba(26,26,46,0.06)" },
    }),
    zIndex: 10,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  titleBlock: { flex: 1 },
  title: { fontSize: 20, fontFamily: "Inter_800ExtraBold", letterSpacing: -0.3 },
  subtitle: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  countChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  countText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  listContent: { paddingTop: 16 },
  centeredState: {
    alignItems: "center",
    paddingTop: 80,
    gap: 14,
    paddingHorizontal: 32,
  },
  emptyIconWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 18, fontFamily: "Inter_700Bold" },
  stateText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    lineHeight: 20,
  },
  browseBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 24,
    marginTop: 8,
  },
  browseBtnText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#FFF" },
});
