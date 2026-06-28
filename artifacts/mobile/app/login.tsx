import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  Dimensions, StatusBar, ScrollView, Image, Modal,
} from "react-native";
import Animated, {
  useSharedValue, useAnimatedStyle, withSpring, withTiming,
  FadeIn, interpolate, Extrapolation,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";

const { width: W } = Dimensions.get("window");

/* ── Brand tokens ── */
const GREEN       = "#16A34A";
const GREEN_DARK  = "#15803D";
const GREEN_LIGHT = "#DCFCE7";
const NAVY        = "#0B1A2E";
const BG          = "#FFFFFF";
const BORDER      = "#E5E7EB";
const MUTED_BG    = "#EFF6F2";
const MUTED       = "#6B7280";
const TEXT        = "#0B1A2E";
const ERROR       = "#EF4444";

const logo = require("@/assets/images/ipo-mint-logo.png");

type Tab  = "login" | "signup";
type Step = "form"  | "otp";

/* ═══════════════════════════════════════════════════
   TOAST
═══════════════════════════════════════════════════ */
type ToastKind = "error" | "success" | "info";
interface ToastState { visible: boolean; msg: string; kind: ToastKind }

function ToastBar({ state, onDismiss }: { state: ToastState; onDismiss: () => void }) {
  const ty = useSharedValue(-90);
  const op = useSharedValue(0);

  useEffect(() => {
    if (state.visible) {
      ty.value = withSpring(0, { damping: 18, stiffness: 240 });
      op.value = withTiming(1, { duration: 180 });
      const t = setTimeout(onDismiss, 3500);
      return () => clearTimeout(t);
    } else {
      ty.value = withTiming(-90, { duration: 220 });
      op.value = withTiming(0,   { duration: 180 });
    }
  }, [state.visible]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ translateY: ty.value }],
    opacity: op.value,
  }));

  const bg   = state.kind === "success" ? "#166534" : state.kind === "info" ? "#1D4ED8" : "#991B1B";
  const icon = state.kind === "success" ? "✓" : state.kind === "info" ? "ℹ" : "✕";

  return (
    <Animated.View style={[ts.bar, { backgroundColor: bg }, anim]} pointerEvents="none">
      <View style={ts.iconBox}><Text style={ts.icon}>{icon}</Text></View>
      <Text style={ts.msg} numberOfLines={2}>{state.msg}</Text>
    </Animated.View>
  );
}
const ts = StyleSheet.create({
  bar:     { position:"absolute", top:0, left:16, right:16, flexDirection:"row", alignItems:"center", borderRadius:16, padding:14, gap:10, zIndex:999, shadowColor:"#000", shadowOpacity:0.18, shadowRadius:14, shadowOffset:{width:0,height:4}, elevation:14 },
  iconBox: { width:26, height:26, borderRadius:13, backgroundColor:"rgba(255,255,255,0.22)", alignItems:"center", justifyContent:"center" },
  icon:    { color:"#fff", fontSize:13, fontWeight:"700" },
  msg:     { flex:1, color:"#fff", fontSize:14, fontWeight:"600", lineHeight:20 },
});

/* ═══════════════════════════════════════════════════
   ALERT MODAL
═══════════════════════════════════════════════════ */
interface ModalCfg {
  visible:         boolean;
  emoji:           string;
  title:           string;
  body:            string;
  primaryLabel:    string;
  primaryAction:   () => void;
  secondaryLabel:  string;
  secondaryAction: () => void;
  primaryColor?:   string;
}

