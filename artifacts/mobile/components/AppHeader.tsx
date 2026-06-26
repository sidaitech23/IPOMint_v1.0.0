import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { GradientMintText } from "@/components/GradientMintText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useDrawer } from "@/context/DrawerContext";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");

interface AppHeaderProps {
  screenTitle?: string;
  rightSlot?: React.ReactNode;
}

export function AppHeader({ screenTitle, rightSlot }: AppHeaderProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isOpen, openDrawer } = useDrawer();
  const topPad = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View
      style={[
        styles.header,
        { backgroundColor: colors.card, paddingTop: topPad + 12, borderBottomColor: colors.border },
      ]}
    >
      <View style={styles.brandRow}>
        {/* Logo + wordmark — same style as Mainboard */}
        <View style={styles.brandLeft}>
          {!isOpen && (
            <Pressable
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openDrawer(); }}
              style={[styles.iconBtn, { backgroundColor: colors.muted }]}
            >
              <Feather name="menu" size={19} color={colors.foreground} />
            </Pressable>
          )}
          <View style={styles.logoBox}>
            <Image source={mLogoImage} style={styles.logoImg} resizeMode="contain" />
          </View>
          <View>
            <View style={styles.wordmarkRow}>
              <Text style={[styles.wordmarkIPO, { color: colors.foreground }]}>IPO </Text>
              <GradientMintText fontSize={22} letterSpacing={-0.3} />
            </View>
            {screenTitle ? (
              <Text style={[styles.screenLabel, { color: colors.mutedForeground }]}>{screenTitle}</Text>
            ) : null}
          </View>
        </View>

        {/* Action slot + bookmark + bell */}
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
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    borderBottomWidth: 1,
    paddingHorizontal: 16,
    paddingBottom: 14,
    ...Platform.select({
      ios: { shadowColor: "#1A1A2E", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 3 },
      web: { boxShadow: "0 4px 10px rgba(26,26,46,0.06)" },
    }),
    zIndex: 10,
  },
  brandRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brandLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    overflow: "hidden",
  },
  logoImg: { width: 48, height: 48 },
  wordmarkRow: { flexDirection: "row", alignItems: "center" },
  wordmarkIPO: { fontSize: 22, fontFamily: "Inter_800ExtraBold", letterSpacing: -0.3 },
  screenLabel: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 1 },
  actions: { flexDirection: "row", gap: 8 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
});
