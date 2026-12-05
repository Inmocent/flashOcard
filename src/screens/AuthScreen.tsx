import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { notifyOwnerSignup, testAiConnection } from '../services/scanner';
import {
  getEnvAccessWebhookUrl,
  getEnvAiProxyUrl,
  getEnvGeminiKey,
  getEnvOpenRouterKey,
} from '../storage';
import { colors } from '../theme';
import { AiProvider, AuthUser } from '../types';
import { registerUser, signInUser } from '../utils/auth';

type Props = {
  hasExistingAccounts: boolean;
  onAuthenticated: (params: {
    user: AuthUser;
    aiProvider: AiProvider;
    aiProxyUrl: string;
    geminiApiKey: string;
    openRouterApiKey: string;
  }) => void;
};

export function AuthScreen({ hasExistingAccounts, onAuthenticated }: Props) {
  const [mode, setMode] = useState<'signup' | 'signin'>(
    hasExistingAccounts ? 'signin' : 'signup'
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const envProxyUrl = getEnvAiProxyUrl();
  const envWebhookUrl = getEnvAccessWebhookUrl();

  const [aiProvider, setAiProvider] = useState<AiProvider>(
    envProxyUrl ? 'proxy' : 'gemini'
  );
  const [aiProxyUrl] = useState(envProxyUrl);
  const [geminiKey, setGeminiKey] = useState(getEnvGeminiKey());
  const [openRouterKey, setOpenRouterKey] = useState(getEnvOpenRouterKey());
  const [showAiPanel, setShowAiPanel] = useState(!envProxyUrl);

  const [testingAi, setTestingAi] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeKey = aiProvider === 'gemini' ? geminiKey : openRouterKey;

  async function handleTestAi() {
    setTestingAi(true);
    setAiTestResult(null);
    const res = await testAiConnection({
      provider: aiProvider,
      apiKey: activeKey,
      proxyUrl: aiProxyUrl,
    });
    setAiTestResult({ ok: res.ok, message: res.message });
    setTestingAi(false);
  }

  async function handleSubmit() {
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const user =
        mode === 'signup'
          ? await registerUser({ name, email, password })
          : await signInUser({ email, password });

      if (mode === 'signup' && envWebhookUrl) {
        notifyOwnerSignup({
          webhookUrl: envWebhookUrl,
          name: user.name,
          email: user.email,
        }).catch(() => {});
      }

      onAuthenticated({
        user,
        aiProvider,
        aiProxyUrl,
        geminiApiKey: geminiKey.trim(),
        openRouterApiKey: openRouterKey.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authorization failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.logoBox}>
              <Ionicons name="albums" size={32} color={colors.white} />
            </View>
            <Text style={styles.title}>FLashCard</Text>
            <Text style={styles.subtitle}>
              Sign in or create your study account to keep your decks, streaks, and AI scanner settings.
            </Text>
          </View>

          <View style={styles.card}>
            <View style={styles.segmentRow}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'signup' }}
                style={[styles.segmentBtn, mode === 'signup' && styles.segmentActive]}
                onPress={() => {
                  setMode('signup');
                  setError(null);
                }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    mode === 'signup' && styles.segmentTextActive,
                  ]}
                >
                  Create Account
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'signin' }}
                style={[styles.segmentBtn, mode === 'signin' && styles.segmentActive]}
                onPress={() => {
                  setMode('signin');
                  setError(null);
                }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    mode === 'signin' && styles.segmentTextActive,
                  ]}
                >
                  Sign In
                </Text>
              </Pressable>
            </View>

            {mode === 'signup' && (
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>YOUR NAME</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Ermek"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="words"
                  style={styles.input}
                />
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>EMAIL</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={colors.muted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={styles.input}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>PASSWORD</Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="At least 4 characters"
                  placeholderTextColor={colors.muted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  style={styles.passwordInput}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  style={styles.eyeBtn}
                  onPress={() => setShowPassword((s) => !s)}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={colors.muted}
                  />
                </Pressable>
              </View>
            </View>

            {error && (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle-outline" size={20} color={colors.red} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}
          </View>

          {/* FREE AI PHOTO MODEL SETUP */}
          <View style={styles.card}>
            <Pressable
              accessibilityRole="button"
              style={styles.aiHeader}
              onPress={() => setShowAiPanel((v) => !v)}
            >
              <View style={styles.aiTitleRow}>
                <Ionicons name="sparkles-outline" size={20} color={colors.purple} />
                <Text style={styles.aiTitle}>Free AI Vision Setup (Photo → Cards)</Text>
              </View>
              <Ionicons
                name={showAiPanel ? 'chevron-up' : 'chevron-down'}
                size={20}
                color={colors.muted}
              />
            </Pressable>

            {showAiPanel && (
              <View style={styles.aiBody}>
                <Text style={styles.aiNote}>
                  Your email & password unlock your app account, while free AI models (Gemini Free or OpenRouter Free) verify with a free \$0 API key.
                </Text>

                <View style={styles.providerRow}>
                  <Pressable
                    style={[
                      styles.providerChip,
                      aiProvider === 'gemini' && styles.providerChipActive,
                    ]}
                    onPress={() => {
                      setAiProvider('gemini');
                      setAiTestResult(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.providerText,
                        aiProvider === 'gemini' && styles.providerTextActive,
                      ]}
                    >
                      Gemini Free
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.providerChip,
                      aiProvider === 'openrouter' && styles.providerChipActive,
                    ]}
                    onPress={() => {
                      setAiProvider('openrouter');
                      setAiTestResult(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.providerText,
                        aiProvider === 'openrouter' && styles.providerTextActive,
                      ]}
                    >
                      OpenRouter Free
                    </Text>
                  </Pressable>
                </View>

                <TextInput
                  value={activeKey}
                  onChangeText={(val) => {
                    if (aiProvider === 'gemini') setGeminiKey(val);
                    else setOpenRouterKey(val);
                    setAiTestResult(null);
                  }}
                  placeholder={
                    aiProvider === 'gemini'
                      ? 'Paste free Gemini key (AIza...)'
                      : 'Paste free OpenRouter key (sk-or-...)'
                  }
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={styles.input}
                />

                <View style={styles.aiActionsRow}>
                  <Pressable
                    style={styles.linkBtn}
                    onPress={() =>
                      Linking.openURL(
                        aiProvider === 'gemini'
                          ? 'https://aistudio.google.com/apikey'
                          : 'https://openrouter.ai/keys'
                      )
                    }
                  >
                    <Ionicons name="open-outline" size={16} color={colors.purple} />
                    <Text style={styles.linkBtnText}>Get free key</Text>
                  </Pressable>

                  <Pressable
                    style={styles.verifyBtn}
                    disabled={testingAi}
                    onPress={handleTestAi}
                  >
                    {testingAi ? (
                      <ActivityIndicator size="small" color={colors.purple} />
                    ) : (
                      <Ionicons name="checkmark-circle-outline" size={16} color={colors.purple} />
                    )}
                    <Text style={styles.verifyBtnText}>
                      {testingAi ? 'Checking...' : 'Verify AI'}
                    </Text>
                  </Pressable>
                </View>

                {aiTestResult && (
                  <View
                    style={[
                      styles.testBanner,
                      aiTestResult.ok ? styles.testOk : styles.testFail,
                    ]}
                  >
                    <Ionicons
                      name={aiTestResult.ok ? 'checkmark-circle' : 'alert-circle'}
                      size={18}
                      color={aiTestResult.ok ? colors.green : colors.red}
                    />
                    <Text
                      style={[
                        styles.testBannerText,
                        { color: aiTestResult.ok ? colors.green : colors.red },
                      ]}
                    >
                      {aiTestResult.message}
                    </Text>
                  </View>
                )}
              </View>
            )}
          </View>

          <Pressable
            accessibilityRole="button"
            style={[styles.submitBtn, submitting && styles.btnDisabled]}
            disabled={submitting}
            onPress={handleSubmit}
          >
            {submitting ? (
              <ActivityIndicator color={colors.white} />
            ) : (
              <>
                <Text style={styles.submitText}>
                  {mode === 'signup' ? 'Create Account & Continue' : 'Sign In & Continue'}
                </Text>
                <Ionicons name="arrow-forward" size={20} color={colors.white} />
              </>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  flex: { flex: 1 },
  scroll: {
    padding: 24,
    paddingBottom: 48,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  header: { alignItems: 'center', marginBottom: 24, marginTop: 8 },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: colors.purple,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: { color: colors.ink, fontSize: 28, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 340,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 16,
  },
  segmentRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  segmentBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: { backgroundColor: colors.purple, borderColor: colors.purple },
  segmentText: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  segmentTextActive: { color: colors.white },
  fieldGroup: { marginBottom: 16 },
  label: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 8,
  },
  input: {
    minHeight: 48,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.ink,
  },
  passwordWrap: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingLeft: 16,
  },
  passwordInput: { flex: 1, fontSize: 16, color: colors.ink, minHeight: 48 },
  eyeBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.redPale,
    borderRadius: 12,
    padding: 12,
  },
  errorText: { color: colors.red, fontSize: 13, fontWeight: '600', flex: 1 },
  aiHeader: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  aiTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  aiTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  aiBody: { marginTop: 8, gap: 12 },
  aiNote: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  providerRow: { flexDirection: 'row', gap: 8 },
  providerChip: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerChipActive: { backgroundColor: colors.pale, borderColor: colors.purple },
  providerText: { color: colors.muted, fontSize: 14, fontWeight: '700' },
  providerTextActive: { color: colors.purple },
  aiActionsRow: { flexDirection: 'row', gap: 8 },
  linkBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  linkBtnText: { color: colors.purple, fontSize: 14, fontWeight: '700' },
  verifyBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: colors.pale,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  verifyBtnText: { color: colors.purple, fontSize: 14, fontWeight: '700' },
  testBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
  },
  testOk: { backgroundColor: colors.greenPale },
  testFail: { backgroundColor: colors.redPale },
  testBannerText: { fontSize: 13, fontWeight: '600', flex: 1, lineHeight: 18 },
  submitBtn: {
    minHeight: 56,
    backgroundColor: colors.purple,
    borderRadius: 16,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  btnDisabled: { opacity: 0.6 },
  submitText: { color: colors.white, fontSize: 16, fontWeight: '800' },
});
