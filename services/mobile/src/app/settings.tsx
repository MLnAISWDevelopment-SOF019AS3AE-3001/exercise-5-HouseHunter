import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { deleteModel, downloadModel, getModelPath } from "../features/model/ModelStore";
import { loadGuardrailsWarnings, loadResponseGuardrails, loadSettings, saveGuardrailsWarnings, saveResponseGuardrails, saveSettings, Settings } from "../features/settings/SettingsStore";
import SettingsWorkflow from "../features/settings/SettingsWorkflow";
import { Action, colors, ErrorText, Field, GuardrailsWarning, messageOf, Screen, styles } from "../components/ui";

export default function SettingsScreen() {
  const [settings, setSettings] = useState<Settings>({ apiUrl: "", courseKey: "", reasoningMaxLines: 5 });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [guardrails, setGuardrails] = useState<boolean | null>(null);
  const [savingGuardrails, setSavingGuardrails] = useState(false);
  const [showWarnings, setShowWarnings] = useState<boolean | null>(null);
  const [savingWarnings, setSavingWarnings] = useState(false);
  const guardrailSaveLock = useRef(false);
  const warningSaveLock = useRef(false);
  const warningRead = useRef(0);
  const workflow = useRef(new SettingsWorkflow({
    save: saveSettings, download: downloadModel, remove: deleteModel, findModel: getModelPath, load: loadSettings,
  }));

  useEffect(() => {
    let active = true;
    workflow.current.loadWithModel((value) => {
      if (active) setSettings(value);
    }).then(({ downloaded: value }) => {
      if (active) setDownloaded(value);
    }).catch((e: unknown) => { if (active) setError(messageOf(e)); });
    loadResponseGuardrails().then((value) => {
      if (active) setGuardrails(value);
    }).catch((e: unknown) => { if (active) setError(messageOf(e)); });
    return () => { active = false; };
  }, []);

  useFocusEffect(useCallback(() => {
    const request = ++warningRead.current;
    loadGuardrailsWarnings().then((value) => {
      if (request === warningRead.current) setShowWarnings(value);
    }).catch((e: unknown) => {
      if (request === warningRead.current) { setShowWarnings(null); setError(messageOf(e)); }
    });
    return () => { if (request === warningRead.current) warningRead.current++; };
  }, []));

  async function save() {
    setError("");
    setNotice("");
    try {
      const value = await workflow.current.saveSettings(settings);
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
      await workflow.current.downloadModel(settings, (value) => {
        setSettings(value);
        setDownloaded(false);
      }, setProgress);
      setDownloaded(true);
      setNotice("Model downloaded. You can now use local chat.");
    } catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }

  async function remove() {
    setError("");
    setNotice("");
    try {
      await workflow.current.removeModel();
      setDownloaded(false);
      setNotice("Downloaded model removed.");
    } catch (e) { setError(messageOf(e)); }
  }

  async function toggleGuardrails() {
    if (guardrails === null || guardrailSaveLock.current || busy) return;
    guardrailSaveLock.current = true;
    setSavingGuardrails(true);
    setError("");
    setNotice("");
    try {
      const next = !guardrails;
      await saveResponseGuardrails(next);
      setGuardrails(next);
      setNotice("Response guardrails setting saved.");
    } catch (e) { setError(messageOf(e)); }
    finally { guardrailSaveLock.current = false; setSavingGuardrails(false); }
  }

  async function setWarningPreference(enabled: boolean) {
    if (showWarnings === null || warningSaveLock.current || busy) return;
    warningSaveLock.current = true;
    setSavingWarnings(true);
    setError("");
    setNotice("");
    try {
      await saveGuardrailsWarnings(enabled);
      warningRead.current++;
      setShowWarnings(enabled);
      setNotice("Guardrails warnings setting saved.");
    } catch (e) { setError(messageOf(e)); }
    finally { warningSaveLock.current = false; setSavingWarnings(false); }
  }

  return <Screen><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
    <View style={styles.card}>
      <Text style={styles.label}>Prediction service</Text>
      <Text style={styles.subtitle}>Use the HTTPS base URL of your trusted deployed FastAPI service. The shared course key is stored in iOS Keychain.</Text>
      <Field label="API base URL" autoCapitalize="none" autoCorrect={false} keyboardType="url" value={settings.apiUrl} onChangeText={(apiUrl) => setSettings({ ...settings, apiUrl })} placeholder="https://example.com" editable={!busy} />
      <Field label="Course key" autoCapitalize="none" autoCorrect={false} secureTextEntry value={settings.courseKey} onChangeText={(courseKey) => setSettings({ ...settings, courseKey })} editable={!busy} />
    </View>
    <View style={styles.card}>
      <Text style={styles.label}>Agent responses</Text>
      {guardrails === null ? <Text style={styles.subtitle}>Response guardrails setting is loading or unavailable.</Text> :
      <Pressable accessibilityRole="checkbox" accessibilityLabel="Response guardrails" accessibilityState={{ checked: guardrails, disabled: savingGuardrails || busy }} disabled={savingGuardrails || busy} onPress={toggleGuardrails} style={[styles.row, { alignItems: "center" }, (savingGuardrails || busy) && { opacity: 0.5 }]}>
        <View style={{ width: 22, height: 22, borderWidth: 1, borderColor: colors.accent, borderRadius: 4, alignItems: "center", justifyContent: "center", backgroundColor: guardrails ? colors.accent : colors.white }}>
          {guardrails && <Text style={{ color: colors.white, fontWeight: "700" }}>✓</Text>}
        </View>
        <Text style={styles.label}>Response guardrails</Text>
      </Pressable>}
      <Text style={styles.subtitle}>This setting applies to all chats and is saved immediately.</Text>
      <Text style={styles.subtitle}>Model reasoning is shown separately and is unverified even when response guardrails are on.</Text>
      <Field label="Reasoning maximum lines" keyboardType="number-pad" value={String(settings.reasoningMaxLines)} onChangeText={(value) => setSettings({ ...settings, reasoningMaxLines: Number(value) })} maxLength={2} editable={!busy} />
      <Text style={styles.subtitle}>Expanded reasoning scrolls when it exceeds this height. Choose 1–10 lines.</Text>
      {showWarnings === null ? <Text style={styles.subtitle}>Guardrails warnings setting is loading or unavailable.</Text> :
      <Pressable accessibilityRole="checkbox" accessibilityLabel="Show guardrails warnings" accessibilityState={{ checked: showWarnings, disabled: savingWarnings || busy }} disabled={savingWarnings || busy} onPress={() => setWarningPreference(!showWarnings)} style={[styles.row, { alignItems: "center" }, (savingWarnings || busy) && { opacity: 0.5 }]}>
        <View style={{ width: 22, height: 22, borderWidth: 1, borderColor: colors.accent, borderRadius: 4, alignItems: "center", justifyContent: "center", backgroundColor: showWarnings ? colors.accent : colors.white }}>
          {showWarnings && <Text style={{ color: colors.white, fontWeight: "700" }}>✓</Text>}
        </View>
        <Text style={styles.label}>Show guardrails warnings</Text>
      </Pressable>}
      <Text style={styles.subtitle}>Dismiss a warning or change this setting to hide or show warning banners in all chats and Settings. Response warning icons remain visible.</Text>
      {guardrails === false && showWarnings && <GuardrailsWarning onDismiss={() => setWarningPreference(false)} disabled={savingWarnings || busy} />}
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