function AlertModal({ cfg }: { cfg: ModalCfg }) {
  const sc = useSharedValue(0.82);
  const op = useSharedValue(0);

  useEffect(() => {
    if (cfg.visible) {
      sc.value = withSpring(1, { damping: 18, stiffness: 260 });
      op.value = withTiming(1, { duration: 180 });
    } else {
      sc.value = withTiming(0.88, { duration: 140 });
      op.value = withTiming(0,    { duration: 160 });
    }
  }, [cfg.visible]);

  const boxAnim = useAnimatedStyle(() => ({
    transform: [{ scale: sc.value }],
    opacity: op.value,
  }));

  const primary = cfg.primaryColor ?? GREEN;

  return (
    <Modal visible={cfg.visible} transparent animationType="none" statusBarTranslucent>
      <View style={am.overlay}>
        <Animated.View style={[am.box, boxAnim]}>
          <View style={am.emojiWrap}><Text style={am.emoji}>{cfg.emoji}</Text></View>
          <Text style={am.title}>{cfg.title}</Text>
          <Text style={am.body}>{cfg.body}</Text>
          <View style={am.btns}>
            <TouchableOpacity style={am.secBtn} onPress={cfg.secondaryAction} activeOpacity={0.7}>
              <Text style={am.secTxt}>{cfg.secondaryLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[am.priBtn, { backgroundColor: primary }]} onPress={cfg.primaryAction} activeOpacity={0.85}>
              <Text style={am.priTxt}>{cfg.primaryLabel}</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
const am = StyleSheet.create({
  overlay:   { flex:1, backgroundColor:"rgba(11,26,46,0.60)", alignItems:"center", justifyContent:"center", paddingHorizontal:28 },
  box:       { backgroundColor:"#fff", borderRadius:24, padding:28, width:"100%", alignItems:"center", shadowColor:NAVY, shadowOpacity:0.20, shadowRadius:32, shadowOffset:{width:0,height:10}, elevation:20 },
  emojiWrap: { width:64, height:64, borderRadius:32, backgroundColor:MUTED_BG, alignItems:"center", justifyContent:"center", marginBottom:16 },
  emoji:     { fontSize:30 },
  title:     { fontSize:19, fontWeight:"800", color:TEXT, textAlign:"center", marginBottom:8 },
  body:      { fontSize:14, color:MUTED, textAlign:"center", lineHeight:22, marginBottom:24 },
  btns:      { flexDirection:"row", gap:10, width:"100%" },
  secBtn:    { flex:1, paddingVertical:14, borderRadius:14, borderWidth:1.5, borderColor:BORDER, alignItems:"center" },
  secTxt:    { fontSize:14, fontWeight:"700", color:NAVY },
  priBtn:    { flex:1, paddingVertical:14, borderRadius:14, alignItems:"center" },
  priTxt:    { fontSize:14, fontWeight:"800", color:"#fff" },
});

/* ═══════════════════════════════════════════════════
   SEGMENTED TABS  (Login / Sign Up)
═══════════════════════════════════════════════════ */
function SegmentedTabs({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const pill      = useSharedValue(tab === "login" ? 0 : 1);
  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(pill.value, [0, 1], [2, (W - 40 - 48) / 2 - 2], Extrapolation.CLAMP) }],
  }));

  function press(t: Tab) {
    pill.value = withSpring(t === "login" ? 0 : 1, { damping: 20, stiffness: 260 });
    onChange(t);
  }

  return (
    <View style={seg.wrap}>
      <Animated.View style={[seg.pill, pillStyle]} />
      {(["login", "signup"] as const).map(t => (
        <Pressable key={t} style={seg.btn} onPress={() => press(t)}>
          <Text style={[seg.label, tab === t && seg.labelActive]}>
            {t === "login" ? "Login" : "Sign Up"}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
const seg = StyleSheet.create({
  wrap:        { flexDirection:"row", backgroundColor:MUTED_BG, borderRadius:14, padding:2, marginBottom:22, position:"relative" },
  pill:        { position:"absolute", top:2, bottom:2, width:"50%", borderRadius:12, backgroundColor:"#fff", shadowColor:NAVY, shadowOpacity:0.08, shadowRadius:6, shadowOffset:{width:0,height:2}, elevation:3 },
  btn:         { flex:1, paddingVertical:12, alignItems:"center" },
  label:       { fontSize:15, fontWeight:"600", color:MUTED },
  labelActive: { color:TEXT, fontWeight:"700" },
});

/* ═══════════════════════════════════════════════════
   FLOAT LABEL INPUT
═══════════════════════════════════════════════════ */
function FloatInput({ label, value, onChangeText, keyboardType, returnKeyType,
  onSubmitEditing, inputRef, autoCapitalize, error, editable, placeholder }: {
  label: string; value: string; onChangeText: (t: string) => void;
  keyboardType?: "default" | "email-address" | "number-pad";
  returnKeyType?: "next" | "done";
  onSubmitEditing?: () => void;
  inputRef?: React.RefObject<TextInput | null>;
  autoCapitalize?: "none" | "words" | "sentences";
  error?: string; editable?: boolean; placeholder?: string;
}) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? ERROR : focused ? GREEN : BORDER;
  return (
    <View style={fi.wrap}>
      <Text style={fi.label}>{label}</Text>
      <View style={[fi.box, { borderColor }]}>
        <TextInput
          ref={inputRef as React.RefObject<TextInput>}
          style={fi.input}
          value={value}
          onChangeText={onChangeText}
          keyboardType={keyboardType ?? "default"}
          returnKeyType={returnKeyType ?? "next"}
          onSubmitEditing={onSubmitEditing}
          autoCapitalize={autoCapitalize ?? "none"}
          editable={editable ?? true}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={placeholder ?? ""}
          placeholderTextColor="#9CA3AF"
          autoCorrect={false}
        />
      </View>
      {error ? <Text style={fi.err}>{error}</Text> : null}
    </View>
  );
}
const fi = StyleSheet.create({
  wrap:  { marginBottom:14 },
  label: { fontSize:13, fontWeight:"600", color:NAVY, marginBottom:6 },
  box:   { flexDirection:"row", alignItems:"center", borderWidth:1.5, borderRadius:14, backgroundColor:BG, overflow:"hidden" },
  input: { flex:1, paddingHorizontal:16, paddingVertical:15, fontSize:15, color:TEXT, fontWeight:"500" },
  err:   { fontSize:12, color:ERROR, marginTop:4, marginLeft:2 },
});

/* ═══════════════════════════════════════════════════
   PHONE INPUT
═══════════════════════════════════════════════════ */
function PhoneInput({ value, onChange, error, inputRef, onSubmit, editable = true }: {
  value: string; onChange: (t: string) => void; error?: string;
  inputRef?: React.RefObject<TextInput | null>; onSubmit?: () => void; editable?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? ERROR : focused ? GREEN : BORDER;
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={fi.label}>Mobile Number</Text>
      <View style={[fi.box, { borderColor }]}>
        <View style={ph.prefix}><Text style={ph.pfx}>🇮🇳  +91</Text></View>
        <View style={ph.div} />
        <TextInput
          ref={inputRef as React.RefObject<TextInput>}
          style={[fi.input, { flex:1 }]}
          value={value}
          onChangeText={t => onChange(t.replace(/\D/g, ""))}
          keyboardType="number-pad"
          maxLength={10}
          returnKeyType="done"
          onSubmitEditing={onSubmit}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          editable={editable}
          placeholder="10-digit number"
          placeholderTextColor="#9CA3AF"
        />
      </View>
      {error ? <Text style={fi.err}>{error}</Text> : null}
    </View>
  );
}
const ph = StyleSheet.create({
  prefix: { paddingHorizontal:14, paddingVertical:15 },
  pfx:    { fontSize:14, fontWeight:"700", color:NAVY },
  div:    { width:1, height:28, backgroundColor:BORDER },
});

/* ═══════════════════════════════════════════════════
   OTP INPUT  — 6 individual boxes
═══════════════════════════════════════════════════ */
const OTP_LEN = 6;

function OtpInput({ value, onChange, autoFocus, disabled }: {
  value: string; onChange: (v: string) => void;
  autoFocus?: boolean; disabled?: boolean;
}) {
  const inputRefs = useRef<(TextInput | null)[]>([]);

  useEffect(() => {
    if (autoFocus) {
      const t = setTimeout(() => inputRefs.current[0]?.focus(), 120);
      return () => clearTimeout(t);
    }
  }, [autoFocus]);

  function focusBox(i: number) {
    inputRefs.current[Math.min(Math.max(i, 0), OTP_LEN - 1)]?.focus();
  }

  function handleChange(text: string, idx: number) {
    const cleaned = text.replace(/\D/g, "");
    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, OTP_LEN);
      onChange(pasted);
      focusBox(Math.min(pasted.length, OTP_LEN - 1));
      return;
    }
    const arr  = value.split("");
    arr[idx]   = cleaned.slice(-1);
    const next = arr.join("").slice(0, OTP_LEN);
    onChange(next);
    if (cleaned && idx < OTP_LEN - 1) focusBox(idx + 1);
  }

  function handleKeyPress(key: string, idx: number) {
    if (key === "Backspace") {
      const arr = value.split("");
      if (arr[idx]) {
        arr[idx] = "";
        onChange(arr.join("").slice(0, OTP_LEN));
      } else if (idx > 0) {
        arr[idx - 1] = "";
        onChange(arr.join("").slice(0, OTP_LEN));
        focusBox(idx - 1);
      }
    }
  }

  const BOX = Math.min(Math.floor((W - 88 - 8 * 5) / 6), 52);

  return (
    <View style={oi.row}>
      {Array.from({ length: OTP_LEN }, (_, i) => {
        const digit   = value[i] ?? "";
        const isFocus = value.length === i;
        return (
          <TextInput
            key={i}
            ref={el => { inputRefs.current[i] = el; }}
            style={[oi.box, { width:BOX, height:BOX + 6 }, digit && oi.boxFilled, isFocus && oi.boxActive]}
            value={digit}
            onChangeText={t => handleChange(t, i)}
            onKeyPress={({ nativeEvent }) => handleKeyPress(nativeEvent.key, i)}
            keyboardType="number-pad"
            maxLength={OTP_LEN}
            editable={!disabled}
            selectTextOnFocus
            caretHidden={false}
            textContentType={i === 0 ? "oneTimeCode" : "none"}
            autoComplete={i === 0 ? "sms-otp" : "off"}
            onFocus={() => { if (i > value.length) focusBox(value.length); }}
          />
        );
      })}
    </View>
  );
}
const oi = StyleSheet.create({
  row:       { flexDirection:"row", justifyContent:"center", gap:8, marginVertical:10 },
  box:       { borderWidth:1.5, borderColor:BORDER, borderRadius:14, backgroundColor:BG, alignItems:"center", justifyContent:"center", textAlign:"center", fontSize:22, fontWeight:"800", color:TEXT },
  boxFilled: { borderColor:GREEN, backgroundColor:GREEN_LIGHT, color:GREEN_DARK },
  boxActive: { borderColor:GREEN, borderWidth:2 },
});

/* ═══════════════════════════════════════════════════
   PRIMARY BUTTON  (flat solid green)
═══════════════════════════════════════════════════ */
function PrimaryBtn({ label, onPress, loading, disabled }: {
  label: string; onPress: () => void; loading?: boolean; disabled?: boolean;
}) {
  const sc     = useSharedValue(1);
  const anim   = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  const active = !disabled && !loading;
  return (
    <Pressable
      onPressIn={() => { if (active) sc.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { sc.value = withSpring(1, { damping: 20 }); }}
      onPress={() => { if (active) onPress(); }}
    >
      <Animated.View style={anim}>
        <View style={[pb.btn, { backgroundColor: active ? GREEN : "#9CA3AF" }]}>
          {loading
            ? <><ActivityIndicator color="#fff" size="small" /><Text style={[pb.txt, { marginLeft:10 }]}>Please wait…</Text></>
            : <Text style={pb.txt}>{label}</Text>
          }
        </View>
      </Animated.View>
    </Pressable>
  );
}
const pb = StyleSheet.create({
  btn: { height:56, borderRadius:18, flexDirection:"row", alignItems:"center", justifyContent:"center" },
  txt: { color:"#fff", fontSize:16, fontWeight:"800", letterSpacing:0.2 },
});

/* ═══════════════════════════════════════════════════
   GOOGLE BUTTON
═══════════════════════════════════════════════════ */
function GoogleBtn({ onPress, loading }: { onPress: () => void; loading?: boolean }) {
  const sc   = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: sc.value }] }));
  return (
    <Pressable
      onPressIn={() => { sc.value = withSpring(0.97, { damping: 20 }); }}
      onPressOut={() => { sc.value = withSpring(1,    { damping: 20 }); }}
      onPress={onPress}
      disabled={loading}
    >
      <Animated.View style={[gb.btn, loading && { opacity:0.65 }]}>
        {loading
          ? <><ActivityIndicator color={MUTED} size="small" /><Text style={[gb.txt, { marginLeft:10 }]}>Opening Google…</Text></>
          : <>
              <View style={gb.iconBox}><Text style={gb.g}>G</Text></View>
              <Text style={gb.txt}>Continue with Google</Text>
            </>
        }
      </Animated.View>
    </Pressable>
  );
}
const gb = StyleSheet.create({
  btn:     { height:54, borderRadius:16, borderWidth:1.5, borderColor:BORDER, backgroundColor:"#fff", flexDirection:"row", alignItems:"center", justifyContent:"center", gap:10, shadowColor:NAVY, shadowOpacity:0.05, shadowRadius:6, shadowOffset:{width:0,height:2}, elevation:2 },
  iconBox: { width:30, height:30, borderRadius:8, backgroundColor:MUTED_BG, alignItems:"center", justifyContent:"center", borderWidth:1, borderColor:BORDER },
  g:       { fontSize:17, fontWeight:"800", color:"#4285F4" },
  txt:     { fontSize:15, fontWeight:"700", color:NAVY },
});

