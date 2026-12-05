import { useEffect, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { deleteModel, downloadModel, getModelPath } from "../model";
import { loadSettings, saveSettings, Settings } from "../settings";
import { Action, ErrorText, Field, messageOf, Screen, styles } from "../ui";

export default function SettingsScreen() {
  const [settings, setSettings] = useState<Settings>({ apiUrl: "", courseKey: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    let active = true;
    loadSettings().then(async (value) => {
      if (active) setSettings(value);
      const path = await getModelPath();
      if (active) setDownloaded(!!path);
    }).catch((e: unknown) => { if (active) setError(messageOf(e)); });
    return () => { active = false; };
  }, []);

  async function save() {
    setError("");
    setNotice("");
    try {
      const value = await saveSettings(settings);
      setSettings(value);
      setNotice("Settings saved.");
    } catch (e) { setError(messageOf(e)); }
  }

  async function download() {
    setBusy(true);
    setError("");
    setNotice("");
    setProgress(null);
    try {
      const value = await saveSettings(settings);
      setSettings(value);
      setDownloaded(false);
      await downloadModel(setProgress);
      setDownloaded(true);
      setNotice("Model downloaded. You can now use local chat.");
    } catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }

  async function remove() {
    setError("");
    setNotice("");
    try {
      await deleteModel();
      setDownloaded(false);
      setNotice("Downloaded model removed.");
    } catch (e) { setError(messageOf(e)); }
  }

  return <Screen><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
    <View style={styles.card}>
      <Text style={styles.label}>Prediction service</Text>
      <Text style={styles.subtitle}>Use the HTTPS base URL of your trusted deployed FastAPI service. The shared course key is stored in iOS Keychain.</Text>
      <Field label="API base URL" autoCapitalize="none" autoCorrect={false} keyboardType="url" value={settings.apiUrl} onChangeText={(apiUrl) => setSettings({ ...settings, apiUrl })} placeholder="https://example.com" editable={!busy} />
      <Field label="Course key" autoCapitalize="none" autoCorrect={false} secureTextEntry value={settings.courseKey} onChangeText={(courseKey) => setSettings({ ...settings, courseKey })} editable={!busy} />
    </View>
    <View style={styles.card}>
      <Text style={styles.label}>On-device model</Text>
      <Text style={styles.subtitle}>Download over Wi-Fi and allow additional storage and memory. Downloading replaces the existing model.</Text>
      <Text style={styles.subtitle}>{downloaded ? "Selected model downloaded." : "Selected model is not downloaded."}</Text>
      <Action title={busy ? "Downloading..." : downloaded ? "Download again" : "Download model"} disabled={busy} loading={busy} onPress={download} secondary />
      <Action title="Remove downloaded model" disabled={busy} onPress={remove} secondary />
      {busy && <Text style={styles.subtitle}>{progress === null ? "Preparing download..." : `${Math.round(progress * 100)}% downloaded`}</Text>}
    </View>
    <Action title="Save settings" disabled={busy} onPress={save} />
    <ErrorText message={error} />
    {!!notice && <Text accessibilityRole="alert" style={styles.subtitle}>{notice}</Text>}
  </ScrollView></Screen>;
}
