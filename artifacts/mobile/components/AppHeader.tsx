import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React from "react";
import { Image, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { GradientMintText } from "@/components/GradientMintText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";

const mLogoImage = require("@/assets/images/m-logo-transparent.png");

interface AppHeaderProps {
  screenTitle?: string;
  screenSubtitle?: string;
  rightSlot?: React.ReactNode;
}

export function AppHeader({ screenTitle, screenSubtitle, rightSlot }: AppHeaderProps) {
  const colors  = useColors();
  const insets  = useSafeAreaInsets();
  const router  = useRouter();
  const topPad  = Platform.OS === "web" ? 67 : insets.top;

  return (
    <View
      style={[
        styles.header,
        {
          backgroundColor: colors.card,
          paddingTop: topPad + 12,
          borderBottomColor: colors.border,
        },
      ]}
    >
      {/* Brand row */}
      <View style={styles.brandRow}>
        {/* Logo + wordmark */}
        <View style={styles.brandLeft}>
          <View style={[styles.logoBox, { backgroundColor: "#FFFFFF", borderColor: colors.border }]}>
            <Image source={mLogoImage} style={styles.logoImg} resizeMode="contain" />
          </View>
          <View>
            <View style={styles.wordmarkRow}>
              <Text style={[styles.wordmarkIPO, { color: colors.foreground }]}>IPO </Text>
              <GradientMintText fontSize={15} letterSpacing={-0.2} />
            </View>
            {screenTitle ? <Text style={[styles.screenLabel, { color: colors.mutedForeground }]}>{screenTitle}</Text> : null}
          </View>
        </View>

        {/* Action icons: [rightSlot] → bookmark → bell */}
        <View style={styles.actions}>
          {rightSlot}
          {/* Watchlist */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push("/watchlist-page");
            }}
            style={[styles.iconBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name="bookmark" size={19} color={colors.foreground} />
          </Pressable>
          {/* Bell → News */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push("/(tabs)/news");
            }}
            style={[styles.iconBtn, { backgroundColor: colors.muted }]}
          >
            <Feather name="bell" size={19} color={colors.foreground} />
          </Pressable>
        </View>
      </View>

      {/* Optional subtitle row below brand */}
      {screenSubtitle ? (
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{screenSubtitle}</Text>
      ) : null}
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
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    overflow: "hidden",
  },
  logoImg: { width: 28, height: 28 },
  wordmarkRow: { flexDirection: "row", alignItems: "baseline" },
  wordmarkIPO: { fontSize: 15, fontFamily: "Inter_700Bold", letterSpacing: -0.2 },
  wordmarkMint: { fontSize: 15, fontFamily: "Inter_800ExtraBold", letterSpacing: -0.2 },
  screenLabel: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 1 },
  actions: { flexDirection: "row", gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  subtitle: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    marginTop: 6,
  },
});
