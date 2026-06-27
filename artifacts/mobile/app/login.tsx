import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";

export default function LoginScreen() {
  const { signInWithPhone, confirmOtp, signInWithGoogle, isAuthenticated } = useAuth();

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
    if (isAuthenticated) router.replace("/(tabs)");
  }, [isAuthenticated]);

  useEffect(() => {
    if (countdown > 0) {
      timerRef.current = setInterval(() => {
        setCountdown((c) => {
          if (c <= 1) {
            clearInterval(timerRef.current!);
            return 0;
          }
          return c - 1;
        });
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [countdown]);

  async function handleSendOtp() {
    setError("");
    const cleaned = phone.replace(/\D/g, "");
    if (cleaned.length !== 10) {
      setError("Please enter a valid 10-digit mobile number");
      return;
    }
    setPhoneLoading(true);
    try {
      const vid = await signInWithPhone(cleaned);
      setVerificationId(vid);
      setCountdown(60);
      setTimeout(() => otpRefs.current[0]?.focus(), 300);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setPhoneLoading(false);
    }
  }

  function handleOtpChange(val: string, idx: number) {
    const digit = val.replace(/\D/g, "").slice(-1);
    const newOtp = [...otp];
    newOtp[idx] = digit;
    setOtp(newOtp);
    if (digit && idx < 5) otpRefs.current[idx + 1]?.focus();
    if (!digit && idx > 0) otpRefs.current[idx - 1]?.focus();
  }

  async function handleVerifyOtp() {
    const code = otp.join("");
    if (code.length !== 6) {
      setError("Please enter the complete 6-digit OTP");
      return;
    }
    if (!verificationId) {
      setError("Please request an OTP first");
      return;
    }
    setError("");
    setOtpLoading(true);
    try {
      await confirmOtp(verificationId, code);
    } catch (err: any) {
      setError(err.message);
      setOtp(["", "", "", "", "", ""]);
      otpRefs.current[0]?.focus();
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleResendOtp() {
    if (countdown > 0) return;
    setOtp(["", "", "", "", "", ""]);
    setError("");
    await handleSendOtp();
  }

  async function handleGoogle() {
    setError("");
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setGoogleLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        {/* Logo */}
        <View style={styles.logoSection}>
          <View style={styles.logoCircle}>
            <Text style={styles.logoText}>IPO</Text>
          </View>
          <Text style={styles.appName}>IPO Mint</Text>
          <Text style={styles.tagline}>India's IPO Intelligence Platform</Text>
        </View>

        {/* Card */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Sign in with Mobile</Text>

          {/* Phone input */}
          <View style={styles.phoneRow}>
            <View style={styles.prefixBox}>
              <Text style={styles.prefixText}>+91</Text>
            </View>
            <TextInput
              style={styles.phoneInput}
              placeholder="10-digit mobile number"
              placeholderTextColor="#9CA3AF"
              keyboardType="number-pad"
              maxLength={10}
              value={phone}
              onChangeText={(t) => {
                setPhone(t.replace(/\D/g, ""));
                setError("");
              }}
              editable={!verificationId || countdown === 0}
            />
          </View>

          {/* OTP boxes */}
          {verificationId && (
            <>
              <Text style={styles.otpHint}>
                Enter the 6-digit OTP sent to +91 {phone}
              </Text>
              <View style={styles.otpRow}>
                {otp.map((digit, i) => (
                  <TextInput
                    key={i}
                    ref={(r) => { otpRefs.current[i] = r; }}
                    style={[styles.otpBox, digit ? styles.otpBoxFilled : null]}
                    value={digit}
                    onChangeText={(v) => handleOtpChange(v, i)}
                    keyboardType="number-pad"
                    maxLength={1}
                    selectTextOnFocus
                  />
                ))}
              </View>
              <View style={styles.resendRow}>
                {countdown > 0 ? (
                  <Text style={styles.countdownText}>Resend OTP in {countdown}s</Text>
                ) : (
                  <TouchableOpacity onPress={handleResendOtp}>
                    <Text style={styles.resendText}>Resend OTP</Text>
                  </TouchableOpacity>
                )}
              </View>
            </>
          )}

          {/* Error */}
          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {/* Primary action button */}
          {!verificationId ? (
            <TouchableOpacity
              style={[styles.btn, styles.btnGreen, phoneLoading && styles.btnDisabled]}
              onPress={handleSendOtp}
              disabled={phoneLoading}
            >
              {phoneLoading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnText}>Get OTP</Text>
              )}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={[styles.btn, styles.btnGreen, otpLoading && styles.btnDisabled]}
              onPress={handleVerifyOtp}
              disabled={otpLoading}
            >
              {otpLoading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnText}>Verify OTP</Text>
              )}
            </TouchableOpacity>
          )}

          {/* OR divider */}
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>OR</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Google Sign-In */}
          <TouchableOpacity
            style={[styles.btn, styles.btnGoogle, googleLoading && styles.btnDisabled]}
            onPress={handleGoogle}
            disabled={googleLoading}
          >
            {googleLoading ? (
              <ActivityIndicator color="#374151" />
            ) : (
              <>
                <Text style={styles.googleIcon}>G</Text>
                <Text style={styles.btnTextDark}>Sign in with Google</Text>
              </>
            )}
          </TouchableOpacity>

          {/* Terms */}
          <Text style={styles.terms}>
            By continuing you agree to our{" "}
            <Text style={styles.link}>Terms of Service</Text>
            {" "}and{" "}
            <Text style={styles.link}>Privacy Policy</Text>
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: "#F0FDF4" },
  scroll:       { flexGrow: 1, justifyContent: "center", padding: 20 },
  logoSection:  { alignItems: "center", marginBottom: 32 },
  logoCircle:   { width: 80, height: 80, borderRadius: 40, backgroundColor: "#16A34A", justifyContent: "center", alignItems: "center", marginBottom: 12 },
  logoText:     { color: "#fff", fontSize: 22, fontWeight: "800" },
  appName:      { fontSize: 28, fontWeight: "800", color: "#14532D" },
  tagline:      { fontSize: 14, color: "#6B7280", marginTop: 4 },
  card:         { backgroundColor: "#fff", borderRadius: 20, padding: 24, shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 12, elevation: 4 },
  sectionTitle: { fontSize: 18, fontWeight: "700", color: "#111827", marginBottom: 16 },
  phoneRow:     { flexDirection: "row", marginBottom: 12 },
  prefixBox:    { backgroundColor: "#F3F4F6", borderRadius: 10, paddingHorizontal: 14, justifyContent: "center", marginRight: 8 },
  prefixText:   { fontSize: 16, fontWeight: "600", color: "#374151" },
  phoneInput:   { flex: 1, backgroundColor: "#F9FAFB", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 14, fontSize: 16, borderWidth: 1, borderColor: "#E5E7EB", color: "#111827" },
  otpHint:      { fontSize: 13, color: "#6B7280", marginBottom: 12, textAlign: "center" },
  otpRow:       { flexDirection: "row", justifyContent: "space-between", marginBottom: 8 },
  otpBox:       { width: 44, height: 52, borderRadius: 10, borderWidth: 1.5, borderColor: "#D1D5DB", backgroundColor: "#F9FAFB", textAlign: "center", fontSize: 22, fontWeight: "700", color: "#111827" },
  otpBoxFilled: { borderColor: "#16A34A", backgroundColor: "#F0FDF4" },
  resendRow:    { alignItems: "center", marginBottom: 8 },
  countdownText:{ color: "#9CA3AF", fontSize: 13 },
  resendText:   { color: "#16A34A", fontSize: 13, fontWeight: "600" },
  errorText:    { color: "#DC2626", fontSize: 13, textAlign: "center", marginBottom: 8 },
  btn:          { borderRadius: 12, paddingVertical: 15, alignItems: "center", flexDirection: "row", justifyContent: "center", marginTop: 8 },
  btnGreen:     { backgroundColor: "#16A34A" },
  btnGoogle:    { backgroundColor: "#fff", borderWidth: 1.5, borderColor: "#D1D5DB" },
  btnDisabled:  { opacity: 0.6 },
  btnText:      { color: "#fff", fontSize: 16, fontWeight: "700" },
  btnTextDark:  { color: "#374151", fontSize: 16, fontWeight: "600", marginLeft: 8 },
  googleIcon:   { fontSize: 18, fontWeight: "800", color: "#4285F4" },
  divider:      { flexDirection: "row", alignItems: "center", marginVertical: 16 },
  dividerLine:  { flex: 1, height: 1, backgroundColor: "#E5E7EB" },
  dividerText:  { marginHorizontal: 12, color: "#9CA3AF", fontWeight: "600" },
  terms:        { textAlign: "center", color: "#9CA3AF", fontSize: 12, marginTop: 16 },
  link:         { color: "#16A34A", fontWeight: "600" },
});
