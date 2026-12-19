import React from "react";
import { View, Text, StyleSheet, Pressable, Platform } from "react-native";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import Reanimated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  FadeInDown,
} from "react-native-reanimated";
import type { Ipo } from "@workspace/api-client-react";
import { CompanyLogo } from "@/components/CompanyLogo";

interface NotificationCardProps {
  ipo: Ipo;
  index: number;
  colors: any;
  onPress: () => void;
}

export function NotificationCard({ ipo, index, colors, onPress }: NotificationCardProps) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    scale.value = withSpring(0.98, { damping: 15, stiffness: 350 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 15, stiffness: 350 });
  };

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  const isLive = ipo.status === "live";

  return (
    <Reanimated.View entering={FadeInDown.duration(280).delay(Math.min(index * 40, 200))}>
      <Reanimated.View style={[styles.wrapper, animatedStyle]}>
        <Pressable
          onPress={handlePress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
        style={[
          styles.card,
          {
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
        ]}
      >
        {/* Left Company Logo / Icon */}
        <View style={styles.logoCol}>
          <CompanyLogo
            logo={(ipo as any).logo}
            symbol={(ipo as any).symbol || ipo.ticker}
            name={ipo.name}
            size={40}
            imageSize={30}
          />
          {isLive && (
            <View style={[styles.livePulseDot, { backgroundColor: colors.primary }]} />
          )}
        </View>

        {/* Center Details */}
        <View style={styles.contentCol}>
          <View style={styles.headerLine}>
            <Text style={[styles.title, { color: colors.foreground }]} numberOfLines={1}>
              {ipo.name}
            </Text>
            <View style={[styles.chip, { backgroundColor: isLive ? colors.primarySoft || "#E6FDF5" : colors.muted }]}>
              <Text style={[styles.chipText, { color: isLive ? colors.primary : colors.textSecondary }]}>
                {isLive ? "LIVE NOW" : "ALERT"}
              </Text>
            </View>
          </View>

          <Text style={[styles.subtext, { color: colors.mutedForeground }]} numberOfLines={2}>
            Subscription is open · Closes {ipo.closeDate}
          </Text>

          <View style={styles.footerRow}>
            <View style={styles.timeTag}>
              <Feather name="clock" size={11} color={colors.mutedForeground} />
              <Text style={[styles.timeText, { color: colors.mutedForeground }]}>Today</Text>
            </View>
            <Text style={[styles.actionLink, { color: colors.primary }]}>View Details &gt;</Text>
          </View>
        </View>

        {/* Right Arrow */}
        <View style={[styles.arrowBox, { backgroundColor: colors.muted }]}>
          <Feather name="chevron-right" size={15} color={colors.foreground} />
        </View>
      </Pressable>
    </Reanimated.View>
  </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 10,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
    ...Platform.select({
      ios: { shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 6 },
      android: { elevation: 1 },
      web: { boxShadow: "0 2px 8px rgba(0,0,0,0.04)" },
    }),
  },
  logoCol: {
    position: "relative",
  },
  livePulseDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  contentCol: {
    flex: 1,
    gap: 3,
  },
  headerLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  title: {
    fontSize: 14,
    fontWeight: "700",
    flex: 1,
  },
  chip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  chipText: {
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  subtext: {
    fontSize: 12,
    lineHeight: 16,
  },
  footerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  timeTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  timeText: {
    fontSize: 11,
    fontWeight: "500",
  },
  actionLink: {
    fontSize: 11,
    fontWeight: "700",
  },
  arrowBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
