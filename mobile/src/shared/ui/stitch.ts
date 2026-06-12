import { type TextStyle, type ViewStyle } from "react-native";

export const stitch = {
  color: {
    background: "#FDF8F8",
    surface: "#FDF8F8",
    surfaceLowest: "#FFFFFF",
    surfaceLow: "#F7F3F2",
    surfaceContainer: "#F1EDEC",
    surfaceVariant: "#E5E2E1",
    outline: "#747878",
    outlineVariant: "#C4C7C7",
    primary: "#000000",
    onPrimary: "#FFFFFF",
    onSurface: "#1C1B1B",
    onSurfaceVariant: "#444748",
    secondary: "#0050CC",
    secondaryContainer: "#0266FF",
    secondaryFixed: "#DAE1FF",
    onSecondaryFixed: "#001849",
    error: "#BA1A1A"
  },
  radius: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 24,
    full: 999
  },
  space: {
    xs: 4,
    sm: 8,
    md: 16,
    margin: 20,
    lg: 24,
    xl: 32
  }
} as const;

export const stitchShadow: ViewStyle = {
  shadowColor: "#1A1A1A",
  shadowOpacity: 0.06,
  shadowRadius: 20,
  shadowOffset: { width: 0, height: 4 },
  elevation: 4
};

export const stitchType = {
  headlineLargeMobile: {
    color: stitch.color.primary,
    fontSize: 28,
    fontWeight: "700",
    lineHeight: 32
  },
  headlineMedium: {
    color: stitch.color.primary,
    fontSize: 24,
    fontWeight: "600",
    lineHeight: 28
  },
  bodyLarge: {
    color: stitch.color.onSurfaceVariant,
    fontSize: 18,
    fontWeight: "400",
    lineHeight: 28
  },
  bodyMedium: {
    color: stitch.color.onSurfaceVariant,
    fontSize: 16,
    fontWeight: "400",
    lineHeight: 24
  },
  labelMedium: {
    color: stitch.color.onSurface,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20
  },
  labelSmall: {
    color: stitch.color.onSurfaceVariant,
    fontSize: 12,
    fontWeight: "500",
    lineHeight: 16
  }
} satisfies Record<string, TextStyle>;
