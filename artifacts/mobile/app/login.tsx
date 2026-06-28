import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  Dimensions, StatusBar, Image, Modal,
} from "react-native";
import Animated, {
  useSharedValue, useAnimatedStyle, withSpring, withTiming,
  FadeIn, interpolate, Extrapolation,
  withDelay, Easing, useAnimatedProps,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";

const { width: W, height: H } = Dimensions.get("window");

/* Animated SVG path — created once at module level */
const AnimatedPath = Animated.createAnimatedComponent(Path);

/* ── Responsive breakpoints ─────────────────────────────────────────────────── */
const SMALL    = H < 700;   // e.g. SE, short Android
const MEDIUM   = H < 820;   // most Android flagships

const INPUT_PV = SMALL ? 11 : MEDIUM ? 13 : 15;   // input paddingVertical
const BTN_H    = SMALL ? 50 : 54;                  // button height
const CARD_PAD = SMALL ? 16 : 22;                  // card padding
const SEG_MB   = SMALL ? 12 : 18;                  // tabs margin bottom
const FIELD_MB = SMALL ? 8  : 12;                  // between fields
const OR_MV    = SMALL ? 8  : 14;                  // or-divider vertical margin
const LOGO_H   = SMALL ? 36 : MEDIUM ? 42 : 48;   // logo image height
const TOP_PAD  = SMALL ? 0  : MEDIUM ? 8  : 16;   // extra below status bar (trimmed 16-20px)
const BTM_PAD  = SMALL ? 8  : 16;                  // extra above safe-area bottom (footer is outside KAV)
const BRAND_MB = SMALL ? 12 : MEDIUM ? 18 : 24;   // brand → card gap
const TERMS_MT = SMALL ? 10 : 16;                  // terms top margin

/* ── Brand tokens ───────────────────────────────────────────────────────────── */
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
   PREMIUM DIALOG  (Success · Info · Warning · Error)
═══════════════════════════════════════════════════ */
type DialogVariant = "success" | "info" | "warning" | "error";

interface DialogCfg {
  visible:        boolean;
  variant:        DialogVariant;
  title:          string;
  message:        string;
  primaryLabel:   string;
  onPrimary:      () => void;
  secondaryLabel?: string;
  onSecondary?:   () => void;
}

const CARD_CHECK = 65; /* strokeDash length for small badge checkmark */

const VARIANT_STYLE: Record<DialogVariant, { bg: string; icon: string; iconSize: number }> = {
  success: { bg: "#16A34A", icon: "check",           iconSize: 28 },
  info:    { bg: "#2563EB", icon: "info",             iconSize: 26 },
  warning: { bg: "#F59E0B", icon: "alert-triangle",  iconSize: 24 },
  error:   { bg: "#EF4444", icon: "alert-circle",    iconSize: 26 },
};

function PremiumDialog({ cfg }: { cfg: DialogCfg }) {
  const backdropOp = useSharedValue(0);
  const cardSc     = useSharedValue(0.85);
  const cardOp     = useSharedValue(0);
  const badgeSc    = useSharedValue(0.3);
  const checkDash  = useSharedValue(CARD_CHECK);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (cfg.visible) {
      setMounted(true);
      backdropOp.value = withTiming(1, { duration: 200 });
      cardSc.value     = withDelay(40, withSpring(1, { damping: 20, stiffness: 270, mass: 0.85 }));
      cardOp.value     = withTiming(1, { duration: 180 });
      badgeSc.value    = withDelay(160, withSpring(1, { damping: 13, stiffness: 280 }));
      if (cfg.variant === "success") {
        checkDash.value = CARD_CHECK;
        checkDash.value = withDelay(300, withTiming(0, { duration: 400, easing: Easing.out(Easing.ease) }));
      }
    } else {
      backdropOp.value = withTiming(0, { duration: 160 });
      cardSc.value     = withTiming(0.92, { duration: 130, easing: Easing.in(Easing.ease) });
      cardOp.value     = withTiming(0,    { duration: 150 });
      const t = setTimeout(() => {
        setMounted(false);
        badgeSc.value   = 0.3;
        checkDash.value = CARD_CHECK;
      }, 165);
      return () => clearTimeout(t);
    }
  }, [cfg.visible]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropOp.value }));
  const cardStyle     = useAnimatedStyle(() => ({
    opacity: cardOp.value,
    transform: [{ scale: cardSc.value }],
  }));
  const badgeStyle    = useAnimatedStyle(() => ({
    transform: [{ scale: badgeSc.value }],
  }));
  const checkProps    = useAnimatedProps(() => ({
    strokeDashoffset: checkDash.value,
  }));

  if (!mounted && !cfg.visible) return null;

  const vs = VARIANT_STYLE[cfg.variant];

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={() => {}}>
      <Animated.View style={[pd.backdrop, backdropStyle]} pointerEvents="none" />
      <View style={pd.center} pointerEvents="box-none">
        <Animated.View style={[pd.card, cardStyle]}>

          {/* Colored icon badge */}
          <Animated.View style={[pd.badge, { backgroundColor: vs.bg }, badgeStyle]}>
            {cfg.variant === "success" ? (
              <Svg width={44} height={44} viewBox="0 0 50 50">
                <AnimatedPath
                  d="M 10 26 L 21 37 L 40 14"
                  stroke="#fff"
                  strokeWidth={4.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                  strokeDasharray={`${CARD_CHECK} ${CARD_CHECK}`}
                  animatedProps={checkProps}
                />
              </Svg>
            ) : (
              <Feather name={vs.icon as never} size={vs.iconSize} color="#fff" />
            )}
          </Animated.View>

          {/* Title */}
          <Text style={pd.title}>{cfg.title}</Text>

          {/* Message */}
          <Text style={pd.message}>{cfg.message}</Text>

          {/* Buttons */}
          <View style={pd.btnRow}>
            {cfg.secondaryLabel ? (
              <Pressable
                style={({ pressed }) => [pd.btn, pd.btnCancel, pressed && { opacity: 0.75 }]}
                onPress={cfg.onSecondary}
              >
                <Text style={pd.btnCancelTxt}>{cfg.secondaryLabel}</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={({ pressed }) => [
                pd.btn,
                pd.btnPrimary,
                { backgroundColor: vs.bg },
                !cfg.secondaryLabel && { flex: 1 },
                pressed && { opacity: 0.85 },
              ]}
              onPress={cfg.onPrimary}
            >
              <Text style={pd.btnPrimaryTxt}>{cfg.primaryLabel}</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const pd = StyleSheet.create({
  backdrop:     { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(11,26,46,0.70)" },
  center:       { flex:1, alignItems:"center", justifyContent:"center", paddingHorizontal:28 },
  card:         { width:"100%", maxWidth:360, backgroundColor:"#fff", borderRadius:24, paddingHorizontal:24, paddingTop:28, paddingBottom:24, alignItems:"center", shadowColor:NAVY, shadowOffset:{width:0,height:12}, shadowOpacity:0.20, shadowRadius:36, elevation:24 },
  badge:        { width:72, height:72, borderRadius:36, alignItems:"center", justifyContent:"center", marginBottom:18 },
  title:        { fontSize:20, fontFamily:"Inter_700Bold", color:NAVY, textAlign:"center", marginBottom:10 },
  message:      { fontSize:14, fontFamily:"Inter_400Regular", color:MUTED, textAlign:"center", lineHeight:22, marginBottom:26, paddingHorizontal:4 },
  btnRow:       { flexDirection:"row", gap:12, width:"100%" },
  btn:          { flex:1, height:50, borderRadius:14, alignItems:"center", justifyContent:"center" },
  btnCancel:    { backgroundColor:"#F9FAFB", borderWidth:1.5, borderColor:"#E5E7EB" },
  btnCancelTxt: { fontSize:15, fontFamily:"Inter_600SemiBold", color:"#374151" },
  btnPrimary:   { shadowOffset:{width:0,height:4}, shadowOpacity:0.30, shadowRadius:10, elevation:6 },
  btnPrimaryTxt:{ fontSize:15, fontFamily:"Inter_600SemiBold", color:"#fff" },
});

/* ═══════════════════════════════════════════════════
   SEGMENTED TABS
═══════════════════════════════════════════════════ */
function SegmentedTabs({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const pill      = useSharedValue(tab === "login" ? 0 : 1);
  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(pill.value, [0, 1], [2, (W - 40 - 48) / 2 - 2], Extrapolation.CLAMP) }],
  }));

  /* Sync pill when parent switches tab programmatically (e.g. from modal) */
  useEffect(() => {
    pill.value = withSpring(tab === "login" ? 0 : 1, { damping: 20, stiffness: 260 });
  }, [tab]);

  function press(t: Tab) {
    pill.value = withSpring(t === "login" ? 0 : 1, { damping: 20, stiffness: 260 });
    onChange(t);
  }

  return (
    <View style={[seg.wrap, { marginBottom: SEG_MB }]}>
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
  wrap:        { flexDirection:"row", backgroundColor:MUTED_BG, borderRadius:14, padding:2, position:"relative" },
  pill:        { position:"absolute", top:2, bottom:2, width:"50%", borderRadius:12, backgroundColor:"#fff", shadowColor:NAVY, shadowOpacity:0.08, shadowRadius:6, shadowOffset:{width:0,height:2}, elevation:3 },
  btn:         { flex:1, paddingVertical:11, alignItems:"center" },
  label:       { fontSize:15, fontWeight:"600", color:MUTED },
  labelActive: { color:TEXT, fontWeight:"700" },
});

