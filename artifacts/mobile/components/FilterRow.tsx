import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, View, ViewStyle } from "react-native";
import { useColors } from "@/hooks/useColors";
import { LivePulse } from "@/components/LivePulse";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  interpolateColor,
} from "react-native-reanimated";

export interface FilterDef {
  key: string;
  label: string;
  icon: string;
}

interface FilterRowProps {
  filters: FilterDef[];
  activeKey: string;
  onPress: (key: string) => void;
  liveKey?: string;
  style?: ViewStyle;
}

export function FilterRow({ filters, activeKey, onPress, liveKey, style }: FilterRowProps) {
  const colors = useColors();

  const handlePress = (key: string) => {
    Haptics.selectionAsync();
    onPress(key);
  };

  return (
    <View style={[styles.filterContainer, { backgroundColor: colors.muted }, style]}>
      {filters.map((f) => {
        const active = activeKey === f.key;
        return (
          <FilterPillButton
            key={f.key}
            filter={f}
            active={active}
            colors={colors}
            liveKey={liveKey}
            onPress={() => handlePress(f.key)}
          />
        );
      })}
    </View>
  );
}

interface FilterPillButtonProps {
  filter: FilterDef;
  active: boolean;
  colors: any;
  liveKey?: string;
  onPress: () => void;
}

function FilterPillButton({ filter, active, colors, liveKey, onPress }: FilterPillButtonProps) {
  const scale = useSharedValue(1);

  useEffect(() => {
    scale.value = withSpring(active ? 1.02 : 1, { damping: 15, stiffness: 350 });
  }, [active]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const activeColor = "#FFFFFF";
  const inactiveColor = colors.textSecondary;

  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => {
        scale.value = withTiming(0.96, { duration: 110 });
      }}
      onPressOut={() => {
        scale.value = withTiming(1, { duration: 110 });
      }}
      style={{ flex: 1 }}
    >
      {({ hovered }: any) => {
        const textColor = active ? activeColor : inactiveColor;
        const iconColor = active ? activeColor : inactiveColor;

        return (
          <Animated.View
            style={[
              styles.filterPill,
              active
                ? { backgroundColor: colors.primary }
                : { backgroundColor: "transparent", opacity: hovered ? 0.9 : 1 },
              animatedStyle,
            ]}
          >
            {liveKey && filter.key === liveKey ? (
              <LivePulse color={active ? "#FFFFFF" : colors.primary} size={5} />
            ) : (
              <Feather name={filter.icon as any} size={14} color={iconColor} />
            )}
            <Text
              style={[
                styles.filterText,
                {
                  color: textColor,
                  fontWeight: active ? "700" : "600",
                },
              ]}
            >
              {filter.label}
            </Text>
          </Animated.View>
        );
      }}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  filterContainer: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 24,
    marginHorizontal: 16,
    height: 48,
    alignItems: "center",
  },
  filterPill: {
    flexDirection: "row",
    alignItems: "center",
    height: 40,
    borderRadius: 20,
    gap: 6,
    justifyContent: "center",
  },
  filterText: {
    fontSize: 13,
  },
});
