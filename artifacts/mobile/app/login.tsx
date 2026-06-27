import { Feather } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  Linking,
} from "react-native";
import { useAuth } from "@/context/AuthContext";

const GREEN = "#16A34A";
const GREEN_LIGHT = "#F0FDF4";
const BORDER = "#D1FAE5";

export default function LoginScreen() {
  const router = useRouter();
  const { signInWithPhone, confirmOtp, signInWithGoogle, isAuthenticated, isLoading } = useAuth();

  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const [countdown, setCountdown] = useState(0);

  const otpRefs = useRef<(TextInput | null)[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (isAuthenticated && !isLoading) {
      router.replace("/(tabs)");
    }
  }, [isAuthenticated, isLoading]);

  useEffect(() => {
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, []);

  function startCountdown() {
    setCountdown(60);
    timerRef.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) { if (timerRef.current) clearInterval(timerRef.current); return 0; }
        return c - 1;
      });
    }, 1000);
  }

  async function handleGetOtp() {
    setError("");
    if (!/^\d{10}$/.test(phone)) { setError("Please enter a valid 10-digit mobile number"); return; }
    setPhoneLoading(true);
    try {
      const { verificationId: vid } = await signInWithPhone(phone);
      setVerificationId(vid);
      startCountdown();
    } catch (e: any) {
      setError(e.message ?? "Failed to send OTP");
    } finally {
      setPhoneLoading(false);
    }
  }

  async function handleResendOtp() {
    if (countdown > 0) return;
    setOtp(["", "", "", "", "", ""]);
    setError("");
    await handleGetOtp();
  }

  function handleOtpChange(text: string, idx: number) {
    const digit = text.replace(/[^0-9]/g, "").slice(-1);
    const next = [...otp];
    next[idx] = digit;
    setOtp(next);
    if (digit && idx < 5) otpRefs.current[idx + 1]?.focus();
    if (!digit && idx > 0) otpRefs.current[idx - 1]?.focus();
  }

  async function handleVerifyOtp() {
    const code = otp.join("");
    if (code.length < 6) { setError("Please enter all 6 digits"); return; }
    if (!verificationId) return;
    setError("");
    setOtpLoading(true);
    try {
      await confirmOtp(verificationId, code);
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e.message ?? "Incorrect OTP");
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleGoogle() {
    setError("");
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
      router.replace("/(tabs)");
    } catch (e: any) {
      setError(e.message ?? "Google Sign-In failed");
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Logo */}
        <View style={styles.logoArea}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoText}>IPO</Text>
          </View>
          <Text style={styles.appName}>IPO Mint</Text>
          <Text style={styles.tagline}>India's IPO Intelligence Platform</Text>
        </View>

        {/* Phone OTP section */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Sign in with Mobile</Text>

          {/* Phone input */}
          <View style={styles.phoneRow}>
            <View style={styles.prefix}>
              <Text style={styles.prefixText}>+91</Text>
            </View>
            <TextInput
              style={[styles.phoneInput, verificationId ? styles.inputDisabled : null]}
              placeholder="10-digit mobile number"
              placeholderTextColor="#9CA3AF"
              keyboardType="phone-pad"
              maxLength={10}
              value={phone}
              onChangeText={setPhone}
              editable={!verificationId}
            />
          </View>

          {!verificationId ? (
            <Pressable
              style={({ pressed }) => [styles.btn, styles.btnGreen, pressed && styles.btnPressed]}
              onPress={handleGetOtp}
              disabled={phoneLoading}
            >
              {phoneLoading
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text style={styles.btnText}>Get OTP</Text>}
            </Pressable>
          ) : (
            <View>
              <Text style={styles.otpLabel}>Enter 6-digit OTP sent to +91{phone}</Text>
              <View style={styles.otpRow}>
                {otp.map((digit, idx) => (
                  <TextInput
                    key={idx}
                    ref={(r) => { otpRefs.current[idx] = r; }}
                    style={[styles.otpBox, digit ? styles.otpBoxFilled : null]}
                    value={digit}
                    onChangeText={(t) => handleOtpChange(t, idx)}
                    keyboardType="number-pad"
                    maxLength={1}
                    autoFocus={idx === 0}
                    textAlign="center"
                  />
                ))}
              </View>
              <View style={styles.resendRow}>
                {countdown > 0 ? (
                  <Text style={styles.countdown}>Resend OTP in {countdown}s</Text>
                ) : (
                  <Pressable onPress={handleResendOtp}>
                    <Text style={styles.resendLink}>Resend OTP</Text>
                  </Pressable>
                )}
              </View>
              <Pressable
                style={({ pressed }) => [styles.btn, styles.btnGreen, pressed && styles.btnPressed]}
                onPress={handleVerifyOtp}
                disabled={otpLoading}
              >
                {otpLoading
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text style={styles.btnText}>Verify OTP</Text>}
              </Pressable>
              <Pressable onPress={() => { setVerificationId(null); setOtp(["","","","","",""]); setError(""); }}
                style={{ marginTop: 10, alignItems: "center" }}>
                <Text style={[styles.resendLink]}>← Change number</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Error */}
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {/* OR divider */}
        <View style={styles.dividerRow}>
          <View style={styles.dividerLine} />
          <Text style={styles.dividerText}>OR</Text>
          <View style={styles.dividerLine} />
        </View>

        {/* Google */}
        <Pressable
          style={({ pressed }) => [styles.btn, styles.btnGoogle, pressed && styles.btnPressed]}
          onPress={handleGoogle}
          disabled={googleLoading}
        >
          {googleLoading ? (
            <ActivityIndicator color="#374151" size="small" />
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Text style={{ fontSize: 20 }}>G</Text>
              <Text style={styles.btnTextGoogle}>Sign in with Google</Text>
            </View>
          )}
        </Pressable>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>By continuing you agree to our </Text>
          <View style={styles.footerLinks}>
            <Pressable onPress={() => Linking.openURL("https://ipomint.app/terms")}>
              <Text style={styles.footerLink}>Terms of Service</Text>
            </Pressable>
            <Text style={styles.footerText}> and </Text>
            <Pressable onPress={() => Linking.openURL("https://ipomint.app/privacy")}>
              <Text style={styles.footerLink}>Privacy Policy</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, backgroundColor: GREEN_LIGHT, padding: 24, paddingTop: 60 },
  logoArea: { alignItems: "center", marginBottom: 32 },
  logoCircle: { width: 80, height: 80, borderRadius: 40, backgroundColor: GREEN, alignItems: "center", justifyContent: "center", marginBottom: 12 },
  logoText: { color: "#fff", fontSize: 20, fontFamily: "Inter_700Bold" },
  appName: { fontSize: 28, fontFamily: "Inter_800ExtraBold", color: "#14532D" },
  tagline: { fontSize: 13, color: "#4B7A58", fontFamily: "Inter_400Regular", marginTop: 4 },
  card: { backgroundColor: "#fff", borderRadius: 16, padding: 20, borderWidth: 1, borderColor: BORDER, marginBottom: 12 },
  sectionTitle: { fontSize: 16, fontFamily: "Inter_700Bold", color: "#14532D", marginBottom: 16 },
  phoneRow: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 10, marginBottom: 14, overflow: "hidden" },
  prefix: { paddingHorizontal: 12, paddingVertical: 13, backgroundColor: "#F3F4F6", borderRightWidth: 1, borderRightColor: "#D1D5DB" },
  prefixText: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: "#374151" },
  phoneInput: { flex: 1, paddingHorizontal: 12, paddingVertical: 12, fontSize: 15, fontFamily: "Inter_400Regular", color: "#111" },
  inputDisabled: { color: "#9CA3AF" },
  btn: { borderRadius: 10, paddingVertical: 14, alignItems: "center", justifyContent: "center" },
  btnGreen: { backgroundColor: GREEN },
  btnGoogle: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#D1D5DB" },
  btnPressed: { opacity: 0.85 },
  btnText: { color: "#fff", fontSize: 15, fontFamily: "Inter_600SemiBold" },
  btnTextGoogle: { color: "#374151", fontSize: 15, fontFamily: "Inter_600SemiBold" },
  otpLabel: { fontSize: 13, color: "#6B7280", fontFamily: "Inter_400Regular", marginBottom: 12, textAlign: "center" },
  otpRow: { flexDirection: "row", justifyContent: "center", gap: 8, marginBottom: 12 },
  otpBox: { width: 44, height: 52, borderWidth: 1, borderColor: "#D1D5DB", borderRadius: 10, fontSize: 22, fontFamily: "Inter_700Bold", color: "#111", textAlign: "center", backgroundColor: "#F9FAFB" },
  otpBoxFilled: { borderColor: GREEN, backgroundColor: "#F0FDF4" },
  resendRow: { alignItems: "center", marginBottom: 12 },
  countdown: { fontSize: 13, color: "#9CA3AF", fontFamily: "Inter_400Regular" },
  resendLink: { fontSize: 13, color: GREEN, fontFamily: "Inter_600SemiBold" },
  error: { color: "#DC2626", fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", marginBottom: 8, paddingHorizontal: 4 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 12 },
  dividerLine: { flex: 1, height: 1, backgroundColor: "#D1FAE5" },
  dividerText: { fontSize: 13, color: "#6B7280", fontFamily: "Inter_500Medium" },
  footer: { marginTop: 28, alignItems: "center" },
  footerText: { fontSize: 12, color: "#6B7280", fontFamily: "Inter_400Regular" },
  footerLinks: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", justifyContent: "center" },
  footerLink: { fontSize: 12, color: GREEN, fontFamily: "Inter_500Medium" },
});
