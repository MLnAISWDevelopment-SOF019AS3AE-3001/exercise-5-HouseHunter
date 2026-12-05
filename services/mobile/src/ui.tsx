import { PropsWithChildren } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export const colors = {
  ink: "#142d30",
  muted: "#557074",
  background: "#f3f7f5",
  white: "#ffffff",
  accent: "#147a68",
  border: "#ceded8",
  danger: "#a83232",
};

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  page: { padding: 20, gap: 16 },
  title: { fontSize: 30, fontWeight: "700", color: colors.ink },
  subtitle: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  card: { backgroundColor: colors.white, borderRadius: 18, padding: 18, gap: 12 },
  label: { fontSize: 15, fontWeight: "600", color: colors.ink },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, fontSize: 16, color: colors.ink, backgroundColor: colors.white },
  button: { backgroundColor: colors.accent, padding: 14, borderRadius: 12, alignItems: "center" },
  buttonText: { color: colors.white, fontWeight: "700", fontSize: 16 },
  secondary: { backgroundColor: "#e1eee9" },
  secondaryText: { color: colors.ink },
  error: { color: colors.danger, lineHeight: 21 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, padding: 10, borderRadius: 12 },
  chipSelected: { backgroundColor: "#d4eee5", borderColor: colors.accent },
});

export function Screen({ children }: PropsWithChildren) {
  return <SafeAreaView style={styles.safe} edges={["bottom"]}>{children}</SafeAreaView>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={{ gap: 6 }}><Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor={colors.muted} style={styles.input} {...props} /></View>;
}

export function Action({ title, onPress, disabled, secondary, loading }: { title: string; onPress: () => void; disabled?: boolean; secondary?: boolean; loading?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled, busy: loading }} disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.secondary, disabled && { opacity: 0.5 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {loading && <ActivityIndicator color={secondary ? colors.ink : colors.white} />}
        <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{title}</Text>
      </View>
    </Pressable>
  );
}

export function ErrorText({ message }: { message: string }) {
  return message ? <Text accessibilityRole="alert" style={styles.error}>{message}</Text> : null;
}

export function GuardrailsWarning({ onDismiss, disabled }: { onDismiss: () => void; disabled?: boolean }) {
  return <View style={[styles.row, { alignItems: "center", flexWrap: "nowrap" }]}>
    <Text style={[styles.error, { flex: 1 }]}>Unverified model responses may invent prices or facts. Tool input validation remains enabled.</Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Dismiss guardrails warning" accessibilityState={{ disabled }} disabled={disabled} onPress={onDismiss} style={{ padding: 8, opacity: disabled ? 0.5 : 1 }}>
      <Text style={styles.label}>Dismiss</Text>
    </Pressable>
  </View>;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}
