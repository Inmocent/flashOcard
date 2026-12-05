import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { testAiConnection } from '../services/scanner';
import { colors } from '../theme';
import { AppSettings, AuthUser, ProfileStats } from '../types';
import { calculateLevel } from '../utils/gamification';

type Props = {
  cardCount: number;
  deckCount: number;
  authUser: AuthUser | null;
  stats: ProfileStats;
  settings: AppSettings;
  onUpdateStats: (patch: Partial<ProfileStats>) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSignOut: () => void;
  onReset: () => void;
};

export function SettingsScreen({
  cardCount,
  deckCount,
  authUser,
  stats,
  settings,
  onUpdateStats,
  onUpdateSettings,
  onSignOut,
  onReset,
}: Props) {
  const [showKey, setShowKey] = useState(false);
  const [pinDraft, setPinDraft] = useState(stats.invitePin ?? '');
  const [editingPin, setEditingPin] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const levelInfo = calculateLevel(stats.xp);
  const activeKey =
    settings.aiProvider === 'gemini'
      ? settings.geminiApiKey
      : settings.openRouterApiKey;

  async function runVerifyAi() {
    setTestingAi(true);
    setAiStatus(null);
    const res = await testAiConnection({
      provider: settings.aiProvider,
      apiKey: activeKey,
      proxyUrl: settings.aiProxyUrl,
    });
    setAiStatus({ ok: res.ok, message: res.message });
    setTestingAi(false);
  }

  function savePin() {
    const clean = pinDraft.replace(/[^0-9]/g, '');
    if (clean.length > 0 && clean.length < 4) {
      Alert.alert('PIN too short', 'Enter a 4–6 digit PIN, or leave empty to disable.');
      return;
    }
    onUpdateStats({ invitePin: clean || null });
    setEditingPin(false);
    Alert.alert(
      clean ? 'Access PIN saved' : 'Access PIN removed',
      clean ? 'The app will ask for this PIN on launch.' : 'PIN lock is now turned off.'
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll}>
      <View style={styles.hero}>
        <View style={styles.levelBadge}>
          <Text style={styles.levelText}>LVL {levelInfo.level}</Text>
        </View>
        <Text style={styles.heroTitle}>{stats.displayName || 'Study Group'}</Text>
        {authUser?.email ? (
          <Text style={styles.heroEmail}>{authUser.email}</Text>
        ) : null}
        <Text style={styles.heroSub}>
          {stats.xp} Total XP · {stats.dailyStreak} day streak · {deckCount} decks · {cardCount} cards
        </Text>
        <Pressable style={styles.signOutBtn} onPress={onSignOut}>
          <Ionicons name="log-out-outline" size={16} color={colors.purple} />
          <Text style={styles.signOutText}>Switch Account / Sign Out</Text>
        </Pressable>
      </View>

      {/* PROFILE & GAMIFICATION */}
      <Text style={styles.sectionLabel}>PROFILE & DAILY GOAL</Text>
      <View style={styles.card}>
        <Text style={styles.fieldLabel}>Your Display Name</Text>
        <TextInput
          value={stats.displayName}
          onChangeText={(val) => onUpdateStats({ displayName: val })}
          placeholder="Your name"
          placeholderTextColor={colors.muted}
          style={styles.input}
        />

        <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Daily XP Goal</Text>
        <View style={styles.goalRow}>
          {[30, 50, 100].map((goal) => (
            <Pressable
              key={goal}
              style={[
                styles.goalChip,
                stats.dailyGoal === goal && styles.goalChipActive,
              ]}
              onPress={() => onUpdateStats({ dailyGoal: goal })}
            >
              <Text
                style={[
                  styles.goalChipText,
                  stats.dailyGoal === goal && styles.goalChipTextActive,
                ]}
              >
                {goal} XP
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* AI PHOTO SCANNER */}
      <Text style={styles.sectionLabel}>FREE AI PHOTO SCANNER</Text>
      <View style={styles.card}>
        <View style={styles.goalRow}>
          <Pressable
            style={[
              styles.goalChip,
              settings.aiProvider === 'proxy' && styles.goalChipActive,
            ]}
            onPress={() => {
              onUpdateSettings({ aiProvider: 'proxy' });
              setAiStatus(null);
            }}
          >
            <Text
              style={[
                styles.goalChipText,
                settings.aiProvider === 'proxy' && styles.goalChipTextActive,
              ]}
            >
              Owner Proxy
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.goalChip,
              settings.aiProvider === 'gemini' && styles.goalChipActive,
            ]}
            onPress={() => {
              onUpdateSettings({ aiProvider: 'gemini' });
              setAiStatus(null);
            }}
          >
            <Text
              style={[
                styles.goalChipText,
                settings.aiProvider === 'gemini' && styles.goalChipTextActive,
              ]}
            >
              Gemini
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.goalChip,
              settings.aiProvider === 'openrouter' && styles.goalChipActive,
            ]}
            onPress={() => {
              onUpdateSettings({ aiProvider: 'openrouter' });
              setAiStatus(null);
            }}
          >
            <Text
              style={[
                styles.goalChipText,
                settings.aiProvider === 'openrouter' && styles.goalChipTextActive,
              ]}
            >
              OpenRouter
            </Text>
          </Pressable>
        </View>

        <View style={[styles.rowBetween, { marginTop: 14 }]}>
          <Text style={styles.fieldLabel}>
            {settings.aiProvider === 'proxy'
              ? 'Managed Proxy URL'
              : settings.aiProvider === 'gemini'
              ? 'Gemini API Key'
              : 'OpenRouter API Key'}
          </Text>
          {settings.aiProvider !== 'proxy' && (
            <Pressable onPress={() => setShowKey((s) => !s)}>
              <Text style={styles.linkText}>{showKey ? 'Hide' : 'Show'}</Text>
            </Pressable>
          )}
        </View>
        <TextInput
          value={
            settings.aiProvider === 'proxy' ? settings.aiProxyUrl : activeKey
          }
          onChangeText={(val) => {
            if (settings.aiProvider === 'proxy') {
              onUpdateSettings({ aiProxyUrl: val.trim() });
            } else if (settings.aiProvider === 'gemini') {
              onUpdateSettings({ geminiApiKey: val.trim() });
            } else {
              onUpdateSettings({ openRouterApiKey: val.trim() });
            }
            setAiStatus(null);
          }}
          secureTextEntry={settings.aiProvider !== 'proxy' && !showKey}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={
            settings.aiProvider === 'proxy'
              ? 'https://your-worker.workers.dev'
              : settings.aiProvider === 'gemini'
              ? 'AIza... (or EXPO_PUBLIC_GEMINI_API_KEY)'
              : 'sk-or-... (or EXPO_PUBLIC_OPENROUTER_API_KEY)'
          }
          placeholderTextColor={colors.muted}
          style={styles.input}
        />

        <View style={[styles.goalRow, { marginTop: 10 }]}>
          {settings.aiProvider !== 'proxy' && (
            <Pressable
              style={styles.smallBtn}
              onPress={() =>
                Linking.openURL(
                  settings.aiProvider === 'gemini'
                    ? 'https://aistudio.google.com/apikey'
                    : 'https://openrouter.ai/keys'
                )
              }
            >
              <Text style={styles.smallBtnText}>Get free key ↗</Text>
            </Pressable>
          )}
          <Pressable
            style={[styles.smallBtn, { flex: 1, alignItems: 'center' }]}
            disabled={testingAi}
            onPress={runVerifyAi}
          >
            {testingAi ? (
              <ActivityIndicator size="small" color={colors.purple} />
            ) : (
              <Text style={styles.smallBtnText}>Verify AI Connection</Text>
            )}
          </Pressable>
        </View>

        {aiStatus && (
          <Text
            style={[
              styles.helper,
              {
                color: aiStatus.ok ? colors.green : colors.red,
                fontWeight: '700',
              },
            ]}
          >
            {aiStatus.message}
          </Text>
        )}

        <Text style={styles.helper}>
          Supports 2-column & 3-column (eng - spell - kz) sheets. Uses free-tier Gemini (`gemini-2.5-flash` → `2.0-flash`) or free OpenRouter vision models, with offline OCR fallback on web.
        </Text>
      </View>

      {/* PRIVATE GROUP ACCESS */}
      <Text style={styles.sectionLabel}>PRIVATE GROUP ACCESS</Text>
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.settingTitle}>Group Access PIN</Text>
            <Text style={styles.settingSub}>
              {stats.invitePin ? 'Enabled (asks on launch)' : 'Off (open directly)'}
            </Text>
          </View>
          <Pressable
            style={styles.smallBtn}
            onPress={() => {
              setPinDraft(stats.invitePin ?? '');
              setEditingPin((e) => !e);
            }}
          >
            <Text style={styles.smallBtnText}>
              {editingPin ? 'Cancel' : stats.invitePin ? 'Change PIN' : 'Set PIN'}
            </Text>
          </Pressable>
        </View>

        {editingPin && (
          <View style={{ marginTop: 12 }}>
            <TextInput
              value={pinDraft}
              onChangeText={(v) => setPinDraft(v.replace(/[^0-9]/g, '').slice(0, 6))}
              keyboardType="number-pad"
              secureTextEntry
              placeholder="4-6 digits (empty = disable)"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
            <Pressable style={styles.savePinBtn} onPress={savePin}>
              <Text style={styles.savePinText}>Save PIN Setting</Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* PREFERENCES & RESET */}
      <Text style={styles.sectionLabel}>STUDY PREFERENCES</Text>
      <View style={styles.card}>
        <Pressable
          style={styles.settingRow}
          onPress={() =>
            onUpdateSettings({
              soundEnabled: !settings.soundEnabled,
            })
          }
        >
          <View>
            <Text style={styles.settingTitle}>Game Sound Effects</Text>
            <Text style={styles.settingSub}>
              {settings.soundEnabled ? 'On (combo chimes & victory)' : 'Muted'}
            </Text>
          </View>
          <Ionicons
            name={settings.soundEnabled ? 'volume-high-outline' : 'volume-mute-outline'}
            size={20}
            color={colors.purple}
          />
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          style={styles.settingRow}
          onPress={() =>
            onUpdateSettings({
              appLanguage: settings.appLanguage === 'English' ? 'Русский' : 'English',
            })
          }
        >
          <View>
            <Text style={styles.settingTitle}>Interface Language</Text>
            <Text style={styles.settingSub}>{settings.appLanguage}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted} />
        </Pressable>

        <View style={styles.divider} />

        <Pressable style={styles.settingRow} onPress={onReset}>
          <View>
            <Text style={[styles.settingTitle, { color: colors.red }]}>
              Reset Local Data
            </Text>
            <Text style={styles.settingSub}>
              Restore starter decks and clear XP/history
            </Text>
          </View>
          <Ionicons name="trash-outline" size={18} color={colors.red} />
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: 20, paddingBottom: 105 },
  hero: {
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    marginBottom: 18,
  },
  levelBadge: {
    backgroundColor: colors.pale,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 14,
    marginBottom: 10,
  },
  levelText: { color: colors.purple, fontWeight: '800', fontSize: 12, letterSpacing: 1 },
  heroTitle: { color: colors.ink, fontSize: 21, fontWeight: '800' },
  heroEmail: { color: colors.purple, fontSize: 12, fontWeight: '700', marginTop: 2 },
  heroSub: { color: colors.muted, fontSize: 12, marginTop: 4, textAlign: 'center' },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.pale,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    marginTop: 12,
  },
  signOutText: { color: colors.purple, fontWeight: '800', fontSize: 12 },
  sectionLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.3,
    marginBottom: 8,
    marginTop: 6,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 14,
  },
  fieldLabel: { color: colors.ink, fontSize: 13, fontWeight: '700', marginBottom: 8 },
  input: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: colors.ink,
  },
  goalRow: { flexDirection: 'row', gap: 8 },
  goalChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
  },
  goalChipActive: { backgroundColor: colors.purple, borderColor: colors.purple },
  goalChipText: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  goalChipTextActive: { color: colors.white },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkText: { color: colors.purple, fontWeight: '800', fontSize: 13 },
  helper: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 8 },
  settingTitle: { color: colors.ink, fontWeight: '700', fontSize: 14 },
  settingSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  smallBtn: {
    backgroundColor: colors.pale,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  smallBtnText: { color: colors.purple, fontWeight: '800', fontSize: 12 },
  savePinBtn: {
    backgroundColor: colors.purple,
    borderRadius: 11,
    padding: 12,
    alignItems: 'center',
    marginTop: 10,
  },
  savePinText: { color: colors.white, fontWeight: '800', fontSize: 13 },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 12 },
});
