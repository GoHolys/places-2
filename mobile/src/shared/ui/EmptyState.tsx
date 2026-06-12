import { StyleSheet, Text, View } from "react-native";

import { stitch, stitchType } from "./stitch";

type EmptyStateProps = {
  title: string;
  detail?: string;
};

export function EmptyState({ title, detail }: EmptyStateProps) {
  return (
    <View style={styles.wrap}>
      <Text numberOfLines={2} style={styles.title}>
        {title}
      </Text>
      {detail ? (
        <Text numberOfLines={3} style={styles.detail}>
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: 24,
    alignItems: "center"
  },
  title: {
    ...stitchType.headlineMedium,
    textAlign: "center"
  },
  detail: {
    marginTop: 8,
    ...stitchType.bodyMedium,
    color: stitch.color.onSurfaceVariant,
    textAlign: "center",
    lineHeight: 20
  }
});
