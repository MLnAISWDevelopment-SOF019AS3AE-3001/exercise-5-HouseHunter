import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { formatPrediction, housingTypes, HousingType, predict, Prediction, validateInput } from "../prediction";
import { loadSettings } from "../settings";
import { Action, ErrorText, Field, messageOf, Screen, styles } from "../ui";

export default function Estimate() {
  const [year, setYear] = useState("2025");
  const [postal, setPostal] = useState("");
  const [type, setType] = useState<HousingType | null>(null);
  const [result, setResult] = useState<Prediction | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function submit() {
    if (busy) return;
    setError("");
    setResult(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      const input = validateInput({ Vuosi: /^\d{4}$/.test(year) ? Number(year) : NaN, Postinumero: postal.trim(), Talotyyppi: type });
      setBusy(true);
      const settings = await loadSettings();
      setResult(await predict({ url: settings.apiUrl, courseKey: settings.courseKey }, input, controller.signal));
    } catch (e) {
      setError(messageOf(e));
    } finally {
      request.current = null;
      setBusy(false);
    }
  }

  return <Screen><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
    <Text style={styles.subtitle}>Estimates cover Helsinki and are based on data from 2015–2025. The service does not verify whether a postal code is supported.</Text>
    <View style={styles.card}>
      <Field label="Year" keyboardType="number-pad" value={year} onChangeText={setYear} maxLength={4} />
      <Field label="Helsinki postal code" keyboardType="number-pad" value={postal} onChangeText={setPostal} maxLength={5} placeholder="e.g. 00100" />
      <Text style={styles.label}>Housing type</Text>
      <View style={styles.row}>{housingTypes.map((item) =>
        <Pressable key={item} accessibilityRole="radio" accessibilityState={{ checked: type === item }} onPress={() => setType(item)} style={[styles.chip, type === item && styles.chipSelected]}>
          <Text style={styles.label}>{item}</Text>
        </Pressable>)}</View>
      <Action title={busy ? "Estimating..." : "Get estimate"} onPress={submit} disabled={busy} />
      {busy && <><ActivityIndicator /><Action title="Cancel" secondary onPress={() => request.current?.abort()} /></>}
      <ErrorText message={error} />
    </View>
    {result && <View style={styles.card}><Text accessibilityRole="summary" style={styles.label}>{formatPrediction(result)}</Text></View>}
  </ScrollView></Screen>;
}
