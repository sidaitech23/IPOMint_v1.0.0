import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { apiFetch } from "@/lib/apiFetch";

interface WatchlistContextType {
  watchlist: string[];
  addToWatchlist: (id: string, companyName?: string) => void;
  removeFromWatchlist: (id: string, companyName?: string) => void;
  isInWatchlist: (id: string) => boolean;
  toggleWatchlist: (id: string, companyName?: string) => void;
  initFromServer: (getToken: () => Promise<string>) => Promise<void>;
  clearWatchlist: () => void;
}

const WatchlistContext = createContext<WatchlistContextType>({
  watchlist: [],
  addToWatchlist: () => {},
  removeFromWatchlist: () => {},
  isInWatchlist: () => false,
  toggleWatchlist: () => {},
  initFromServer: async () => {},
  clearWatchlist: () => {},
});

interface WatchlistToastState {
  visible: boolean;
  action: "add" | "remove";
  companyName?: string;
  totalCount: number;
}

function WatchlistToast({
  state,
  onDismiss,
}: {
  state: WatchlistToastState;
  onDismiss: () => void;
}) {
  const insets = useSafeAreaInsets();
  const ty = useSharedValue(-50);
  const scale = useSharedValue(0.9);
  const op = useSharedValue(0);

  useEffect(() => {
    if (state.visible) {
      ty.value = withSpring(0, { damping: 16, stiffness: 240 });
      scale.value = withSpring(1, { damping: 16, stiffness: 240 });
      op.value = withTiming(1, { duration: 160 });
      const timer = setTimeout(onDismiss, 2400);
      return () => clearTimeout(timer);
    } else {
      ty.value = withTiming(-30, { duration: 180 });
      scale.value = withTiming(0.92, { duration: 180 });
      op.value = withTiming(0, { duration: 160 });
    }
  }, [state.visible, onDismiss]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: ty.value }, { scale: scale.value }],
    opacity: op.value,
  }));

  const isAdd = state.action === "add";
  const topOffset = (insets?.top || 24) + (Platform.OS === "web" ? 16 : 8);

  return (
    <Animated.View
      style={[
        toastStyles.container,
        {
          top: topOffset,
          borderColor: isAdd ? "#069341" : "#CBD5E1",
        },
        animStyle,
      ]}
      pointerEvents="none"
    >
      <View
        style={[
          toastStyles.iconCircle,
          { backgroundColor: isAdd ? "#EBF8F0" : "#F1F5F9" },
        ]}
      >
        <Ionicons
          name={isAdd ? "bookmark" : "bookmark-outline"}
          size={16}
          color={isAdd ? "#069341" : "#64748B"}
        />
      </View>
      <View style={toastStyles.textColumn}>
        <Text style={toastStyles.titleText}>
          {isAdd ? "Added to Watchlist" : "Removed from Watchlist"}
        </Text>
        {state.companyName ? (
          <Text style={toastStyles.subText} numberOfLines={1}>
            {state.companyName}
          </Text>
        ) : null}
      </View>
      <View
        style={[
          toastStyles.countPill,
          { backgroundColor: isAdd ? "#ECFDF5" : "#F1F5F9" },
        ]}
      >
        <Text
          style={[
            toastStyles.countText,
            { color: isAdd ? "#059669" : "#64748B" },
          ]}
        >
          {state.totalCount} saved
        </Text>
      </View>
    </Animated.View>
  );
}

export function WatchlistProvider({ children }: { children: React.ReactNode }) {
  const [watchlist, setWatchlist] = useState<string[]>([]);
  const [toastState, setToastState] = useState<WatchlistToastState>({
    visible: false,
    action: "add",
    companyName: undefined,
    totalCount: 0,
  });
  const getTokenRef = React.useRef<(() => Promise<string>) | null>(null);

  const dismissToast = useCallback(() => {
    setToastState((prev) => ({ ...prev, visible: false }));
  }, []);

  const triggerToast = useCallback((action: "add" | "remove", totalCount: number, companyName?: string) => {
    setToastState({
      visible: true,
      action,
      companyName,
      totalCount,
    });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem("watchlist").then((val) => {
      if (val) setWatchlist(JSON.parse(val));
    });
  }, []);

  const saveLocal = useCallback((list: string[]) => {
    setWatchlist(list);
    AsyncStorage.setItem("watchlist", JSON.stringify(list));
  }, []);

  const syncToServer = useCallback(async (list: string[]) => {
    if (!getTokenRef.current) return;
    try {
      const token = await getTokenRef.current();
      if (!token) return;
      await apiFetch("/api/auth/watchlist/sync", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ipoIds: list }),
      });
    } catch {
      // best-effort sync
    }
  }, []);

  const initFromServer = useCallback(async (getToken: () => Promise<string>) => {
    getTokenRef.current = getToken;
    try {
      const token = await getToken();
      if (!token) return;
      const res = await apiFetch("/api/auth/watchlist", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ipoIds: string[] };
      if (data.ipoIds?.length > 0) {
        saveLocal(data.ipoIds);
      }
    } catch {
      // fall back to local state
    }
  }, [saveLocal]);

  const clearWatchlist = useCallback(() => {
    setWatchlist([]);
    AsyncStorage.removeItem("watchlist");
    getTokenRef.current = null;
  }, []);

  const addToWatchlist = useCallback(
    (id: string, companyName?: string) => {
      if (!watchlist.includes(id)) {
        const next = [...watchlist, id];
        saveLocal(next);
        syncToServer(next);
        triggerToast("add", next.length, companyName);
      }
    },
    [watchlist, saveLocal, syncToServer, triggerToast]
  );

  const removeFromWatchlist = useCallback(
    (id: string, companyName?: string) => {
      const next = watchlist.filter((w) => w !== id);
      saveLocal(next);
      syncToServer(next);
      triggerToast("remove", next.length, companyName);
    },
    [watchlist, saveLocal, syncToServer, triggerToast]
  );

  const isInWatchlist = useCallback((id: string) => watchlist.includes(id), [watchlist]);

  const toggleWatchlist = useCallback(
    (id: string, companyName?: string) => {
      if (watchlist.includes(id)) removeFromWatchlist(id, companyName);
      else addToWatchlist(id, companyName);
    },
    [watchlist, addToWatchlist, removeFromWatchlist]
  );

  return (
    <WatchlistContext.Provider
      value={{ watchlist, addToWatchlist, removeFromWatchlist, isInWatchlist, toggleWatchlist, initFromServer, clearWatchlist }}
    >
      {children}
      <WatchlistToast state={toastState} onDismiss={dismissToast} />
    </WatchlistContext.Provider>
  );
}

export function useWatchlist() {
  return useContext(WatchlistContext);
}

const toastStyles = StyleSheet.create({
  container: {
    position: "absolute",
    alignSelf: "center",
    zIndex: 99999,
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    borderWidth: 1.2,
    paddingVertical: 9,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 250,
    maxWidth: 330,
    ...Platform.select({
      ios: {
        shadowColor: "#0F172A",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
      },
      android: {
        elevation: 8,
      },
      web: {
        boxShadow: "0 8px 24px rgba(15,23,42,0.12)",
      },
    }),
  },
  iconCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  textColumn: {
    flex: 1,
    justifyContent: "center",
  },
  titleText: {
    fontSize: 12.5,
    fontFamily: "Inter_700Bold",
    color: "#0F172A",
    letterSpacing: -0.2,
  },
  subText: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    color: "#64748B",
    marginTop: 1,
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  countText: {
    fontSize: 10.5,
    fontFamily: "Inter_700Bold",
  },
});
