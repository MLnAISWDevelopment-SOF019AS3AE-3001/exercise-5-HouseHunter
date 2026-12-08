import { useRouter } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { Action, Screen, styles } from "../components/ui";

export default function Home() {
  const router = useRouter();
  return <Screen><ScrollView contentContainerStyle={styles.page}>
    <View style={styles.card}>
      <Text style={styles.title}>A clearer view of Helsinki housing.</Text>
      <Text style={styles.subtitle}>Explore estimated housing prices per square metre with our model, or ask your on-device assistant.</Text>
    </View>
    <View style={styles.card}>
      <Text style={styles.label}>Estimate a price</Text>
      <Text style={styles.subtitle}>Enter a year, postal code and housing type.</Text>
      <Action title="Start an estimate" onPress={() => router.push("/estimate")} />
    </View>
    <View style={styles.card}>
      <Text style={styles.label}>Talk to the local agent</Text>
      <Text style={styles.subtitle}>Chat runs on your device. Estimates use the prediction service.</Text>
      <Action title="Open chat" onPress={() => router.push("/chat")} />
    </View>
    <Action title="Connection & model settings" secondary onPress={() => router.push("/settings")} />
    <Text style={styles.subtitle}>Estimates are not property valuations or total prices. The model was trained on 2015–2025 data.</Text>
  </ScrollView></Screen>;
}
