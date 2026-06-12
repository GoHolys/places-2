import { Pressable, StyleProp, StyleSheet, Text, ViewStyle } from "react-native";

import { stitch, stitchShadow, stitchType } from "./stitch";

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "action";
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  style
}: ButtonProps) {
  return (
    <Pressable
      accessibilityHint={accessibilityHint}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
        style
      ]}
    >
      <Text
        numberOfLines={1}
        style={[
          styles.label,
          variant !== "primary" && variant !== "action" && styles.darkLabel
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 56,
    borderRadius: stitch.radius.lg,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20
  },
  primary: {
    backgroundColor: stitch.color.primary
  },
  secondary: {
    backgroundColor: stitch.color.surfaceLowest,
    borderWidth: 1,
    borderColor: stitch.color.outline
  },
  ghost: {
    backgroundColor: "transparent"
  },
  action: {
    backgroundColor: stitch.color.secondaryContainer,
    ...stitchShadow
  },
  label: {
    ...stitchType.labelMedium,
    color: stitch.color.onPrimary,
    fontWeight: "700"
  },
  darkLabel: {
    color: stitch.color.primary
  },
  disabled: {
    opacity: 0.45
  },
  pressed: {
    transform: [{ scale: 0.98 }]
  }
});