/* ═══════════════════════════════════════════════════
   OR DIVIDER
═══════════════════════════════════════════════════ */
function OrDivider() {
  return (
    <View style={dv.row}>
      <View style={dv.line} />
      <Text style={dv.txt}>or</Text>
      <View style={dv.line} />
    </View>
  );
}
const dv = StyleSheet.create({
  row:  { flexDirection:"row", alignItems:"center", marginVertical:18, gap:12 },
  line: { flex:1, height:1, backgroundColor:BORDER },
  txt:  { fontSize:13, fontWeight:"600", color:MUTED },
});

/* ═══════════════════════════════════════════════════
   DEV OTP BANNER
═══════════════════════════════════════════════════ */
function DevOtpBanner({ code }: { code: string }) {
  return (
    <Animated.View entering={FadeIn.duration(200)} style={dob.box}>
      <Text style={dob.icon}>🛠</Text>
      <View style={{ flex:1 }}>
        <Text style={dob.label}>SMS not delivered — use this code</Text>
        <Text style={dob.code}>{code}</Text>
      </View>
    </Animated.View>
  );
}
const dob = StyleSheet.create({
  box:   { flexDirection:"row", alignItems:"center", backgroundColor:"#FEFCE8", borderRadius:14, padding:14, marginBottom:14, borderWidth:1.5, borderColor:"#FDE047", gap:12 },
  icon:  { fontSize:22 },
  label: { fontSize:12, fontWeight:"600", color:"#92400E", marginBottom:4 },
  code:  { fontSize:28, fontWeight:"800", color:"#78350F", letterSpacing:10 },
});

