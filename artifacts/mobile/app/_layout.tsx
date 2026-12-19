import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
  useFonts,
} from "@expo-google-fonts/inter";
import { setBaseUrl } from "@workspace/api-client-react";
import { apiFetch } from "@/lib/apiFetch";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import React, { useCallback, useEffect, useState } from "react";
import { View, Text } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AppSplash } from "@/components/AppSplash";
import { WatchlistProvider } from "@/context/WatchlistContext";
import { DrawerProvider } from "@/context/DrawerContext";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { SidebarDrawer } from "@/components/SidebarDrawer";

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: "" };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error: error?.message ?? "Unknown error" };
  }
  render() {
    if (this.state.hasError) {
      return (
        <View style={{
          flex: 1, backgroundColor: "#0A0F1E",
          justifyContent: "center", alignItems: "center", padding: 24
        }}>
          <Text style={{ color: "#EF4444", fontSize: 18, fontWeight: "700", marginBottom: 12 }}>
            Something went wrong
          </Text>
          <Text style={{ color: "#9CA3AF", fontSize: 13, textAlign: "center", marginBottom: 24 }}>
            {this.state.error}
          </Text>
          <Text style={{ color: "#6B7280", fontSize: 11, textAlign: "center" }}>
            API URL: {process.env.EXPO_PUBLIC_API_URL}
          </Text>
        </View>
      );
    }
    return this.props.children;
  }
}

import { getApiBaseUrl } from "@/lib/apiFetch";

const apiUrl = getApiBaseUrl();
setBaseUrl(apiUrl);

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 3 * 60 * 1000,
      refetchInterval: 5 * 60 * 1000,
    },
  },
});

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (isLoading) return;
    const inAuthGroup = (segments[0] as string) === "login";
    if (!isAuthenticated && !inAuthGroup) {
      router.replace("/login" as never);
    } else if (isAuthenticated && inAuthGroup) {
      router.replace("/(tabs)");
    }
  }, [isAuthenticated, isLoading, segments]);

  return <>{children}</>;
}

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="watchlist-page" options={{ headerShown: false }} />
      <Stack.Screen name="ipo/[id]" options={{ headerShown: false, animation: "slide_from_right" }} />
      <Stack.Screen name="support/[page]" options={{ headerShown: true, animation: "slide_from_right" }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  const [splashDone, setSplashDone] = useState(false);
  const [appReady, setAppReady] = useState(false);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
      setAppReady(true);
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    apiFetch("/api/ipos/health")
      .then(async (res) => {
        const data = await res.json();
        const status = data.status ?? (res.ok ? "ok" : "unknown");
        console.log(`✅ API connected: ${status} (${data.dbIpoCount ?? 0} IPOs in DB)`);
      })
      .catch(err => console.error("❌ API failed:", err.message));
  }, []);

  const handleSplashDone = useCallback(() => setSplashDone(true), []);

  if (!appReady) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <WatchlistProvider>
              <DrawerProvider>
                <GestureHandlerRootView style={{ flex: 1 }}>
                  <KeyboardProvider>
                    <AuthGuard>
                      <RootLayoutNav />
                      <SidebarDrawer />
                      {!splashDone && <AppSplash onDone={handleSplashDone} />}
                    </AuthGuard>
                  </KeyboardProvider>
                </GestureHandlerRootView>
              </DrawerProvider>
            </WatchlistProvider>
          </AuthProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