/* ═══════════════════════════════════════════════════
   LABELED INPUT  (shared)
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
    <View style={[fi.wrap, { marginBottom: FIELD_MB }]}>
      <Text style={fi.label}>{label}</Text>
      <View style={[fi.box, { borderColor }]}>
        <TextInput
          ref={inputRef as React.RefObject<TextInput>}
          style={[fi.input, { paddingVertical: INPUT_PV }]}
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
  wrap:  { },
  label: { fontSize:13, fontWeight:"600", color:NAVY, marginBottom:5 },
  box:   { flexDirection:"row", alignItems:"center", borderWidth:1.5, borderRadius:14, backgroundColor:BG, overflow:"hidden" },
  input: { flex:1, paddingHorizontal:16, fontSize:15, color:TEXT, fontWeight:"500" },
  err:   { fontSize:12, color:ERROR, marginTop:3, marginLeft:2 },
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
    <View style={{ marginBottom: FIELD_MB }}>
      <Text style={fi.label}>Mobile Number</Text>
      <View style={[fi.box, { borderColor }]}>
        <View style={ph.prefix}><Text style={[ph.pfx, { paddingVertical: INPUT_PV }]}>🇮🇳  +91</Text></View>
        <View style={ph.div} />
        <TextInput
          ref={inputRef as React.RefObject<TextInput>}
          style={[fi.input, { flex:1, paddingVertical: INPUT_PV }]}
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
  prefix: { paddingHorizontal:14 },
  pfx:    { fontSize:14, fontWeight:"700", color:NAVY },
  div:    { width:1, height:26, backgroundColor:BORDER },
});

/* ═══════════════════════════════════════════════════
   OTP INPUT  — 6 individual boxes
═══════════════════════════════════════════════════ */
const OTP_LEN = 6;
const OTP_BOX_H = 64; // fixed — always enough room for 28px font

