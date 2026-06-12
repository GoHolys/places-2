import { PropsWithChildren } from "react";
import { StyleSheet, View } from "react-native";

import { stitch, stitchShadow } from "./stitch";

export function Card({ children }: PropsWithChildren) {
  return <View style={styles.card}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: stitch.color.surfaceLowest,
    borderRadius: stitch.radius.lg,
    overflow: "hidden",
    ...stitchShadow
  }
});
