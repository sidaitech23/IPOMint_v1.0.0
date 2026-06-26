import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useDrawer } from "@/context/DrawerContext";

const ipoMintLogo = require("@/assets/images/ipo-mint-logo.png");

interface AppHeaderProps {
  screenTitle?: string;
  rightSlot?: React.ReactNode;
  filterSlot?: React.ReactNode;
}

export function AppHeader({ screenTitle, rightSlot, filterSlot }: AppHeaderProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isOpen, openDrawer } = useDrawer();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: colors.card,
          paddingTop: topPad + 12,
          paddingBottom: filterSlot ? 0 : 14,
          borderBottomColor: colors.border,
        },
      ]}
    >
      <View style={styles.brandRow}>
        <View style={styles.brandLeft}>
          {!isOpen && (
            <Pressable
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openDrawer(); }}
              style={[styles.iconBtn, { backgroundColor: colors.muted }]}
            >
              <Feather name="menu" size={19} color={colors.foreground} />
            </Pressable>
          )}
          <View>
            <Image source={ipoMintLogo} style={styles.wordmarkImg} resizeMode="contain" />
            {screenTitle ? (
              <Text style={[styles.screenLabel, { color: colors.mutedForeground }]}>{screenTitle}</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.actions}>
          {rightSlot}
          <Pressable
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push("/watchlist-page"); }}
            style={[styles.iconBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name="bookmark" size={19} color={colors.foreground} />
          </Pressable>
          <Pressable
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push("/(tabs)/news"); }}
            style={[styles.iconBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name="bell" size={19} color={colors.foreground} />
          </Pressable>
        </View>
      </View>

      {filterSlot && (
        <View style={styles.filterSlotWrap}>
          {filterSlot}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 3 },
      web: { boxShadow: "0 4px 10px rgba(26,26,46,0.06)" },
    }),
    zIndex: 10,
  },
  brandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  wordmarkImg: { height: 22, width: 118 },
  screenLabel: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 1 },
  actions: { flexDirection: "row", gap: 8 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  filterSlotWrap: { paddingTop: 12, paddingBottom: 12 },
});
