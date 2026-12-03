import { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from "react-native";
import { Button, ErrorText, fam, Muted, T as Text, useTheme } from "@/components/ui";
import { ApiError, createClient, normaliseServerUrl } from "@/lib/client";
import { useSession } from "@/lib/session";

export default function Login() {
  const t = useTheme();
  const { signIn, serverUrl } = useSession();
  const [server, setServer] = useState(serverUrl ?? "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [needsCode, setNeedsCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const base = normaliseServerUrl(server, __DEV__);
    if (!base) return setError("Enter your server address, starting with https://");
    setBusy(true);
    setError(null);
    try {
      const api = createClient({ getBaseUrl: () => base, getToken: () => null });
      const res = await api<{ token: string }>("/auth/login", { method: "POST", auth: false, body: { email: email.trim(), password, client: "mobile", ...(totp ? { totp } : {}) } });
      await signIn(base, res.token);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setNeedsCode(true);
      setError(e instanceof Error ? e.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  };

  const input = [s.input, { color: t.text, borderColor: t.line, backgroundColor: t.card, fontFamily: fam(600), borderRadius: 16 }];
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={[s.wrap, { backgroundColor: t.bg }]}>
      <Text style={[s.title, { color: t.text }]}>Life Dashboard</Text>
      <Muted>Private. Only you can sign in.</Muted>
      <View style={{ gap: 10, marginTop: 20 }}>
        <TextInput accessibilityLabel="Server address" style={input} value={server} onChangeText={setServer} placeholder="Server address" placeholderTextColor={t.muted} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <TextInput accessibilityLabel="Email" style={input} value={email} onChangeText={setEmail} placeholder="Email" placeholderTextColor={t.muted} autoCapitalize="none" autoComplete="email" keyboardType="email-address" />
        <TextInput accessibilityLabel="Password" style={input} value={password} onChangeText={setPassword} placeholder="Password" placeholderTextColor={t.muted} secureTextEntry autoComplete="current-password" />
        {needsCode && <TextInput accessibilityLabel="Authenticator code" style={input} value={totp} onChangeText={setTotp} placeholder="6-digit authenticator code (if you use one)" placeholderTextColor={t.muted} keyboardType="number-pad" maxLength={6} />}
        {error && <ErrorText>{error}</ErrorText>}
        <Button title={busy ? "Signing in…" : "Sign in"} onPress={submit} disabled={busy || !email || !password} />
      </View>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { flex: 1, padding: 24, justifyContent: "center" },
  title: { fontSize: 28, fontWeight: "800" },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, minHeight: 48 },
});
