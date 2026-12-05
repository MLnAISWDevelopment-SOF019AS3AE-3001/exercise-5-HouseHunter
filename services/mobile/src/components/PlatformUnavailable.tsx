import { Text, useColorScheme, View } from "react-native";
import { getAppColors } from "../theme/colors";

export function PlatformUnavailable() {
  const colors = getAppColors(useColorScheme());

  return (
    <View
      style={{
        alignItems: "center",
        backgroundColor: colors.background,
        flex: 1,
        justifyContent: "center",
        padding: 28,
      }}
    >
      <Text
        style={{
          color: colors.heading,
          fontSize: 24,
          fontWeight: "700",
          marginBottom: 10,
        }}
      >
        Available on iPhone and iPad
      </Text>
      <Text
        style={{
          color: colors.text,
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
