import { Feather, FontAwesome5 } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import React, { useEffect, useRef } from "react";
import {
  Alert,
  Animated,
  Dimensions,
  Linking,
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

const DRAWER_WIDTH = Math.min(Dimensions.get("window").width * 0.84, 320);
const APP_VERSION = "1.0.0 (1)";
const PROFILE_PURPLE = "#6C5CE7";

const SOCIAL_LINKS: { icon: string; color: string; url: string }[] = [
  { icon: "facebook", color: "#1877F2", url: "https://facebook.com" },
  { icon: "instagram", color: "#E1306C", url: "https://instagram.com" },
  { icon: "twitter", color: "#000000", url: "https://x.com" },
  { icon: "telegram", color: "#2AABEE", url: "https://telegram.org" },
  { icon: "whatsapp", color: "#25D366", url: "https://whatsapp.com" },
];

type MenuAction =
  | "home"
  | "accounts"
  | "orders"
  | "buybacks"
  | "upgrade"
  | "ipo-list"
  | "sub-list"
  | "faq"
  | "settings"
  | "contact"
  | "share"
  | "privacy"
  | "terms"
  | "logout";

interface MenuItem {
  icon: string;
  label: string;
  action: MenuAction;
  highlight?: boolean;
}

const MENU_ITEMS: MenuItem[] = [
  { icon: "home", label: "Home", action: "home" },
  { icon: "user", label: "Accounts", action: "accounts" },
  { icon: "list", label: "Orders / Bids", action: "orders" },
  { icon: "refresh-cw", label: "Buyback", action: "buybacks" },
  { icon: "star", label: "Upgrade to Pro (ad-free)", action: "upgrade", highlight: true },
];

const REPORTS_ITEMS: MenuItem[] = [
  { icon: "layers", label: "IPO List (Year-wise)", action: "ipo-list" },
  { icon: "trending-up", label: "Subscription (Year-wise)", action: "sub-list" },
];

const OTHER_ITEMS: MenuItem[] = [
  { icon: "help-circle", label: "FAQs", action: "faq" },
  { icon: "settings", label: "Settings", action: "settings" },
  { icon: "message-square", label: "Contact Us", action: "contact" },
  { icon: "share-2", label: "Share with Friends", action: "share" },
  { icon: "shield", label: "Privacy Policy", action: "privacy" },
  { icon: "file-text", label: "Terms and Conditions", action: "terms" },
  { icon: "log-out", label: "Logout", action: "logout" },
];

export function SidebarDrawer() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { isOpen, closeDrawer } = useDrawer();

  const translateX = useRef(new Animated.Value(-DRAWER_WIDTH)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const visible = useRef(false);
  const [mounted, setMounted] = React.useState(false);

  useEffect(() => {
    if (isOpen && !visible.current) {
      visible.current = true;
      setMounted(true);
      Animated.parallel([
        Animated.spring(translateX, { toValue: 0, useNativeDriver: true, damping: 22, stiffness: 220 }),
        Animated.timing(backdropOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    } else if (!isOpen && visible.current) {
      Animated.parallel([
        Animated.timing(translateX, { toValue: -DRAWER_WIDTH, duration: 220, useNativeDriver: true }),
        Animated.timing(backdropOpacity, { toValue: 0, duration: 200, useNativeDriver: true }),
      ]).start(() => {
        visible.current = false;
        setMounted(false);
      });
    }
  }, [isOpen]);

  const handleAction = (action: MenuAction) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    closeDrawer();
    switch (action) {
      case "home":
        setTimeout(() => router.push("/(tabs)"), 250);
        break;
      case "buybacks":
        setTimeout(() => router.push("/(tabs)/buybacks"), 250);
        break;
      case "orders":
        setTimeout(() => router.push("/(tabs)/allotment"), 250);
        break;
      case "upgrade":
        Alert.alert("IPO Mint Pro", "Premium features coming soon!", [{ text: "OK" }]);
        break;
      case "share":
        Share.share({ message: "Track Indian IPOs with IPO Mint: https://ipomint.app", url: "https://ipomint.app" }).catch(() => {});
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
      default:
        Alert.alert("Coming Soon", "This feature will be available in the next update.", [{ text: "OK" }]);
    }
  };

  if (!mounted) return null;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Backdrop */}
      <TouchableWithoutFeedback onPress={closeDrawer}>
        <Animated.View style={[styles.backdrop, { opacity: backdropOpacity }]} />
      </TouchableWithoutFeedback>

      {/* Drawer panel */}
      <Animated.View
        style={[
          styles.drawer,
          {
            width: DRAWER_WIDTH,
            backgroundColor: colors.card,
            paddingBottom: insets.bottom,
            transform: [{ translateX }],
          },
        ]}
      >
        {/* Purple profile header */}
        <View style={[styles.profileHeader, { paddingTop: insets.top + 20 }]}>
          {/* Avatar */}
          <View style={styles.avatarCircle}>
            <Feather name="user" size={30} color="#fff" />
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.profileName}>Guest User</Text>
            <Text style={styles.profileSub}>My Profile</Text>
          </View>
          <Pressable style={styles.upgradePill} onPress={() => { closeDrawer(); Alert.alert("IPO Mint Pro", "Premium features coming soon!", [{ text: "OK" }]); }}>
            <Text style={styles.upgradePillText}>Upgrade to Pro 👑</Text>
          </Pressable>
        </View>

        {/* Menu list */}
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          {MENU_ITEMS.map((item) => (
            <MenuRow key={item.action} item={item} colors={colors} onPress={() => handleAction(item.action)} />
          ))}

          <SectionLabel label="REPORTS" colors={colors} />
          {REPORTS_ITEMS.map((item) => (
            <MenuRow key={item.action} item={item} colors={colors} onPress={() => handleAction(item.action)} />
          ))}

          <SectionLabel label="OTHER" colors={colors} />
          {OTHER_ITEMS.map((item) => (
            <MenuRow
              key={item.action}
              item={item}
              colors={colors}
              onPress={() => handleAction(item.action)}
              danger={item.action === "logout"}
            />
          ))}

          {/* Social links */}
          <View style={styles.socialRow}>
            {SOCIAL_LINKS.map((s) => (
              <Pressable
                key={s.icon}
                onPress={() => Linking.openURL(s.url).catch(() => {})}
                style={[styles.socialBtn, { backgroundColor: s.color }]}
              >
                <FontAwesome5 name={s.icon} size={16} color="#fff" />
              </Pressable>
            ))}
          </View>

          <Text style={[styles.version, { color: colors.mutedForeground }]}>
            App Ver: {APP_VERSION}
          </Text>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function SectionLabel({ label, colors }: { label: string; colors: ReturnType<typeof useColors> }) {
  return (
    <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>{label}</Text>
  );
}

function MenuRow({
  item,
  colors,
  onPress,
  danger,
}: {
  item: MenuItem;
  colors: ReturnType<typeof useColors>;
  onPress: () => void;
  danger?: boolean;
}) {
  const iconColor = danger ? "#EF4444" : item.highlight ? "#16A34A" : colors.foreground;
  const textColor = danger ? "#EF4444" : item.highlight ? "#16A34A" : colors.foreground;

  return (
    <Pressable
      style={({ pressed }) => [styles.menuRow, { backgroundColor: pressed ? colors.muted : "transparent" }]}
      onPress={onPress}
    >
      <View style={[styles.iconWrap, { backgroundColor: item.highlight ? "#F0FDF4" : danger ? "#FEF2F2" : colors.muted }]}>
        <Feather name={item.icon as never} size={18} color={iconColor} />
      </View>
      <Text style={[styles.menuLabel, { color: textColor, fontFamily: item.highlight ? "Inter_600SemiBold" : "Inter_500Medium" }]}>
        {item.label}
      </Text>
    </Pressable>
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
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 20,
  },
  profileHeader: {
    backgroundColor: PROFILE_PURPLE,
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 10,
  },
  avatarCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(255,255,255,0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  profileInfo: {
    gap: 2,
  },
  profileName: {
    fontSize: 18,
    fontFamily: "Inter_700Bold",
    color: "#fff",
  },
  profileSub: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.8)",
  },
  upgradePill: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 7,
    marginTop: 4,
  },
  upgradePillText: {
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
    color: PROFILE_PURPLE,
  },
  scrollContent: {
    paddingHorizontal: 0,
    paddingBottom: 24,
    paddingTop: 4,
  },
  sectionLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: 0.8,
    marginTop: 8,
    marginBottom: 2,
    paddingHorizontal: 20,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  menuLabel: {
    fontSize: 15,
    flex: 1,
  },
  socialRow: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 20,
    marginTop: 24,
    marginBottom: 12,
  },
  socialBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  version: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    marginTop: 4,
  },
});
