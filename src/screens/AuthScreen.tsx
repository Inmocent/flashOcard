import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { notifyOwnerSignup } from '../services/scanner';
import { getEnvAccessWebhookUrl } from '../storage';
import { radii, spacing, typography } from '../theme';
import { AuthUser } from '../types';
import { registerUser, signInUser } from '../utils/auth';
import { useAppTheme } from '../utils/useAppTheme';

type Props = {
  hasExistingAccounts: boolean;
  onAuthenticated: (user: AuthUser) => void;
};

export function AuthScreen({ hasExistingAccounts, onAuthenticated }: Props) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'signup' | 'signin'>(
    hasExistingAccounts ? 'signin' : 'signup'
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const envWebhookUrl = getEnvAccessWebhookUrl();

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

      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authorization failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View
      style={[
        styles.safe,
        {
          backgroundColor: theme.background,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        },
      ]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
          <View style={styles.header}>
            <View style={[styles.logoBox, { backgroundColor: theme.accent }]}>
              <Ionicons name="albums" size={30} color={theme.onAccent} />
            </View>
            <Text style={[styles.title, { color: theme.text }]}>FLashCard</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Personal flashcards, match games, and AI photo scan.
            </Text>
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.segmentRow}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'signup' }}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor:
                      mode === 'signup' ? theme.accent : theme.surfaceMuted,
                    borderColor:
                      mode === 'signup' ? theme.accent : theme.border,
                  },
                ]}
                onPress={() => {
                  setMode('signup');
                  setError(null);
                }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: mode === 'signup' ? theme.onAccent : theme.text },
                  ]}
                >
                  Create account
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: mode === 'signin' }}
                style={[
                  styles.segmentBtn,
                  {
                    backgroundColor:
                      mode === 'signin' ? theme.accent : theme.surfaceMuted,
                    borderColor:
                      mode === 'signin' ? theme.accent : theme.border,
                  },
                ]}
                onPress={() => {
                  setMode('signin');
                  setError(null);
                }}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: mode === 'signin' ? theme.onAccent : theme.text },
                  ]}
                >
                  Sign in
                </Text>
              </Pressable>
            </View>

            {mode === 'signup' && (
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: theme.textMuted }]}>
                  NAME
                </Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Your name"
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="words"
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.background,
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.textMuted }]}>
                EMAIL
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={theme.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.input,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                    color: theme.text,
                  },
                ]}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={[styles.label, { color: theme.textMuted }]}>
                PASSWORD
              </Text>
              <View
                style={[
                  styles.passwordWrap,
                  {
                    backgroundColor: theme.background,
                    borderColor: theme.border,
                  },
                ]}
              >
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="At least 4 characters"
                  placeholderTextColor={theme.textMuted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  style={[styles.passwordInput, { color: theme.text }]}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? 'Hide password' : 'Show password'
                  }
                  style={styles.eyeBtn}
                  onPress={() => setShowPassword((s) => !s)}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={theme.textMuted}
                  />
                </Pressable>
              </View>
            </View>

            {error && (
              <View
                style={[styles.errorBox, { backgroundColor: theme.dangerSoft }]}
              >
                <Ionicons
                  name="alert-circle-outline"
                  size={20}
                  color={theme.danger}
                />
                <Text style={[styles.errorText, { color: theme.danger }]}>
                  {error}
                </Text>
              </View>
            )}
          </View>

          <Pressable
            accessibilityRole="button"
            style={[
              styles.submitBtn,
              { backgroundColor: theme.accent },
              submitting && styles.btnDisabled,
            ]}
            disabled={submitting}
            onPress={handleSubmit}
          >
            {submitting ? (
              <ActivityIndicator color={theme.onAccent} />
            ) : (
              <>
                <Text style={[styles.submitText, { color: theme.onAccent }]}>
                  {mode === 'signup' ? 'Start studying' : 'Sign in'}
                </Text>
                <Ionicons
                  name="arrow-forward"
                  size={20}
                  color={theme.onAccent}
                />
              </>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    justifyContent: 'center',
    flexGrow: 1,
  },
  header: { alignItems: 'center', marginBottom: spacing.md },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  title: { ...typography.display },
  subtitle: {
    ...typography.body,
    textAlign: 'center',
    marginTop: spacing.xs,
    maxWidth: 320,
  },
  card: {
    borderRadius: radii.lg,
    padding: spacing.sm,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  segmentRow: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.sm },
  segmentBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: { ...typography.label },
  fieldGroup: { marginBottom: spacing.sm },
  label: { ...typography.caption, letterSpacing: 1, marginBottom: spacing.xs },
  input: {
    ...typography.body,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
  },
  passwordWrap: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingLeft: spacing.sm,
  },
  passwordInput: { ...typography.body, flex: 1, minHeight: 48 },
  eyeBtn: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    padding: spacing.sm,
  },
  errorText: { ...typography.caption, flex: 1 },
  submitBtn: {
    minHeight: 56,
    borderRadius: radii.lg,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  btnDisabled: { opacity: 0.6 },
  submitText: { ...typography.bodyStrong },
});
