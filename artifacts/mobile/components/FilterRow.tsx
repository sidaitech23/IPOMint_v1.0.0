import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React from "react";
import { Pressable, StyleSheet, Text, View, ViewStyle } from "react-native";
import { useColors } from "@/hooks/useColors";
import { LivePulse } from "@/components/LivePulse";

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
    <View style={[styles.filterRow, style]}>
      {filters.map((f) => {
        const active = activeKey === f.key;
        return (
          <Pressable
            key={f.key}
            onPress={() => handlePress(f.key)}
            style={[
              styles.filterPill,
              active
                ? { backgroundColor: colors.primary, borderColor: colors.primary }
                : { backgroundColor: colors.muted, borderColor: colors.border },
            ]}
          >
            {liveKey && f.key === liveKey && active ? (
              <LivePulse color="#fff" size={6} />
            ) : (
              <Feather name={f.icon as any} size={13} color={active ? "#fff" : colors.mutedForeground} />
            )}
            <Text
              style={[
                styles.filterText,
                {
                  color: active ? "#fff" : colors.mutedForeground,
                  fontFamily: active ? "Inter_600SemiBold" : "Inter_500Medium",
                },
              ]}
            >
              {f.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
  },
  filterPill: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1.5,
    gap: 5,
    flex: 1,
    justifyContent: "center",
  },
  filterText: { fontSize: 12 },
});
