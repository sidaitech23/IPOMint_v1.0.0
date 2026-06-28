import { Feather, FontAwesome5 } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Easing,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import { useDrawer } from "@/context/DrawerContext";
import { useAuth } from "@/context/AuthContext";

const ipoMintLogo = require("@/assets/images/ipo-mint-logo.png");

const DRAWER_WIDTH = Math.min(Dimensions.get("window").width * 0.88, 340);
const APP_VERSION = "1.0.0 (1)";
const GREEN       = "#16A34A";
const GREEN_DARK  = "#15803D";
const NAVY        = "#0B1A2E";

const SOCIAL_LINKS: { icon: string; color: string; url: string }[] = [
  { icon: "facebook",  color: "#1877F2", url: "https://facebook.com" },
  { icon: "instagram", color: "#E1306C", url: "https://instagram.com" },
  { icon: "twitter",   color: "#000000", url: "https://x.com" },
  { icon: "telegram",  color: "#2AABEE", url: "https://telegram.org" },
  { icon: "whatsapp",  color: "#25D366", url: "https://whatsapp.com" },
];

type MenuAction =
  | "home"
  | "news"
  | "notifications"
  | "upgrade"
  | "faq"
  | "contact"
  | "about"
  | "share"
  | "rate"
  | "privacy"
  | "terms"
  | "signout"
  | "admin"
  | "website";

interface MenuItem {
  icon: string;
  label: string;
  action: MenuAction;
  danger?: boolean;
}

interface Section {
  title: string;
  items: MenuItem[];
}

const BASE_SECTIONS: Section[] = [
  {
    title: "General",
    items: [
      { icon: "bell",       label: "Notification Settings", action: "notifications" },
      { icon: "file-text",  label: "News",                  action: "news" },
      { icon: "star",       label: "Upgrade to Pro",        action: "upgrade" },
    ],
  },
  {
    title: "Share",
    items: [
      { icon: "share-2",   label: "Share App", action: "share" },
      { icon: "thumbs-up", label: "Rate App",  action: "rate" },
    ],
  },
  {
    title: "Help & Support",
    items: [
      { icon: "message-square", label: "Contact Us",        action: "contact" },
      { icon: "info",           label: "About Us",          action: "about" },
      { icon: "file-text",      label: "Terms & Conditions", action: "terms" },
      { icon: "shield",         label: "Privacy Policy",    action: "privacy" },
      { icon: "help-circle",    label: "FAQs",              action: "faq" },
    ],
  },
  {
    title: "Account",
    items: [
      { icon: "log-out", label: "Sign Out", action: "signout", danger: true },
    ],
  },
];

/* ── Premium Sign Out Modal ─────────────────────────────────────────────── */

interface SignOutModalProps {
  visible:   boolean;
  onCancel:  () => void;
  onConfirm: () => void;
  loading:   boolean;
}

function SignOutModal({ visible, onCancel, onConfirm, loading }: SignOutModalProps) {
  const backdropAnim = useRef(new Animated.Value(0)).current;
  const cardAnim     = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.parallel([
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
          easing: Easing.out(Easing.ease),
        }),
        Animated.spring(cardAnim, {
          toValue: 1,
          useNativeDriver: true,
          damping: 20,
          stiffness: 260,
          mass: 0.8,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(backdropAnim, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(cardAnim, {
          toValue: 0,
          duration: 160,
          useNativeDriver: true,
          easing: Easing.in(Easing.ease),
        }),
      ]).start(() => setMounted(false));
    }
  }, [visible]);

  if (!mounted && !visible) return null;

  const cardStyle = {
    opacity:   cardAnim,
    transform: [
      { scale: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [0.88, 1] }) },
      { translateY: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) },
    ],
  };

  return (
    <Modal visible={mounted} transparent animationType="none" statusBarTranslucent onRequestClose={onCancel}>
      <TouchableWithoutFeedback onPress={loading ? undefined : onCancel}>
        <Animated.View style={[so.backdrop, { opacity: backdropAnim }]} />
      </TouchableWithoutFeedback>

      <View style={so.center} pointerEvents="box-none">
        <Animated.View style={[so.card, cardStyle]}>
          {/* Icon badge */}
          <View style={so.iconWrap}>
            <View style={so.iconCircle}>
              <Feather name="log-out" size={26} color="#EF4444" />
            </View>
          </View>

          {/* Title */}
          <Text style={so.title}>Sign Out</Text>

          {/* Message */}
          <Text style={so.message}>
            Are you sure you want to sign out of your IPO Mint account?
          </Text>

          {/* Buttons */}
          <View style={so.btnRow}>
            {/* Cancel */}
            <Pressable
              style={({ pressed }) => [so.btn, so.btnCancel, pressed && { opacity: 0.75 }]}
              onPress={onCancel}
              disabled={loading}
            >
              <Text style={so.btnCancelText}>Cancel</Text>
            </Pressable>

            {/* Sign Out */}
            <Pressable
              style={({ pressed }) => [so.btn, so.btnPrimary, pressed && { opacity: 0.85 }]}
              onPress={onConfirm}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Feather name="log-out" size={15} color="#fff" style={{ marginRight: 6 }} />
                  <Text style={so.btnPrimaryText}>Sign Out</Text>
                </>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const so = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(11,26,46,0.72)",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#ffffff",
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 24,
    alignItems: "center",
    shadowColor: NAVY,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.18,
    shadowRadius: 32,
    elevation: 24,
  },
  iconWrap: {
    marginBottom: 18,
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: "#FEF2F2",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#FECACA",
  },
  title: {
    fontSize: 20,
    fontFamily: "Inter_700Bold",
    color: NAVY,
    marginBottom: 10,
    textAlign: "center",
  },
  message: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "#6B7280",
    textAlign: "center",
    lineHeight: 21,
    marginBottom: 26,
    paddingHorizontal: 4,
  },
  btnRow: {
    flexDirection: "row",
    gap: 12,
    width: "100%",
  },
  btn: {
    flex: 1,
    height: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
  },
  btnCancel: {
    backgroundColor: "#F9FAFB",
    borderWidth: 1.5,
    borderColor: "#E5E7EB",
  },
  btnCancelText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: "#374151",
  },
  btnPrimary: {
    backgroundColor: GREEN,
    shadowColor: GREEN,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
  btnPrimaryText: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
    color: "#ffffff",
  },
});

