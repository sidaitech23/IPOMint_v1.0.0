import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const API_BASE = process.env.EXPO_PUBLIC_DOMAIN
  ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
  : "";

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
  signInWithGoogle: () => Promise<void>;
  signInWithPhone: (phone: string) => Promise<{ verificationId: string }>;
  confirmOtp: (verificationId: string, otp: string) => Promise<void>;
  signOut: () => Promise<void>;
  getToken: () => Promise<string>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  isLoading: true,
  isAuthenticated: false,
  signInWithGoogle: async () => {},
  signInWithPhone: async () => ({ verificationId: "" }),
  confirmOtp: async () => {},
  signOut: async () => {},
  getToken: async () => "",
});

function mapFirebaseError(code: string): string {
  const map: Record<string, string> = {
    "auth/invalid-phone-number": "Please enter a valid 10-digit mobile number",
    "auth/invalid-verification-code": "Incorrect OTP. Please try again.",
    "auth/code-expired": "OTP expired. Please request a new one.",
    "auth/too-many-requests": "Too many attempts. Please try after 1 hour.",
    "auth/network-request-failed": "No internet connection. Please try again.",
  };
  return map[code] ?? "Something went wrong. Please try again.";
}

async function registerWithServer(idToken: string): Promise<{ role: "user" | "admin"; name: string; phone: string | null; email: string | null; photoUrl: string }> {
  const res = await fetch(`${API_BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
    body: JSON.stringify({ fcmToken: "" }),
  });
  if (!res.ok) throw new Error("Registration failed");
  const data = (await res.json()) as { user: { role: "user" | "admin"; name: string; phone: string | null; email: string | null; photoUrl: string } };
  return data.user;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const tokenRefreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firebaseAuthRef = useRef<any>(null);

  // Lazy-load firebase auth to handle environments where native module may not be available
  const getFirebaseAuth = useCallback(async () => {
    if (firebaseAuthRef.current) return firebaseAuthRef.current;
    try {
      const { getAuth } = await import("@react-native-firebase/auth");
      firebaseAuthRef.current = getAuth();
      return firebaseAuthRef.current;
    } catch {
      return null;
    }
  }, []);

  const scheduleTokenRefresh = useCallback((firebaseUser: any) => {
    if (tokenRefreshTimer.current) clearTimeout(tokenRefreshTimer.current);
    tokenRefreshTimer.current = setTimeout(async () => {
      try {
        const fresh = await firebaseUser.getIdToken(true);
        setUser((prev) => prev ? { ...prev, idToken: fresh } : null);
        scheduleTokenRefresh(firebaseUser);
      } catch {}
    }, 55 * 60 * 1000);
  }, []);

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;

    (async () => {
      const auth = await getFirebaseAuth();
      if (!auth) {
        setIsLoading(false);
        return;
      }

      unsubscribe = auth.onAuthStateChanged(async (fbUser: any) => {
        if (!fbUser) {
          setUser(null);
          setIsLoading(false);
          return;
        }

        try {
          const idToken = await fbUser.getIdToken();
          const serverUser = await registerWithServer(idToken);
          setUser({
            uid: fbUser.uid,
            phone: fbUser.phoneNumber ?? serverUser.phone ?? null,
            email: fbUser.email ?? serverUser.email ?? null,
            name: fbUser.displayName ?? serverUser.name ?? "",
            photoUrl: fbUser.photoURL ?? serverUser.photoUrl ?? "",
            role: serverUser.role,
            idToken,
          });
          scheduleTokenRefresh(fbUser);
        } catch {
          setUser(null);
        } finally {
          setIsLoading(false);
        }
      });
    })();

    return () => {
      unsubscribe?.();
      if (tokenRefreshTimer.current) clearTimeout(tokenRefreshTimer.current);
    };
  }, [getFirebaseAuth, scheduleTokenRefresh]);

  const getToken = useCallback(async (): Promise<string> => {
    const auth = await getFirebaseAuth();
    if (!auth) return user?.idToken ?? "";
    try {
      return (await auth.currentUser?.getIdToken(false)) ?? user?.idToken ?? "";
    } catch {
      return user?.idToken ?? "";
    }
  }, [getFirebaseAuth, user?.idToken]);

  // Stores the confirmation object returned by signInWithPhoneNumber
  const confirmationRef = useRef<any>(null);

  const signInWithPhone = useCallback(async (phone: string): Promise<{ verificationId: string }> => {
    if (!/^\d{10}$/.test(phone)) {
      throw new Error("Please enter a valid 10-digit mobile number");
    }
    const auth = await getFirebaseAuth();
    if (!auth) throw new Error("Firebase auth not available");
    try {
      const confirmation = await auth.signInWithPhoneNumber(`+91${phone}`);
      confirmationRef.current = confirmation;
      return { verificationId: "confirmation-stored" };
    } catch (e: any) {
      throw new Error(mapFirebaseError(e?.code ?? ""));
    }
  }, [getFirebaseAuth]);

  const confirmOtp = useCallback(async (_verificationId: string, otp: string): Promise<void> => {
    if (!confirmationRef.current) throw new Error("No OTP session. Please request a new OTP.");
    try {
      await confirmationRef.current.confirm(otp);
    } catch (e: any) {
      throw new Error(mapFirebaseError(e?.code ?? ""));
    }
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<void> => {
    try {
      const { GoogleSignin } = await import("@react-native-google-signin/google-signin");
      const { GoogleAuthProvider } = await import("@react-native-firebase/auth");
      const auth = await getFirebaseAuth();
      if (!auth) throw new Error("Firebase auth not available");

      GoogleSignin.configure({
        webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
      });
      await GoogleSignin.hasPlayServices();
      const { data } = await GoogleSignin.signIn();
      const credential = GoogleAuthProvider.credential(data?.idToken ?? null);
      await auth.signInWithCredential(credential);
    } catch (e: any) {
      throw new Error(mapFirebaseError(e?.code ?? ""));
    }
  }, [getFirebaseAuth]);

  const signOut = useCallback(async (): Promise<void> => {
    const auth = await getFirebaseAuth();
    if (!auth) return;
    try {
      const token = await getToken();
      if (token) {
        await fetch(`${API_BASE}/api/auth/logout`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
      const provider = user?.phone ? "phone" : "google";
      await auth.signOut();
      if (provider === "google") {
        try {
          const { GoogleSignin } = await import("@react-native-google-signin/google-signin");
          await GoogleSignin.signOut();
        } catch {}
      }
    } catch {}
    setUser(null);
  }, [getFirebaseAuth, getToken, user?.phone]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: !!user,
        signInWithGoogle,
        signInWithPhone,
        confirmOtp,
        signOut,
        getToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
