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
  emojiWrap: { width:60, height:60, borderRadius:30, backgroundColor:MUTED_BG, alignItems:"center", justifyContent:"center", marginBottom:14 },
  emoji:     { fontSize:28 },
  title:     { fontSize:18, fontWeight:"800", color:TEXT, textAlign:"center", marginBottom:8 },
  body:      { fontSize:14, color:MUTED, textAlign:"center", lineHeight:21, marginBottom:22 },
  btns:      { flexDirection:"row", gap:10, width:"100%" },
  secBtn:    { flex:1, paddingVertical:13, borderRadius:14, borderWidth:1.5, borderColor:BORDER, alignItems:"center" },
  secTxt:    { fontSize:14, fontWeight:"700", color:NAVY },
  priBtn:    { flex:1, paddingVertical:13, borderRadius:14, alignItems:"center" },
  priTxt:    { fontSize:14, fontWeight:"800", color:"#fff" },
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
   SUCCESS OVERLAY
═══════════════════════════════════════════════════ */
/* Checkmark path: M22,52 L42,72 L78,32  ≈ 90 units total dash length */
const CHECK_DASH = 92;

interface SuccessOverlayProps {
  visible:  boolean;
  title:    string;
  subtitle: string;
  onDone:   () => void;
}

function SuccessOverlay({ visible, title, subtitle, onDone }: SuccessOverlayProps) {
  const backdropOp = useSharedValue(0);
  const circleSc   = useSharedValue(0.4);
  const circleOp   = useSharedValue(0);
  const dashOffset = useSharedValue(CHECK_DASH);
  const textOp     = useSharedValue(0);
  const r1Sc       = useSharedValue(1);
  const r1Op       = useSharedValue(0.35);
  const r2Sc       = useSharedValue(1);
  const r2Op       = useSharedValue(0.2);

  useEffect(() => {
    if (!visible) return;

    /* 1 — backdrop fade-in (150ms) */
    backdropOp.value = withTiming(1, { duration: 150 });

    /* 2 — circle pops in */
    circleOp.value = withTiming(1, { duration: 120 });
    circleSc.value = withDelay(60, withSpring(1, { damping: 13, stiffness: 210 }));

    /* 3 — two ripple rings expand outward */
    r1Sc.value = withDelay(160, withTiming(2.2, { duration: 720, easing: Easing.out(Easing.quad) }));
    r1Op.value = withDelay(160, withTiming(0,   { duration: 720 }));
    r2Sc.value = withDelay(320, withTiming(2.2, { duration: 720, easing: Easing.out(Easing.quad) }));
    r2Op.value = withDelay(320, withTiming(0,   { duration: 720 }));

    /* 4 — checkmark draws (stroke-dash unwinds) */
    dashOffset.value = withDelay(260, withTiming(0, { duration: 400, easing: Easing.out(Easing.ease) }));

    /* 5 — title + subtitle fade in */
    textOp.value = withDelay(540, withTiming(1, { duration: 300 }));

    /* 6 — hold 800ms then fade out → navigate */
    const nav = setTimeout(() => {
      backdropOp.value = withTiming(0, { duration: 230 });
      setTimeout(onDone, 250);
    }, 1520);

    return () => clearTimeout(nav);
  }, [visible]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropOp.value }));
  const circleStyle   = useAnimatedStyle(() => ({
    opacity: circleOp.value,
    transform: [{ scale: circleSc.value }],
  }));
  const textStyle     = useAnimatedStyle(() => ({ opacity: textOp.value }));
  const r1Style       = useAnimatedStyle(() => ({
    opacity: r1Op.value, transform: [{ scale: r1Sc.value }],
  }));
  const r2Style       = useAnimatedStyle(() => ({
    opacity: r2Op.value, transform: [{ scale: r2Sc.value }],
  }));
  const checkProps = useAnimatedProps(() => ({
    strokeDashoffset: dashOffset.value,
  }));

  return (
    <Modal visible={visible} transparent animationType="none" statusBarTranslucent>
      <Animated.View style={[sv.backdrop, backdropStyle]}>
        <View style={sv.center}>
          {/* Ripple rings */}
          <Animated.View style={[sv.ripple, r1Style]} />
          <Animated.View style={[sv.ripple, r2Style]} />

          {/* Green circle with SVG checkmark */}
          <Animated.View style={[sv.circle, circleStyle]}>
            <Svg width={88} height={88} viewBox="0 0 100 100">
              <AnimatedPath
                d="M 22 52 L 42 72 L 78 32"
                stroke="#FFFFFF"
                strokeWidth={7.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                strokeDasharray={`${CHECK_DASH} ${CHECK_DASH}`}
                animatedProps={checkProps}
              />
            </Svg>
          </Animated.View>

          {/* Title + subtitle */}
          <Animated.View style={[sv.textBox, textStyle]}>
            <Text style={sv.title}>{title}</Text>
            <Text style={sv.subtitle}>{subtitle}</Text>
          </Animated.View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const sv = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(11,26,46,0.68)",
    alignItems: "center",
    justifyContent: "center",
  },
  center: { alignItems: "center" },
  ripple: {
    position: "absolute",
    width: 130,
    height: 130,
    borderRadius: 65,
    borderWidth: 2,
    borderColor: GREEN,
    backgroundColor: "transparent",
  },
  circle: {
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: GREEN,
    shadowOpacity: 0.55,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 8 },
    elevation: 16,
  },
  textBox: { marginTop: 28, alignItems: "center", gap: 6 },
  title:   { fontSize: 20, fontWeight: "800", color: "#FFFFFF", letterSpacing: 0.2 },
  subtitle:{ fontSize: 15, fontWeight: "500", color: "rgba(255,255,255,0.78)" },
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

  /* success overlay */
  const [successVisible,  setSuccessVisible]  = useState(false);
  const [successTitle,    setSuccessTitle]    = useState("");
  const [successSubtitle, setSuccessSubtitle] = useState("");

  /* toast */
  const [toastState, setToastState] = useState<ToastState>({ visible:false, msg:"", kind:"error" });

  /* modal */
  const [modalCfg, setModalCfg] = useState<ModalCfg>(EMPTY_MODAL);

  /* input refs for focus management */
  const nameRef  = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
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

  /* ── Tab switch: preserve phone, no auto-focus (keyboard opens on explicit tap only) ── */
  function switchTab(t: Tab, _autoFocusField?: "name" | "phone") {
    setTab(t);
    setStep("form");
    setFieldErrs({});
    setOtpVal("");
    setDevOtp(undefined);
    setCountdown(0);
    closeModal();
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
        setModalCfg({
          visible:         true,
          emoji:           "🔍",
          title:           "No Account Found",
          body:            "No account is linked to this mobile number.\nWould you like to create one?",
          primaryLabel:    "Create Account",
          primaryAction:   () => {
            closeModal();
            setSignupPhone(loginPhone); // carry the number over
            switchTab("signup", "name"); // focus the name field
          },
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
          primaryAction:   () => {
            closeModal();
            setLoginPhone(signupPhone); // carry the number over
            switchTab("login", "phone"); // focus the phone field
          },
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

  /* ── Verify OTP ── */
  async function handleVerifyOtp() {
    if (otpVal.length !== 6) { showToast("Please enter the 6-digit OTP"); return; }
    setLoading(true);
    const phone = tab === "login" ? loginPhone : signupPhone;
    try {
      if (tab === "login") {
        await verifyLogin(phone, otpVal);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setSuccessTitle("Login Successful");
        setSuccessSubtitle("Welcome back!");
      } else {
        await registerNew(phone, otpVal, signupName.trim());
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setSuccessTitle("Account Created Successfully");
        setSuccessSubtitle("Welcome to IPO Mint!");
      }
      setSuccessVisible(true);
    } catch (err: any) {
      showToast(err.message ?? "Incorrect OTP. Please try again.");
      setOtpVal("");
    } finally {
      setLoading(false);
    }
  }

  function handleSuccessDone() {
    setSuccessVisible(false);
    router.replace("/(tabs)");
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
      <AlertModal cfg={modalCfg} />
      <SuccessOverlay
        visible={successVisible}
        title={successTitle}
        subtitle={successSubtitle}
        onDone={handleSuccessDone}
      />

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

  terms: { textAlign:"center", color:MUTED, fontSize:12, lineHeight:18 },
  link:  { color:GREEN, fontWeight:"700" },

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
