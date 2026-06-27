import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  onAuthStateChanged,
  signInWithPhoneNumber,
  GoogleAuthProvider,
  signInWithCredential,
  signOut as firebaseSignOut,
  PhoneAuthProvider,
  type ConfirmationResult,
  type User,
} from "firebase/auth";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import * as AuthSession from "expo-auth-session";
import { auth } from "../lib/firebaseConfig";
import AsyncStorage from "@react-native-async-storage/async-storage";

WebBrowser.maybeCompleteAuthSession();

const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? "";

export interface AuthUser {
  uid: string;
  phone: string | null;
  email: string | null;
  name: string;
  photoUrl: string;
  role: "user" | "admin";
  idToken: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  signInWithPhone: (phone: string) => Promise<string>;
  confirmOtp: (verificationId: string, otp: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getToken: () => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function registerWithBackend(firebaseUser: User): Promise<AuthUser> {
  const idToken = await firebaseUser.getIdToken(true);
  const apiBase = process.env.EXPO_PUBLIC_API_URL ?? "";
  try {
    const res = await fetch(`${apiBase}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ fcmToken: "" }),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: { name?: string; photoUrl?: string; role?: "user" | "admin" } };
      return {
        uid:      firebaseUser.uid,
        phone:    firebaseUser.phoneNumber ?? null,
        email:    firebaseUser.email ?? null,
        name:     data.user?.name ?? firebaseUser.displayName ?? "",
        photoUrl: data.user?.photoUrl ?? firebaseUser.photoURL ?? "",
        role:     data.user?.role ?? "user",
        idToken,
      };
    }
  } catch {
    // fall back to Firebase data
  }
  return {
    uid:      firebaseUser.uid,
    phone:    firebaseUser.phoneNumber ?? null,
    email:    firebaseUser.email ?? null,
    name:     firebaseUser.displayName ?? "",
    photoUrl: firebaseUser.photoURL ?? "",
    role:     "user",
    idToken,
  };
}

function mapFirebaseError(code: string): string {
  const map: Record<string, string> = {
    "auth/invalid-phone-number":      "Please enter a valid 10-digit mobile number",
    "auth/invalid-verification-code": "Incorrect OTP. Please try again.",
    "auth/code-expired":              "OTP expired. Please request a new one.",
    "auth/too-many-requests":         "Too many attempts. Please try after 1 hour.",
    "auth/network-request-failed":    "No internet connection. Please try again.",
    "auth/missing-phone-number":      "Please enter your mobile number first.",
    "auth/quota-exceeded":            "SMS quota exceeded. Please try again later.",
    "auth/user-disabled":             "This account has been disabled.",
    "auth/operation-not-allowed":     "Phone authentication is not enabled. Contact support.",
    "auth/app-not-authorized":        "App not authorized. Check Firebase configuration.",
    "auth/captcha-check-failed":      "reCAPTCHA verification failed. Please try again.",
    "auth/web-storage-unsupported":   "Please enable cookies/storage in your browser.",
  };
  return map[code] ?? "Authentication failed. Please try again.";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const confirmationRef = useRef<ConfirmationResult | null>(null);

  // Build the exact redirect URI Expo will use — must match Google Cloud Console
  const redirectUri = AuthSession.makeRedirectUri({
    scheme: "ipomint",
    path:   "auth",
  });

  // Log once so the developer can copy it into Google Cloud Console
  useEffect(() => {
    console.log("EXPO REDIRECT URI (add this to Google Cloud Console):", redirectUri);
  }, [redirectUri]);

  const [_googleRequest, googleResponse, promptGoogleAsync] = Google.useIdTokenAuthRequest({
    clientId:        process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    redirectUri,
    scopes: ["profile", "email"],
  });

  // Listen to Firebase auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        const authUser = await registerWithBackend(firebaseUser);
        setUser(authUser);
        await AsyncStorage.setItem("auth_user", JSON.stringify(authUser));
      } else {
        setUser(null);
        await AsyncStorage.removeItem("auth_user");
      }
      setIsLoading(false);
    });
    return unsubscribe;
  }, []);

  // Handle Google OAuth response
  useEffect(() => {
    if (googleResponse?.type === "success") {
      const { id_token } = googleResponse.params;
      const credential = GoogleAuthProvider.credential(id_token);
      signInWithCredential(auth, credential).catch((err) => {
        console.warn("Google credential sign-in failed:", err);
      });
    }
  }, [googleResponse]);

  async function signInWithPhone(phone: string): Promise<string> {
    const cleaned = phone.replace(/\D/g, "");
    if (cleaned.length !== 10) {
      throw new Error("Please enter a valid 10-digit mobile number");
    }
    const fullPhone = `+91${cleaned}`;
    try {
      // In React Native / Expo Go the web Firebase SDK detects it's not a browser
      // and skips reCAPTCHA automatically — pass undefined as appVerifier.
      const confirmation = await signInWithPhoneNumber(
        auth,
        fullPhone,
        undefined as any,
      );
      confirmationRef.current = confirmation;
      return confirmation.verificationId ?? "rn-confirmation";
    } catch (err: any) {
      console.error("signInWithPhoneNumber error:", err.code, err.message);
      throw new Error(mapFirebaseError(err?.code ?? ""));
    }
  }

  async function confirmOtp(verificationId: string, otp: string): Promise<void> {
    try {
      if (confirmationRef.current) {
        await confirmationRef.current.confirm(otp);
      } else {
        const credential = PhoneAuthProvider.credential(verificationId, otp);
        await signInWithCredential(auth, credential);
      }
    } catch (err: any) {
      throw new Error(mapFirebaseError(err?.code ?? ""));
    }
  }

  async function signInWithGoogle(): Promise<void> {
    try {
      await promptGoogleAsync();
      // Result handled in the googleResponse useEffect above
    } catch {
      throw new Error("Google Sign-In failed. Please try again.");
    }
  }

  async function signOut(): Promise<void> {
    try {
      const token = await getToken();
      if (token) {
        await fetch(`${API_BASE}/api/auth/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
      await firebaseSignOut(auth);
    } catch (err) {
      console.warn("Sign out error:", err);
    }
  }

  async function getToken(): Promise<string> {
    return (await auth.currentUser?.getIdToken(false)) ?? "";
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        signInWithPhone,
        confirmOtp,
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
