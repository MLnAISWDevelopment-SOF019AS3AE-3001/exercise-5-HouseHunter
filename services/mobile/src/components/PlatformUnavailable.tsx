import { Text, View } from "react-native";
import { APP_COLORS } from "../theme/colors";

export function PlatformUnavailable() {
  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: APP_COLORS.background,
        flex: 1,
        justifyContent: "center",
        padding: 28,
      }}
    >
      <Text
        style={{
          color: APP_COLORS.heading,
          fontSize: 24,
          fontWeight: "700",
          marginBottom: 10,
        }}
      >
        Available on iPhone and iPad
      </Text>
      <Text
        style={{
          color: APP_COLORS.text,
          fontSize: 16,
          lineHeight: 23,
          textAlign: "center",
        }}
      >
        This version of House Hunter is currently available on iPhone and iPad.
      </Text>
    </View>
  );
}
