import { Ionicons } from "@expo/vector-icons";
import { Link } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";

import { stitch, stitchShadow, stitchType } from "./stitch";

type StitchTopBarProps = {
  avatarUrl?: string | null;
  onLocationPress?: () => void;
};

type StitchBottomNavProps = {
  active: "home" | "discover" | "saved" | "profile";
};

const bottomNavItems = [
  {
    key: "home",
    label: "Home",
    icon: "home-outline",
    activeIcon: "home",
    href: "/"
  },
  {
    key: "discover",
    label: "Discover",
    icon: "compass-outline",
    activeIcon: "compass",
    href: "/"
  },
  {
    key: "saved",
    label: "Saved",
    icon: "bookmark-outline",
    activeIcon: "bookmark",
    href: "/saved"
  },
  {
    key: "profile",
    label: "Profile",
    icon: "person-outline",
    activeIcon: "person",
    href: "/account"
  }
] as const;

export function StitchTopBar({ avatarUrl, onLocationPress }: StitchTopBarProps) {
  return (
    <View style={styles.topBar}>
      <Pressable
        accessibilityLabel="Location"
        accessibilityHint="Opens location controls."
        accessibilityRole="button"
        onPress={onLocationPress}
        style={styles.topIconButton}
      >
        <Ionicons name="location-outline" size={26} color={stitch.color.primary} />
      </Pressable>
      <Text numberOfLines={1} style={styles.brand}>
        The Local
      </Text>
      <Link href="/account" asChild>
        <Pressable
          accessibilityLabel="Open profile"
          accessibilityHint="Shows account and profile settings."
          accessibilityRole="link"
          style={styles.avatarButton}
        >
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.avatarImage} />
          ) : (
            <Ionicons name="person-outline" size={20} color={stitch.color.onSurfaceVariant} />
          )}
        </Pressable>
      </Link>
    </View>
  );
}

export function StitchBottomNav({ active }: StitchBottomNavProps) {
  return (
    <View pointerEvents="box-none" style={styles.navWrap}>
      <View style={styles.nav}>
        {bottomNavItems.map((item) => {
          const selected = item.key === active;
          return (
            <Link key={item.key} href={item.href} asChild>
              <Pressable
                accessibilityLabel={item.label}
                accessibilityHint={`Opens ${item.label.toLowerCase()}.`}
                accessibilityRole="link"
                accessibilityState={{ selected }}
                style={({ pressed }) => [
                  styles.navItem,
                  selected && styles.navItemActive,
                  pressed && styles.navItemPressed
                ]}
              >
                <Ionicons
                  name={selected ? item.activeIcon : item.icon}
                  size={24}
                  color={
                    selected ? stitch.color.secondary : stitch.color.onSurfaceVariant
                  }
                />
                <Text
                  numberOfLines={1}
                  style={[styles.navLabel, selected && styles.navLabelActive]}
                >
                  {item.label}
                </Text>
              </Pressable>
            </Link>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    minHeight: 64,
    paddingHorizontal: stitch.space.margin,
    paddingTop: 10,
    paddingBottom: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(253, 248, 248, 0.88)"
  },
  topIconButton: {
    position: "absolute",
    left: stitch.space.margin,
    bottom: 12,
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center"
  },
  brand: {
    ...stitchType.headlineLargeMobile,
    fontWeight: "700",
    textAlign: "center"
  },
  avatarButton: {
    position: "absolute",
    right: stitch.space.margin,
    bottom: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: stitch.color.surfaceVariant
  },
  avatarImage: {
    width: "100%",
    height: "100%"
  },
  navWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 24,
    alignItems: "center",
    zIndex: 30
  },
  nav: {
    width: "90%",
    maxWidth: 432,
    minHeight: 78,
    borderRadius: 40,
    paddingHorizontal: 18,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255, 255, 255, 0.86)",
    ...stitchShadow
  },
  navItem: {
    minWidth: 58,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.62
  },
  navItemActive: {
    opacity: 1,
    transform: [{ scale: 1.08 }]
  },
  navItemPressed: {
    transform: [{ scale: 0.94 }]
  },
  navLabel: {
    marginTop: 4,
    color: stitch.color.onSurfaceVariant,
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 16
  },
  navLabelActive: {
    color: stitch.color.secondary,
    fontWeight: "700"
  }
});