/* ── UserAvatar ─────────────────────────────────────────────────────────── */

function UserAvatar({ name, photoUrl, size = 60 }: { name: string; photoUrl?: string; size?: number }) {
  const initials = (name || "?")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  if (photoUrl) {
    return (
      <Image
        source={{ uri: photoUrl }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: GREEN,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: "#fff", fontSize: size * 0.35, fontFamily: "Inter_700Bold" }}>
        {initials}
      </Text>
    </View>
  );
}

/* ── SidebarDrawer ──────────────────────────────────────────────────────── */

export function SidebarDrawer() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isOpen, closeDrawer } = useDrawer();
  const { user, signOut } = useAuth();

  const translateX     = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const visible        = useRef(false);
  const [mounted, setMounted]             = useState(false);
  const [signOutVisible, setSignOutVisible] = useState(false);
  const [signOutLoading, setSignOutLoading] = useState(false);

  /* Build sections — insert Admin Panel if user is admin */
  const SECTIONS: Section[] = React.useMemo(() => {
    if (user?.role !== "admin") return BASE_SECTIONS;
    return [
      ...BASE_SECTIONS.slice(0, 1),
      {
        title: "Admin",
        items: [{ icon: "settings", label: "Admin Panel", action: "admin" as MenuAction }],
      },
      ...BASE_SECTIONS.slice(1),
    ];
  }, [user?.role]);

  useEffect(() => {
    if (isOpen && !visible.current) {
      visible.current = true;
      setMounted(true);
      Animated.parallel([
        Animated.spring(translateX, {
          toValue: 0,
          useNativeDriver: true,
          damping: 22,
          stiffness: 220,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (!isOpen && visible.current) {
      Animated.parallel([
        Animated.timing(translateX, {
          toValue: -DRAWER_WIDTH,
          duration: 220,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start(() => {
        visible.current = false;
        setMounted(false);
      });
    }
  }, [isOpen]);

  const handleAction = (action: MenuAction) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (action === "signout") {
      setSignOutVisible(true);
      return;
    }
    closeDrawer();
    switch (action) {
      case "home":
        setTimeout(() => router.push("/(tabs)"), 250);
        break;
      case "news":
        setTimeout(() => router.push("/(tabs)/news"), 250);
        break;
      case "admin": {
        const domain   = process.env.EXPO_PUBLIC_DOMAIN;
        const tokenStr = user?.token ?? "";
        const adminUrl = domain
          ? `https://${domain}/admin${tokenStr ? `?token=${tokenStr}` : ""}`
          : "/admin";
        Linking.openURL(adminUrl).catch(() => {});
        break;
      }
      case "share":
        Share.share({
          message: "Track Indian IPOs with IPO Mint: https://ipomint.app",
          url: "https://ipomint.app",
        }).catch(() => {});
        break;
      case "website":
        Linking.openURL("https://ipomint.app").catch(() => {});
        break;
      case "privacy":
        Linking.openURL("https://ipomint.app/privacy").catch(() => {});
        break;
      case "terms":
        Linking.openURL("https://ipomint.app/terms").catch(() => {});
        break;
      case "contact":
        Linking.openURL("mailto:support@ipomint.app").catch(() => {});
        break;
      case "upgrade":
        setTimeout(() => {}, 0); // coming soon — no Alert
        break;
      default:
        break;
    }
  };

  const handleSignOutConfirm = async () => {
    setSignOutLoading(true);
    /* Brief loading state for polished UX */
    await new Promise<void>((r) => setTimeout(r, 380));
    setSignOutVisible(false);
    setSignOutLoading(false);
    closeDrawer();
    await signOut();
  };

  const handleSignOutCancel = () => {
    if (signOutLoading) return;
    setSignOutVisible(false);
  };

  if (!mounted) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Drawer backdrop */}
      <TouchableWithoutFeedback onPress={closeDrawer}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} />
      </TouchableWithoutFeedback>

      <Animated.View
        style={[
          styles.drawer,
          {
            width: DRAWER_WIDTH,
            backgroundColor: colors.background,
            transform: [{ translateX }],
          },
        ]}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 24 },
          ]}
        >
          {/* Profile card */}
          {user ? (
            <View style={[styles.profileCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
              <UserAvatar name={user.name} photoUrl={user.photoUrl || undefined} size={56} />
              <View style={styles.profileInfo}>
                <Text style={[styles.profileName, { color: colors.foreground }]} numberOfLines={1}>
                  {user.name || "User"}
                </Text>
                <Text style={[styles.profileSub, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {user.phone || user.email || "—"}
                </Text>
                {user.role === "admin" && (
                  <View style={styles.adminBadge}>
                    <Text style={styles.adminBadgeText}>Admin</Text>
                  </View>
                )}
              </View>
            </View>
          ) : (
            <View style={[styles.profileCard, { backgroundColor: "#fff", borderColor: colors.border }]}>
              <View style={styles.avatarCircle}>
                <Image source={ipoMintLogo} style={styles.avatarLogo} resizeMode="contain" />
              </View>
              <View style={styles.profileInfo}>
                <Text style={[styles.profileName, { color: colors.foreground }]}>IPO Mint</Text>
                <Pressable onPress={() => handleAction("website")}>
                  <Text style={styles.profileLink}>view our website</Text>
                </Pressable>
              </View>
            </View>
          )}

          {/* Sectioned menu cards */}
          {SECTIONS.map((section) => (
            <View key={section.title} style={styles.sectionBlock}>
              <View style={[styles.cardWithHeader, { backgroundColor: "#fff", borderColor: colors.border }]}>
                <View style={styles.sectionHeaderRow}>
                  <View style={styles.sectionAccent} />
                  <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
                    {section.title}
                  </Text>
                </View>

                {section.items.map((item, idx) => (
                  <React.Fragment key={item.action}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.row,
                        { backgroundColor: pressed ? colors.muted : "transparent" },
                      ]}
                      onPress={() => handleAction(item.action)}
                    >
                      <View
                        style={[
                          styles.iconCircle,
                          { backgroundColor: item.danger ? "#FEF2F2" : colors.muted },
                        ]}
                      >
                        <Feather
                          name={item.icon as never}
                          size={17}
                          color={item.danger ? "#EF4444" : colors.mutedForeground}
                        />
                      </View>
                      <Text
                        style={[
                          styles.rowLabel,
                          { color: item.danger ? "#EF4444" : colors.foreground },
                        ]}
                      >
                        {item.label}
                      </Text>
                      <Feather
                        name="chevron-right"
                        size={17}
                        color={item.danger ? "#EF4444" : colors.mutedForeground}
                      />
                    </Pressable>
                    {idx < section.items.length - 1 && (
                      <View style={[styles.divider, { backgroundColor: colors.border }]} />
                    )}
                  </React.Fragment>
                ))}
              </View>
            </View>
          ))}

          {/* Social links */}
          <View style={styles.socialRow}>
            {SOCIAL_LINKS.map((s) => (
              <Pressable
                key={s.icon}
                onPress={() => Linking.openURL(s.url).catch(() => {})}
                style={[styles.socialBtn, { backgroundColor: s.color }]}
              >
                <FontAwesome5 name={s.icon} size={15} color="#fff" />
              </Pressable>
            ))}
          </View>

          <Text style={[styles.version, { color: colors.mutedForeground }]}>
            App Ver: {APP_VERSION}
          </Text>
        </ScrollView>
      </Animated.View>

      {/* Premium Sign Out confirmation modal */}
      <SignOutModal
        visible={signOutVisible}
        onCancel={handleSignOutCancel}
        onConfirm={handleSignOutConfirm}
        loading={signOutLoading}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  drawer: {
    position: "absolute",
    top: 0,
    left: 0,
    bottom: 0,
    shadowColor: "#000",
    shadowOffset: { width: 4, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 20,
  },
  scroll: {
    paddingHorizontal: 14,
    gap: 0,
  },
  profileCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 16,
  },
  avatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    padding: 10,
  },
  avatarLogo: {
    width: 44,
    height: 44,
  },
  profileInfo: {
    flex: 1,
    gap: 3,
  },
  profileName: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
  },
  profileSub: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  profileLink: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: GREEN,
    textDecorationLine: "underline",
  },
  adminBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#FEF9C3",
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    marginTop: 2,
  },
  adminBadgeText: {
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
    color: "#854D0E",
  },
  sectionBlock: {
    marginBottom: 16,
  },
  cardWithHeader: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: "hidden",
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 10,
  },
  sectionAccent: {
    width: 4,
    height: 22,
    borderRadius: 2,
    backgroundColor: GREEN,
  },
  sectionTitle: {
    fontSize: 15,
    fontFamily: "Inter_700Bold",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderTopWidth: 1,
    borderTopColor: "#EFF6F2",
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: {
    flex: 1,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  divider: {
    height: 0,
  },
  socialRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
    marginBottom: 12,
    justifyContent: "center",
  },
  socialBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  version: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
  },
});
