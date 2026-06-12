import { ActivityIndicator, StyleSheet, View } from "react-native";

import { stitch } from "./stitch";

export function LoadingState() {
  return (
    <View style={styles.wrap}>
      <ActivityIndicator color={stitch.color.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 160,
    backgroundColor: stitch.color.background
  }
});