function OtpInput({ value, onChange, autoFocus, disabled }: {
  value: string; onChange: (v: string) => void;
  autoFocus?: boolean; disabled?: boolean;
}) {
  /* Measure the actual rendered container width so box sizes are always
     exact — no assumptions about card padding or screen size.            */
  const [containerW, setContainerW] = useState(0);
  const inputRefs = useRef<(TextInput | null)[]>([]);

  /* Adaptive gap: tighter on very narrow screens */
  const gap  = containerW > 0 && containerW < 260 ? 6 : 8;
  /* Box width: fill container exactly, clamped 34–58 px */
  const boxW = containerW > 0
    ? Math.min(58, Math.max(34, Math.floor((containerW - gap * (OTP_LEN - 1)) / OTP_LEN)))
    : undefined; // undefined → fall back to flex:1 until first layout pass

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

  /* Adapt font size for very narrow boxes (< 40px) */
  const fontSize = boxW !== undefined && boxW < 40 ? 22 : 28;

  return (
    <View
      style={[oi.row, { gap }]}
      onLayout={e => setContainerW(e.nativeEvent.layout.width)}
    >
      {Array.from({ length: OTP_LEN }, (_, i) => {
        const digit   = value[i] ?? "";
        const isFocus = value.length === i;
        return (
          <TextInput
            key={i}
            ref={el => { inputRefs.current[i] = el; }}
            style={[
              oi.box,
              { height: OTP_BOX_H, fontSize },
              /* exact width once measured; flex:1 on the first paint */
              boxW !== undefined ? { width: boxW } : { flex: 1 },
              digit   && oi.boxFilled,
              isFocus && oi.boxActive,
            ]}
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 6,
    /* stretch fills the card's content width — onLayout reads this exact value */
    alignSelf: "stretch",
  },
  box: {
    /* text */
    textAlign: "center",
    textAlignVertical: "center",
    fontWeight: "700",
    color: TEXT,
    /* box appearance */
    borderWidth: 1.5,
    borderColor: BORDER,
    borderRadius: 14,
    backgroundColor: BG,
    /* Android: remove internal font padding that causes clipping */
    includeFontPadding: false,
    padding: 0,
  },
  boxFilled: { borderColor: GREEN, backgroundColor: GREEN_LIGHT, color: GREEN_DARK },
  boxActive: { borderColor: GREEN, borderWidth: 2 },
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
        <View style={[pb.btn, { height: BTN_H, backgroundColor: active ? GREEN : "#9CA3AF" }]}>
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
  btn: { borderRadius:16, flexDirection:"row", alignItems:"center", justifyContent:"center" },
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
      <Animated.View style={[gb.btn, { height: BTN_H }, loading && { opacity:0.65 }]}>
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
  btn:     { borderRadius:16, borderWidth:1.5, borderColor:BORDER, backgroundColor:"#fff", flexDirection:"row", alignItems:"center", justifyContent:"center", gap:10, shadowColor:NAVY, shadowOpacity:0.05, shadowRadius:6, shadowOffset:{width:0,height:2}, elevation:2 },
  iconBox: { width:28, height:28, borderRadius:7, backgroundColor:MUTED_BG, alignItems:"center", justifyContent:"center", borderWidth:1, borderColor:BORDER },
  g:       { fontSize:16, fontWeight:"800", color:"#4285F4" },
  txt:     { fontSize:15, fontWeight:"700", color:NAVY },
});

/* ═══════════════════════════════════════════════════
   OR DIVIDER
═══════════════════════════════════════════════════ */
function OrDivider() {
  return (
    <View style={[dv.row, { marginVertical: OR_MV }]}>
      <View style={dv.line} />
      <Text style={dv.txt}>or</Text>
      <View style={dv.line} />
    </View>
  );
}
const dv = StyleSheet.create({
  row:  { flexDirection:"row", alignItems:"center", gap:12 },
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
  box:   { flexDirection:"row", alignItems:"center", backgroundColor:"#FEFCE8", borderRadius:12, padding:12, marginBottom:10, borderWidth:1.5, borderColor:"#FDE047", gap:10 },
  icon:  { fontSize:20 },
  label: { fontSize:12, fontWeight:"600", color:"#92400E", marginBottom:3 },
  code:  { fontSize:26, fontWeight:"800", color:"#78350F", letterSpacing:8 },
});

/* ═══════════════════════════════════════════════════
   SECURE FOOTER  (animated, professional)
═══════════════════════════════════════════════════ */
function ShieldCheckIcon({ size = 17, color = GREEN }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 2L3 6.5v5C3 16.65 6.96 21.45 12 23c5.04-1.55 9-6.35 9-11.5v-5L12 2z"
        stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"
      />
      <Path
        d="M9 12l2 2 4-4"
        stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round"
      />
    </Svg>
  );
}

function SecureFooter() {
  const ty = useSharedValue(8);
  const op = useSharedValue(0);

  useEffect(() => {
    ty.value = withDelay(240, withTiming(0,    { duration: 450, easing: Easing.out(Easing.ease) }));
    op.value = withDelay(240, withTiming(0.75, { duration: 450 }));
  }, []);

  const anim = useAnimatedStyle(() => ({
    transform: [{ translateY: ty.value }],
    opacity: op.value,
  }));

  return (
    <Animated.View style={[sft.row, anim]}>
      <ShieldCheckIcon size={17} color={GREEN} />
      <Text style={sft.secure}>Secure Sign-in</Text>
      <View style={sft.divider} />
      <Text style={sft.brand}>IPO Mint</Text>
    </Animated.View>
  );
}
const sft = StyleSheet.create({
  row:     { flexDirection:"row", alignItems:"center", justifyContent:"center", gap:8 },
  secure:  { fontSize:14, fontWeight:"500", color:NAVY, letterSpacing:0.1 },
  divider: { width:1, height:14, backgroundColor:MUTED, opacity:0.35, marginHorizontal:2 },
  brand:   { fontSize:14, fontWeight:"700", color:NAVY },
});


/* ═══════════════════════════════════════════════════
   HELPERS
═══════════════════════════════════════════════════ */
const EMPTY_DIALOG: DialogCfg = {
  visible: false, variant: "info", title: "", message: "",
  primaryLabel: "", onPrimary: () => {},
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

  /* fields — preserved across tab switches */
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

  /* premium dialog (success / info / warning / error) */
  const [dialogCfg, setDialogCfg] = useState<DialogCfg>(EMPTY_DIALOG);

  /* toast */
  const [toastState, setToastState] = useState<ToastState>({ visible:false, msg:"", kind:"error" });

  /* input refs for focus management */
  const nameRef  = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  /* suppress auto-nav while success dialog is showing so user can tap Continue */
  const showingSuccessRef = useRef(false);

  const showToast   = useCallback((msg: string, kind: ToastKind = "error") => {
    Haptics.notificationAsync(
      kind === "success"
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Error,
    ).catch(() => {});
    setToastState({ visible:true, msg, kind });
  }, []);

  const hideToast   = useCallback(() => setToastState(s => ({ ...s, visible:false })), []);
  const closeDialog = useCallback(() => setDialogCfg(d => ({ ...d, visible: false })), []);

  useEffect(() => {
    if (isAuthenticated && !showingSuccessRef.current) router.replace("/(tabs)");
  }, [isAuthenticated]);

  /* countdown */
  useEffect(() => {
    if (countdown <= 0) { if (timerRef.current) clearInterval(timerRef.current); return; }
    timerRef.current = setInterval(() => {
      setCountdown(c => { if (c <= 1) { clearInterval(timerRef.current!); return 0; } return c - 1; });
    }, 1000);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [countdown]);

  /* ── Tab switch: preserve phone, no auto-focus (keyboard opens on explicit tap only) ── */
  function switchTab(t: Tab, _autoFocusField?: "name" | "phone") {
    setTab(t);
    setStep("form");
    setFieldErrs({});
    setOtpVal("");
    setDevOtp(undefined);
    setCountdown(0);
    closeDialog();
    /* Intentionally NO auto-focus — keyboard must not open until user taps a field */
  }

  /* ── Continue (send OTP) ── */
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
        setDialogCfg({
          visible:        true,
          variant:        "warning",
          title:          "No Account Found",
          message:        "No IPO Mint account is linked to this mobile number.\nWould you like to create one?",
          primaryLabel:   "Create Account",
          onPrimary:      () => {
            closeDialog();
            setSignupPhone(loginPhone);
            switchTab("signup", "name");
          },
          secondaryLabel: "Cancel",
          onSecondary:    closeDialog,
        });
        return;
      }

      if (code === "already_registered") {
        setDialogCfg({
          visible:        true,
          variant:        "info",
          title:          "Account Already Exists",
          message:        "An account is already linked to this mobile number.\nPlease login instead.",
          primaryLabel:   "Login",
          onPrimary:      () => {
            closeDialog();
            setLoginPhone(signupPhone);
            switchTab("login", "phone");
          },
          secondaryLabel: "Cancel",
          onSecondary:    closeDialog,
        });
        return;
      }

      showToast(err.message ?? "Failed to send OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  /* ── Verify OTP ── */
  async function handleVerifyOtp() {
    if (otpVal.length !== 6) { showToast("Please enter the 6-digit OTP"); return; }
    setLoading(true);
    const phone = tab === "login" ? loginPhone : signupPhone;
    try {
      if (tab === "login") {
        await verifyLogin(phone, otpVal);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showingSuccessRef.current = true;
        setDialogCfg({
          visible:      true,
          variant:      "success",
          title:        "Login Successful",
          message:      "Welcome back! You have successfully logged in to IPO Mint.",
          primaryLabel: "Continue",
          onPrimary:    () => { showingSuccessRef.current = false; closeDialog(); router.replace("/(tabs)"); },
        });
      } else {
        await registerNew(phone, otpVal, signupName.trim());
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        showingSuccessRef.current = true;
        setDialogCfg({
          visible:      true,
          variant:      "success",
          title:        "Account Created Successfully",
          message:      "Your IPO Mint account has been created successfully. Welcome aboard!",
          primaryLabel: "Continue",
          onPrimary:    () => { showingSuccessRef.current = false; closeDialog(); router.replace("/(tabs)"); },
        });
      }
    } catch (err: any) {
      setDialogCfg({
        visible:      true,
        variant:      "error",
        title:        "Verification Failed",
        message:      err.message ?? "Incorrect OTP. Please try again.",
        primaryLabel: "Try Again",
        onPrimary:    () => { closeDialog(); setOtpVal(""); },
      });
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

  /* ── Phone setter (shared for both tabs) ── */
  function setPhone(t: string) {
    if (tab === "login") setLoginPhone(t);
    else setSignupPhone(t);
    setFieldErrs(e => ({ ...e, phone: "" }));
  }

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
      <PremiumDialog cfg={dialogCfg} />

      {/* ── KAV only wraps brand + card, NOT the footer ── */}
      <KeyboardAvoidingView
        style={{ flex:1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
      >
        <View style={[s.inner, {
          paddingTop: insets.top + TOP_PAD,
        }]}>

          {/* ── Brand + Card grouped so they stay visually connected ── */}
          <View style={s.mainGroup}>
            {/* Brand */}
            <View style={s.brand}>
              <Image source={logo} style={[s.wordmark, { height: LOGO_H }]} resizeMode="contain" />
              <Text style={s.tagline}>India's IPO Intelligence Platform</Text>
            </View>

            {/* Card */}
            <View style={[s.card, { padding: CARD_PAD }]}>

            {/* ─── FORM STEP ─── */}
            {step === "form" && (
              <Animated.View key="form" entering={FadeIn.duration(200)}>
                <SegmentedTabs tab={tab} onChange={t => switchTab(t)} />

                {/* Name field — Sign Up only */}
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
                      inputRef={nameRef}
                      onSubmitEditing={() => phoneRef.current?.focus()}
                    />
                  </Animated.View>
                )}

                {/* Phone */}
                <PhoneInput
                  value={phone}
                  onChange={setPhone}
                  error={fieldErrs.phone}
                  onSubmit={handleContinue}
                  editable={!anyBusy}
                  inputRef={tab === "login" ? phoneRef : undefined}
                />

                {/* Continue */}
                <PrimaryBtn
                  label="Continue  →"
                  onPress={handleContinue}
                  loading={loading}
                  disabled={anyBusy}
                />

                <OrDivider />
                <GoogleBtn onPress={handleGoogle} loading={gLoading} />
                <Text style={s.googleNote}>Google accounts are registered automatically</Text>

                <Text style={[s.terms, { marginTop: TERMS_MT }]}>
                  By continuing you agree to our{" "}
                  <Text style={s.link}>Terms</Text>
                  {" & "}
                  <Text style={s.link}>Privacy Policy</Text>
                </Text>
              </Animated.View>
            )}

            {/* ─── OTP STEP ─── */}
            {step === "otp" && (
              <Animated.View key="otp" entering={FadeIn.duration(200)}>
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

                <View style={s.resendRow}>
                  {countdown > 0
                    ? <Text style={s.resendTimer}>Resend OTP in <Text style={{ fontWeight:"700" }}>{countdown}s</Text></Text>
                    : <TouchableOpacity onPress={handleResend} activeOpacity={0.7}>
                        <Text style={s.resendLink}>Resend OTP</Text>
                      </TouchableOpacity>
                  }
                </View>

                <View style={{ marginTop:14 }}>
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
          </View>{/* end mainGroup */}
        </View>
      </KeyboardAvoidingView>

      {/* Footer OUTSIDE KeyboardAvoidingView — never moves with keyboard */}
      <View style={[s.footerWrap, { paddingBottom: insets.bottom + BTM_PAD }]}>
        <SecureFooter />
      </View>
    </View>
  );
}

/* ═══════════════════════════════════════════════════
   STYLES
═══════════════════════════════════════════════════ */
const s = StyleSheet.create({
  root:  { flex:1 },

  /* Flex column — brand+card only; footer is outside KAV */
  inner: {
    flex: 1,
    paddingHorizontal: 20,
    justifyContent: "center",   // center brand+card vertically in remaining space
  },

  footerWrap: {
    alignItems: "center",
    paddingTop: 12,
  },

  /* Brand + Card sit close together; footer is pushed to bottom by space-between */
  mainGroup: {
    gap: SMALL ? 22 : MEDIUM ? 28 : 34,   // tagline → card: 28–34px
  },

  brand:    { alignItems:"center" },
  wordmark: { width: Math.min(W * 0.60, 230) },
  tagline:  { fontSize:13, color:MUTED, marginTop:8, letterSpacing:0.2 }, // logo→tagline: 8px

  card: {
    backgroundColor:"#FFFFFF",
    borderRadius:22,
    /* Premium soft shadow — matches Groww / INDmoney style */
    shadowColor:"#14281E",
    shadowOpacity:0.10,
    shadowRadius:40,
    shadowOffset:{ width:0, height:12 },
    elevation:10,
  },

  terms:      { textAlign:"center", color:MUTED, fontSize:12, lineHeight:18 },
  link:       { color:GREEN, fontWeight:"700" },
  googleNote: { textAlign:"center", color:MUTED, fontSize:12, marginTop:6 },

  /* OTP step */
  backRow:  { flexDirection:"row", alignItems:"center", gap:6, marginBottom:16 },
  backArr:  { fontSize:20, color:NAVY, fontWeight:"700" },
  backTxt:  { fontSize:14, color:MUTED, fontWeight:"600" },
  otpTitle: { fontSize:21, fontWeight:"800", color:TEXT, marginBottom:5 },
  otpSub:   { fontSize:14, color:MUTED, marginBottom:14, lineHeight:20 },
  resendRow:   { alignItems:"center", marginTop:12 },
  resendTimer: { color:MUTED, fontSize:13 },
  resendLink:  { color:GREEN, fontSize:14, fontWeight:"700" },
});