/* ═══════════════════════════════════════════════════
   HELPERS
═══════════════════════════════════════════════════ */
const EMPTY_MODAL: ModalCfg = {
  visible: false, emoji: "", title: "", body: "",
  primaryLabel: "", primaryAction: () => {},
  secondaryLabel: "", secondaryAction: () => {},
};

function validate(tab: Tab, name: string, phone: string) {
  const errs: Record<string, string> = {};
  if (tab === "signup" && name.trim().length < 2) errs.name = "Full name is required";
  if (phone.replace(/\D/g, "").length !== 10)     errs.phone = "Enter a valid 10-digit mobile number";
  return errs;
}

/* ═══════════════════════════════════════════════════
   MAIN SCREEN
═══════════════════════════════════════════════════ */
export default function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { sendOtp, verifyLogin, registerNew, signInWithGoogle, isAuthenticated } = useAuth();

  const [tab,  setTab]  = useState<Tab>("login");
  const [step, setStep] = useState<Step>("form");

  /* fields */
  const [loginPhone,  setLoginPhone]  = useState("");
  const [signupName,  setSignupName]  = useState("");
  const [signupPhone, setSignupPhone] = useState("");
  const [fieldErrs,   setFieldErrs]   = useState<Record<string, string>>({});

  /* OTP */
  const [otpVal,    setOtpVal]    = useState("");
  const [devOtp,    setDevOtp]    = useState<string | undefined>();
  const [countdown, setCountdown] = useState(0);

  /* loading */
  const [loading,  setLoading]  = useState(false);
  const [gLoading, setGLoading] = useState(false);

  /* toast */
  const [toastState, setToastState] = useState<ToastState>({ visible:false, msg:"", kind:"error" });

  /* modal */
  const [modalCfg, setModalCfg] = useState<ModalCfg>(EMPTY_MODAL);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const showToast = useCallback((msg: string, kind: ToastKind = "error") => {
    Haptics.notificationAsync(
      kind === "success"
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Error,
    ).catch(() => {});
    setToastState({ visible:true, msg, kind });
  }, []);

  const hideToast  = useCallback(() => setToastState(s => ({ ...s, visible:false })), []);
  const closeModal = useCallback(() => setModalCfg(EMPTY_MODAL), []);

  useEffect(() => { if (isAuthenticated) router.replace("/(tabs)"); }, [isAuthenticated]);

  /* countdown */
  useEffect(() => {
    if (countdown <= 0) { if (timerRef.current) clearInterval(timerRef.current); return; }
    timerRef.current = setInterval(() => {
      setCountdown(c => { if (c <= 1) { clearInterval(timerRef.current!); return 0; } return c - 1; });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [countdown]);

  function switchTab(t: Tab) {
    setTab(t); setStep("form"); setFieldErrs({});
    setOtpVal(""); setDevOtp(undefined); setCountdown(0);
    closeModal();
  }

  async function handleContinue() {
    const phone = tab === "login" ? loginPhone : signupPhone;
    const errs  = validate(tab, signupName, phone);
    if (Object.keys(errs).length) { setFieldErrs(errs); return; }
    setFieldErrs({});
    setLoading(true);
    try {
      const mode = tab === "login" ? "login" : "register";
      const res  = await sendOtp(phone, mode);
      setDevOtp(res.devOtp);
      setStep("otp");
      setCountdown(60);
    } catch (err: any) {
      const code = ((err as any).code as string ?? "").toLowerCase();

      if (code === "not_registered") {
        setModalCfg({
          visible:         true,
          emoji:           "🔍",
          title:           "No Account Found",
          body:            "No account is linked to this mobile number.\nWould you like to create one?",
          primaryLabel:    "Create Account",
          primaryAction:   () => { closeModal(); switchTab("signup"); setSignupPhone(loginPhone); },
          secondaryLabel:  "Cancel",
          secondaryAction: closeModal,
        });
        return;
      }

      if (code === "already_registered") {
        setModalCfg({
          visible:         true,
          emoji:           "👤",
          title:           "Account Already Exists",
          body:            "An account is already linked to this mobile number.\nPlease login instead.",
          primaryLabel:    "Login",
          primaryAction:   () => { closeModal(); switchTab("login"); setLoginPhone(signupPhone); },
          secondaryLabel:  "Cancel",
          secondaryAction: closeModal,
        });
        return;
      }

      showToast(err.message ?? "Failed to send OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp() {
    if (otpVal.length !== 6) { showToast("Please enter the 6-digit OTP"); return; }
    setLoading(true);
    const phone = tab === "login" ? loginPhone : signupPhone;
    try {
      if (tab === "login") {
        await verifyLogin(phone, otpVal);
      } else {
        await registerNew(phone, otpVal, signupName.trim());
      }
      showToast("Verified successfully! Welcome to IPO Mint 🎉", "success");
    } catch (err: any) {
      showToast(err.message ?? "Incorrect OTP. Please try again.");
      setOtpVal("");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (countdown > 0) return;
    setOtpVal(""); setDevOtp(undefined);
    setStep("form");
    await handleContinue();
  }

  function handleGoogle() {
    setGLoading(true);
    signInWithGoogle();
    setTimeout(() => setGLoading(false), 10_000);
  }

  const anyBusy = loading || gLoading;
  const phone   = tab === "login" ? loginPhone : signupPhone;

  return (
    <View style={s.root}>
      <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />

      {/* Splash-matching gradient background */}
      <LinearGradient
        colors={["#F0FAF4", "#DCEFD9", "#F8FFFC"]}
        locations={[0, 0.5, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <ToastBar state={toastState} onDismiss={hideToast} />
      <AlertModal cfg={modalCfg} />

      <KeyboardAvoidingView
        style={{ flex:1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}
      >
        <ScrollView
          contentContainerStyle={[s.scroll, { paddingTop: insets.top + 36, paddingBottom: insets.bottom + 40 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ── Brand ── */}
          <View style={s.brand}>
            <Image source={logo} style={s.wordmark} resizeMode="contain" />
            <Text style={s.tagline}>India's IPO Intelligence Platform</Text>
          </View>

          {/* ── Card ── */}
          <View style={s.card}>

            {step === "form" && (
              <Animated.View key="form" entering={FadeIn.duration(200)}>
                {/* Tabs */}
                <SegmentedTabs tab={tab} onChange={switchTab} />

                {/* Sign-up name field */}
                {tab === "signup" && (
                  <Animated.View entering={FadeIn.duration(180)}>
                    <FloatInput
                      label="Full Name"
                      value={signupName}
                      onChangeText={t => { setSignupName(t); setFieldErrs(e => ({ ...e, name: "" })); }}
                      autoCapitalize="words"
                      returnKeyType="next"
                      placeholder="Enter your full name"
                      error={fieldErrs.name}
                      editable={!anyBusy}
                    />
                  </Animated.View>
                )}

                {/* Phone input */}
                <PhoneInput
                  value={phone}
                  onChange={t => {
                    if (tab === "login") setLoginPhone(t);
                    else setSignupPhone(t);
                    setFieldErrs(e => ({ ...e, phone: "" }));
                  }}
                  error={fieldErrs.phone}
                  onSubmit={handleContinue}
                  editable={!anyBusy}
                />

                {/* Continue button */}
                <View style={{ marginTop:2, marginBottom:2 }}>
                  <PrimaryBtn
                    label="Continue  →"
                    onPress={handleContinue}
                    loading={loading}
                    disabled={anyBusy}
                  />
                </View>

                <OrDivider />
                <GoogleBtn onPress={handleGoogle} loading={gLoading} />

                <Text style={s.terms}>
                  By continuing you agree to our{" "}
                  <Text style={s.link}>Terms</Text>
                  {" & "}
                  <Text style={s.link}>Privacy Policy</Text>
                </Text>
              </Animated.View>
            )}

            {step === "otp" && (
              <Animated.View key="otp" entering={FadeIn.duration(200)}>
                {/* Back link */}
                <TouchableOpacity
                  style={s.backRow}
                  onPress={() => { setStep("form"); setOtpVal(""); setDevOtp(undefined); setCountdown(0); }}
                  activeOpacity={0.7}
                >
                  <Text style={s.backArr}>←</Text>
                  <Text style={s.backTxt}>Back</Text>
                </TouchableOpacity>

                <Text style={s.otpTitle}>Verify OTP</Text>
                <Text style={s.otpSub}>
                  OTP sent to{" "}
                  <Text style={{ fontWeight:"700", color:NAVY }}>
                    +91 {phone.slice(0, 5)} {phone.slice(5)}
                  </Text>
                </Text>

                {devOtp && <DevOtpBanner code={devOtp} />}

                <OtpInput value={otpVal} onChange={setOtpVal} autoFocus disabled={loading} />

                {/* Resend */}
                <View style={s.resendRow}>
                  {countdown > 0
                    ? <Text style={s.resendTimer}>Resend OTP in <Text style={{ fontWeight:"700" }}>{countdown}s</Text></Text>
                    : <TouchableOpacity onPress={handleResend} activeOpacity={0.7}>
                        <Text style={s.resendLink}>Resend OTP</Text>
                      </TouchableOpacity>
                  }
                </View>

                <View style={{ marginTop:16 }}>
                  <PrimaryBtn
                    label={tab === "login" ? "Verify & Login  →" : "Verify & Create Account  →"}
                    onPress={handleVerifyOtp}
                    loading={loading}
                    disabled={anyBusy}
                  />
                </View>
              </Animated.View>
            )}
          </View>

          <Text style={s.footer}>Secure sign-in 🔒  IPO Mint</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

/* ═══════════════════════════════════════════════════
   STYLES
═══════════════════════════════════════════════════ */
const s = StyleSheet.create({
  root:  { flex:1 },
  scroll:{ paddingHorizontal:20, flexGrow:1 },

  brand:    { alignItems:"center", marginBottom:28 },
  wordmark: { width: Math.min(W * 0.62, 240), height: 50 },
  tagline:  { fontSize:13, color:MUTED, marginTop:8, letterSpacing:0.2 },

  card: {
    backgroundColor:"#FFFFFF",
    borderRadius:22,
    padding:24,
    shadowColor:"#000",
    shadowOpacity:0.14,
    shadowRadius:24,
    shadowOffset:{ width:0, height:8 },
    elevation:8,
  },

  terms: { textAlign:"center", color:MUTED, fontSize:12, marginTop:18, lineHeight:18 },
  link:  { color:GREEN, fontWeight:"700" },
  footer:{ textAlign:"center", color:MUTED, fontSize:12, marginTop:28 },

  /* OTP step */
  backRow:  { flexDirection:"row", alignItems:"center", gap:6, marginBottom:20 },
  backArr:  { fontSize:20, color:NAVY, fontWeight:"700" },
  backTxt:  { fontSize:14, color:MUTED, fontWeight:"600" },
  otpTitle: { fontSize:22, fontWeight:"800", color:TEXT, marginBottom:6 },
  otpSub:   { fontSize:14, color:MUTED, marginBottom:16, lineHeight:20 },
  resendRow:   { alignItems:"center", marginTop:14 },
  resendTimer: { color:MUTED, fontSize:13 },
  resendLink:  { color:GREEN, fontSize:14, fontWeight:"700" },
});
