import React, { createContext, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Linking from "expo-linking";

const API = process.env.EXPO_PUBLIC_API_URL ?? "";

export interface AuthUser {
  id:       string;
  phone:    string | null;
  email:    string | null;
  name:     string;
  photoUrl: string;
  role:     "user" | "admin";
  token:    string;
}

interface AuthContextValue {
  user:            AuthUser | null;
  isLoading:       boolean;
  isAuthenticated: boolean;
  sendOtp:         (phone: string) => Promise<{ devOtp?: string }>;
  verifyOtp:       (phone: string, otp: string) => Promise<void>;
  signInWithGoogle: () => void;
  signOut:         () => Promise<void>;
  getToken:        () => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user,      setUser]      = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore persisted session on startup
  useEffect(() => {
    AsyncStorage.getItem("auth_user").then((raw) => {
      if (raw) {
        try { setUser(JSON.parse(raw) as AuthUser); } catch { /* corrupt — ignore */ }
      }
      setIsLoading(false);
    });
  }, []);

  // Handle deep-link return from Google OAuth backend callback
  useEffect(() => {
    const handleUrl = async (event: { url: string }) => {
      const { url } = event;
      if (!url.includes("ipomint://auth")) return;
      const parsed = Linking.parse(url);
      const params = parsed.queryParams as Record<string, string> | null ?? {};

      if (params["error"]) {
        console.error("Google auth error:", params["error"]);
        return;
      }
      if (params["token"]) {
        const authUser: AuthUser = {
          id:       "google_user",
          phone:    null,
          email:    decodeURIComponent(params["email"]    ?? ""),
          name:     decodeURIComponent(params["name"]     ?? ""),
          photoUrl: decodeURIComponent(params["photo"]    ?? ""),
          role:     "user",
          token:    params["token"],
        };
        setUser(authUser);
        await AsyncStorage.setItem("auth_user", JSON.stringify(authUser));
      }
    };

    const sub = Linking.addEventListener("url", handleUrl);

    // Check if app was launched from a deep link
    Linking.getInitialURL().then((url) => {
      if (url) handleUrl({ url });
    });

    return () => sub.remove();
  }, []);

  async function sendOtp(phone: string): Promise<{ devOtp?: string }> {
    const cleaned = phone.replace(/\D/g, "");
    if (cleaned.length !== 10) throw new Error("Enter a valid 10-digit number");

    const res  = await fetch(`${API}/api/auth/send-otp`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ phone: cleaned }),
    });
    const data = await res.json() as { error?: string; devOtp?: string };
    if (!res.ok) throw new Error(data.error ?? "Failed to send OTP");
    return { devOtp: data.devOtp };
  }

  async function verifyOtp(phone: string, otp: string): Promise<void> {
    const cleaned = phone.replace(/\D/g, "");
    const res  = await fetch(`${API}/api/auth/verify-otp`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ phone: cleaned, otp }),
    });
    const data = await res.json() as {
      error?: string;
      token?: string;
      user?: { id: string; phone: string; name: string; photoUrl: string; role: string };
    };
    if (!res.ok) throw new Error(data.error ?? "OTP verification failed");

    const authUser: AuthUser = {
      id:       data.user!.id,
      phone:    data.user!.phone,
      email:    null,
      name:     data.user!.name     ?? "",
      photoUrl: data.user!.photoUrl ?? "",
      role:     (data.user!.role as "user" | "admin") ?? "user",
      token:    data.token!,
    };
    setUser(authUser);
    await AsyncStorage.setItem("auth_user", JSON.stringify(authUser));
  }

  function signInWithGoogle(): void {
    // Opens backend Google OAuth — after auth it redirects to ipomint://auth?token=...
    // The Linking listener above handles the deep-link return.
    Linking.openURL(`${API}/api/auth/google`);
  }

  async function signOut(): Promise<void> {
    if (user?.token) {
      await fetch(`${API}/api/auth/logout`, {
        method:  "POST",
        headers: { Authorization: `Bearer ${user.token}` },
      }).catch(() => {});
    }
    setUser(null);
    await AsyncStorage.removeItem("auth_user");
  }

  function getToken(): string {
    return user?.token ?? "";
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        sendOtp,
        verifyOtp,
        signInWithGoogle,
        signOut,
        getToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
