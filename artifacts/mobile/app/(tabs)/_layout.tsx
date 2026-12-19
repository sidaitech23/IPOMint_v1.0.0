import { BlurView } from "expo-blur";
import { Tabs, useRouter } from "expo-router";
import { Feather, Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { getListIposQueryKey, getListNewsQueryKey } from "@workspace/api-client-react";
import React, { useEffect, useState } from "react";
import {
  Platform,
  StyleSheet,
  View,
  Pressable,
  Dimensions,
  useColorScheme,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  Easing,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";

const { width: screenWidth } = Dimensions.get("window");

function CustomTabBar({ state, descriptors, navigation, emitter, navigateToTab, colors, insets, isDark }: any) {
  const visibleRoutes = state.routes.filter((route: any) => route.name !== "buybacks");
  const [tabWidth, setTabWidth] = useState(screenWidth / visibleRoutes.length);

  const currentRouteName = state.routes[state.index]?.name;
  const activeIndex = Math.max(0, visibleRoutes.findIndex((r: any) => r.name === currentRouteName));
  const indicatorX = useSharedValue(0);

  useEffect(() => {
    indicatorX.value = withTiming(activeIndex * tabWidth, {
      duration: 200,
      easing: Easing.out(Easing.ease),
    });
  }, [activeIndex, tabWidth]);

  const indicatorStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: indicatorX.value }],
    };
  });

  return (
    <View
      style={[
        styles.tabBarContainer,
        {
          paddingBottom: insets.bottom || 10,
          backgroundColor: isDark ? "rgba(11, 26, 46, 0.95)" : "rgba(255, 255, 255, 0.95)",
          borderTopColor: colors.border,
        },
      ]}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        setTabWidth(w / visibleRoutes.length);
      }}
    >
      {/* Active Indicator Underline */}
      <Animated.View style={[styles.indicatorWrapper, { width: tabWidth }, indicatorStyle]}>
        <View style={[styles.indicator, { backgroundColor: colors.primary }]} />
      </Animated.View>

      {visibleRoutes.map((route: any) => {
        const index = state.routes.findIndex((r: any) => r.key === route.key);
        const { options } = descriptors[route.key];
        const label = options.title !== undefined ? options.title : route.name;
        const isFocused = state.index === index;

        return (
          <TabBarButton
            key={route.key}
            route={route}
            label={label}
            isFocused={isFocused}
            navigation={navigation}
            emitter={emitter}
            navigateToTab={navigateToTab}
            colors={colors}
          />
        );
      })}
    </View>
  );
}

function TabBarButton({ route, label, isFocused, navigation, emitter, navigateToTab, colors }: any) {
  const router = useRouter();
  const scale = useSharedValue(1);
  const activeOpacity = useSharedValue(isFocused ? 1 : 0);
  const inactiveOpacity = useSharedValue(isFocused ? 0 : 1);

  useEffect(() => {
    activeOpacity.value = withTiming(isFocused ? 1 : 0, { duration: 150 });
    inactiveOpacity.value = withTiming(isFocused ? 0 : 1, { duration: 150 });
  }, [isFocused]);

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    scale.value = withTiming(0.96, { duration: 60 }, () => {
      scale.value = withTiming(1, { duration: 80 });
    });

    const event = (emitter || navigation)?.emit?.({
      type: "tabPress",
      target: route.key,
      canPreventDefault: true,
    });

    if (!isFocused && !event?.defaultPrevented) {
      if (typeof navigateToTab === "function") {
        navigateToTab(route.key);
      } else if (navigation?.navigate) {
        navigation.navigate(route.name);
      } else {
        router.navigate(route.name);
      }
    }
  };

  const handleLongPress = () => {
    (emitter || navigation)?.emit?.({
      type: "tabLongPress",
      target: route.key,
    });
  };

  const scaleStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.value }],
    };
  });

  const activeColor = colors.primary; // Premium primary green
  const inactiveColor = colors.mutedForeground;

  const animatedTextStyle = useAnimatedStyle(() => {
    return {
      color: withTiming(isFocused ? activeColor : inactiveColor, { duration: 150 }),
    };
  });

  const activeIconStyle = useAnimatedStyle(() => ({
    opacity: activeOpacity.value,
    position: "absolute",
  }));

  const inactiveIconStyle = useAnimatedStyle(() => ({
    opacity: inactiveOpacity.value,
  }));

  const renderIcon = (hovered: boolean) => {
    let activeName: any = "trending-up";
    let outlineName: any = "trending-up-outline";

    if (route.name === "index") {
      activeName = "trending-up";
      outlineName = "trending-up-outline";
    } else if (route.name === "watchlist") {
      activeName = "business";
      outlineName = "business-outline";
    } else if (route.name === "allotment") {
      activeName = "checkmark-circle";
      outlineName = "checkmark-circle-outline";
    } else if (route.name === "news") {
      activeName = "newspaper";
      outlineName = "newspaper-outline";
    }

    return (
      <View style={styles.iconContainer}>
        <Animated.View style={activeIconStyle}>
          <Ionicons name={activeName} size={22} color={activeColor} />
        </Animated.View>
        <Animated.View style={inactiveIconStyle}>
          <Ionicons name={outlineName} size={22} color={hovered ? colors.primary : inactiveColor} />
        </Animated.View>
      </View>
    );
  };

  return (
    <Pressable onPress={handlePress} onLongPress={handleLongPress} style={styles.tabButton}>
      {({ hovered }: any) => (
        <Animated.View style={[styles.tabContent, scaleStyle]}>
          {renderIcon(hovered)}
          <Animated.Text
            style={[
              styles.tabLabel,
              animatedTextStyle,
              !isFocused && hovered && { color: colors.primary },
            ]}
          >
            {label}
          </Animated.Text>
        </Animated.View>
      )}
    </Pressable>
  );
}

export default function ClassicTabLayout() {
  const colors = useColors();
  const colorScheme = useColorScheme();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const isDark = colorScheme === "dark";

  const refreshNews = () => {
    queryClient.removeQueries({ queryKey: getListNewsQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListNewsQueryKey() });
  };
  const refreshAllotment = () => {
    queryClient.removeQueries({ queryKey: getListIposQueryKey() });
    queryClient.invalidateQueries({ queryKey: getListIposQueryKey() });
  };

  return (
    <Tabs
      tabBar={(props) => (
        <CustomTabBar
          {...props}
          colors={colors}
          insets={insets}
          isDark={isDark}
        />
      )}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Mainboard",
        }}
      />
      <Tabs.Screen
        name="watchlist"
        options={{
          title: "SME",
        }}
      />
      <Tabs.Screen
        name="allotment"
        listeners={{ tabPress: refreshAllotment }}
        options={{
          title: "Allotment",
        }}
      />
      <Tabs.Screen
        name="news"
        listeners={{ tabPress: refreshNews }}
        options={{
          title: "News",
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarContainer: {
    flexDirection: "row",
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 62,
    borderTopWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 8,
  },
  indicatorWrapper: {
    position: "absolute",
    top: 0,
    height: 3,
    alignItems: "center",
  },
  indicator: {
    height: 3,
    width: 32,
    backgroundColor: "#069341",
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 10,
  },
  tabContent: {
    alignItems: "center",
    justifyContent: "center",
  },
  iconContainer: {
    height: 24,
    width: 24,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 4,
  },
  tabLabel: {
    fontSize: 10,
    fontFamily: "Inter_500Medium",
  },
});
