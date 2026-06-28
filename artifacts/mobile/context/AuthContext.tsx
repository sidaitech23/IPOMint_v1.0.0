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
  user:             AuthUser | null;
  isLoading:        boolean;
  isAuthenticated:  boolean;
  checkPhone:       (phone: string) => Promise<{ exists: boolean; name: string | null }>;
  sendOtp:          (phone: string, mode: "login" | "register") => Promise<{ devOtp?: string }>;
  verifyLogin:      (phone: string, otp: string) => Promise<void>;
  registerNew:      (phone: string, otp: string, name: string) => Promise<void>;
  signInWithGoogle: () => void;
  signOut:          () => Promise<void>;
  getToken:         () => string;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function saveUser(u: AuthUser) {
  await AsyncStorage.setItem("ipo_auth_user", JSON.stringify(u));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user,      setUser]      = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Restore persisted session on startup
  useEffect(() => {
    AsyncStorage.getItem("ipo_auth_user").then((raw) => {
      if (raw) {
        try { setUser(JSON.parse(raw) as AuthUser); } catch { /* corrupt — ignore */ }
      }
      setIsLoading(false);
    });
  }, []);

  // Handle deep-link return from Google OAuth backend callback
  useEffect(() => {
    async function handleDeepLink(url: string) {
      if (!url || !url.includes("ipomint://auth")) return;
      try {
        const { queryParams } = Linking.parse(url);
        const p = (queryParams ?? {}) as Record<string, string>;

        if (p.error) {
          console.error("Google auth error:", decodeURIComponent(p.error));
          return;
        }
        if (p.token) {
          const authUser: AuthUser = {
            id:       decodeURIComponent(p.uid   ?? "google_user"),
            phone:    null,
            email:    decodeURIComponent(p.email ?? ""),
            name:     decodeURIComponent(p.name  ?? ""),
            photoUrl: decodeURIComponent(p.photo ?? ""),
            role:     "user",
            token:    decodeURIComponent(p.token),
          };
          setUser(authUser);
          await saveUser(authUser);
        }
      } catch (err) {
        console.error("Deep link parse error:", err);
      }
    }

    const sub = Linking.addEventListener("url", ({ url }) => handleDeepLink(url));
    Linking.getInitialURL().then(url => { if (url) handleDeepLink(url); });
    return () => sub.remove();
  }, []);

  async function checkPhone(phone: string): Promise<{ exists: boolean; name: string | null }> {
    const res  = await fetch(`${API}/api/auth/check-phone`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ phone }),
    });
    const data = await res.json() as { error?: string; exists?: boolean; name?: string | null };
    if (!res.ok) throw new Error(data.error ?? "Failed to check phone");
    return { exists: data.exists ?? false, name: data.name ?? null };
  }

  async function sendOtp(phone: string, mode: "login" | "register"): Promise<{ devOtp?: string }> {
    const cleaned = phone.replace(/\D/g, "");
    if (cleaned.length !== 10) throw new Error("Enter a valid 10-digit number");

    const res  = await fetch(`${API}/api/auth/send-otp`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ phone: cleaned, mode }),
    });
    const data = await res.json() as { error?: string; code?: string; devOtp?: string };
    if (!res.ok) {
      const err = Object.assign(new Error(data.error ?? "Failed to send OTP"), { code: data.code });
      throw err;
    }
    return { devOtp: data.devOtp };
  }

  async function verifyLogin(phone: string, otp: string): Promise<void> {
    const cleaned = phone.replace(/\D/g, "");
    const res  = await fetch(`${API}/api/auth/verify-otp`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ phone: cleaned, otp }),
    });
    const data = await res.json() as {
      error?: string;
      token?: string;
      user?: { id: string; phone: string; email?: string | null; name: string; photoUrl: string; role: string };
    };
    if (!res.ok) throw new Error(data.error ?? "OTP verification failed");

    const authUser: AuthUser = {
      id:       data.user!.id,
      phone:    data.user!.phone,
      email:    data.user!.email ?? null,
      name:     data.user!.name     ?? "",
      photoUrl: data.user!.photoUrl ?? "",
      role:     (data.user!.role as "user" | "admin") ?? "user",
      token:    data.token!,
    };
    setUser(authUser);
    await saveUser(authUser);
  }

  async function registerNew(phone: string, otp: string, name: string): Promise<void> {
    const cleaned = phone.replace(/\D/g, "");
    const res  = await fetch(`${API}/api/auth/register-new`, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ phone: cleaned, otp, name }),
    });
    const data = await res.json() as {
      error?: string;
      token?: string;
      user?: { id: string; phone: string; name: string; role: string };
    };
    if (!res.ok) throw new Error(data.error ?? "Registration failed");

    const authUser: AuthUser = {
      id:       data.user!.id,
      phone:    data.user!.phone,
      email:    null,
      name:     data.user!.name ?? "",
      photoUrl: "",
      role:     (data.user!.role as "user" | "admin") ?? "user",
      token:    data.token!,
    };
    setUser(authUser);
    await saveUser(authUser);
  }

  function signInWithGoogle(): void {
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
    await AsyncStorage.removeItem("ipo_auth_user");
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
        checkPhone,
        sendOtp,
        verifyLogin,
        registerNew,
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
