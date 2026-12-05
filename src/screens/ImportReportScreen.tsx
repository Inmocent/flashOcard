import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  analyzePhotoWithGemini,
  analyzePhotoWithOfflineOcr,
  analyzePhotoWithOpenRouter,
  analyzePhotoWithProxy,
  buildReportFromText,
  resolveImageBase64,
  testAiConnection,
} from '../services/scanner';
import { colors, deckColors, LANGUAGES } from '../theme';
import {
  AiProvider,
  Card,
  Deck,
  Language,
  ScanCandidate,
  ScanReport,
  SkippedItem,
  SkipReason,
} from '../types';
import { makeId } from '../utils/gamification';

type Props = {
  decks: Deck[];
  cards: Card[];
  initialDeckId: string;
  initialMode?: 'new' | 'existing';
  userEmail?: string;
  userName?: string;
  aiProvider: AiProvider;
  aiProxyUrl: string;
  geminiApiKey: string;
  openRouterApiKey: string;
  onSaveAiConfig: (patch: {
    aiProvider?: AiProvider;
    aiProxyUrl?: string;
    geminiApiKey?: string;
    openRouterApiKey?: string;
  }) => void;
  onBack: () => void;
  onConfirmSave: (params: {
    mode: 'new' | 'existing';
    existingDeckId: string;
    newDeckTitle: string;
    newDeckLanguage: Language;
    newDeckColor: string;
    cardsToAdd: Array<{
      term: string;
      pronunciation?: string;
      translation: string;
    }>;
  }) => void;
};

const SKIP_LABELS: Record<SkipReason, { label: string; bg: string; fg: string }> = {
  missing_translation: { label: 'Missing translation', bg: colors.orangePale, fg: colors.orange },
  unclear: { label: 'Unclear / cut off', bg: colors.redPale, fg: colors.red },
  duplicate: { label: 'Already in deck', bg: colors.pale, fg: colors.purple },
  non_vocab: { label: 'Header / skipped', bg: '#EFEFF4', fg: colors.muted },
};

export function ImportReportScreen({
  decks,
  cards,
  initialDeckId,
  initialMode = 'new',
  userEmail,
  userName,
  aiProvider,
  aiProxyUrl,
  geminiApiKey,
  openRouterApiKey,
  onSaveAiConfig,
  onBack,
  onConfirmSave,
}: Props) {
  const [step, setStep] = useState<'choose' | 'report'>('choose');
  const [targetMode, setTargetMode] = useState<'new' | 'existing'>(initialMode);
  const [targetDeckId, setTargetDeckId] = useState<string>(initialDeckId || decks[0]?.id || '');
  const [newDeckTitle, setNewDeckTitle] = useState('');
  const [newDeckLanguage, setNewDeckLanguage] = useState<Language>('Russian');
  const [newDeckColor, setNewDeckColor] = useState(
    deckColors[decks.length % deckColors.length]
  );

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');
  const [pasteText, setPasteText] = useState('');

  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<ScanReport | null>(null);
  const [showRawPreview, setShowRawPreview] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [showQuickAiBox, setShowQuickAiBox] = useState(false);
  const [testingKey, setTestingKey] = useState(false);
  const [keyStatusMsg, setKeyStatusMsg] = useState<string | null>(null);

  const activeAiKey =
    aiProvider === 'gemini' ? geminiApiKey.trim() : openRouterApiKey.trim();
  const hasManagedProxy = aiProxyUrl.trim().length > 0;
  const hasAnyAi = hasManagedProxy || activeAiKey.length > 0 || geminiApiKey.trim().length > 0 || openRouterApiKey.trim().length > 0;

  const existingCardsForCheck =
    targetMode === 'existing'
      ? cards.filter((c) => c.deckId === targetDeckId)
      : [];

  async function pickPhoto(useCamera: boolean) {
    setErrorMsg(null);
    const permission = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        'Permission needed',
        `Please allow ${useCamera ? 'camera' : 'photo library'} access to scan a page.`
      );
      return;
    }

    // Quality 1: OCR and AI vision both lose accuracy on recompressed photos.
    const result = useCamera
      ? await ImagePicker.launchCameraAsync({ quality: 1, base64: true })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 1,
          base64: true,
        });

    if (!result.canceled && result.assets[0]) {
      const asset = result.assets[0];
      setImageUri(asset.uri);
      setImageBase64(asset.base64 ?? null);
      setImageMimeType(asset.mimeType ?? 'image/jpeg');
    }
  }

  function applyReport(nextReport: ScanReport) {
    setReport(nextReport);
    if (targetMode === 'new' && !newDeckTitle.trim()) {
      setNewDeckTitle(nextReport.suggestedDeckTitle);
      setNewDeckLanguage(nextReport.detectedLanguage);
    }
    setStep('report');
  }

  async function runQuickVerify() {
    setTestingKey(true);
    setKeyStatusMsg(null);
    const res = await testAiConnection({
      provider: aiProvider,
      apiKey: activeAiKey,
      proxyUrl: aiProxyUrl,
    });
    setKeyStatusMsg(res.message);
    setTestingKey(false);
  }

  async function runPhotoAnalysis() {
    if (!imageUri || analyzing) return;
    setAnalyzing(true);
    setErrorMsg(null);

    try {
      const hasPrimaryKey = activeAiKey.length > 0;
      const hasFallbackOpenRouter =
        aiProvider !== 'openrouter' && openRouterApiKey.trim().length > 0;
      const hasFallbackGemini =
        aiProvider !== 'gemini' && geminiApiKey.trim().length > 0;

      if (hasManagedProxy || hasPrimaryKey || hasFallbackOpenRouter || hasFallbackGemini) {
        const b64 = await resolveImageBase64(imageUri, imageBase64);
        if (b64) {
          try {
            if (hasManagedProxy && (aiProvider === 'proxy' || !hasPrimaryKey)) {
              const proxyReport = await analyzePhotoWithProxy({
                base64: b64,
                mimeType: imageMimeType,
                proxyUrl: aiProxyUrl,
                userEmail,
                userName,
                existingCards: existingCardsForCheck,
              });
              applyReport(proxyReport);
              return;
            }
            if (aiProvider === 'gemini' && geminiApiKey.trim()) {
              const aiReport = await analyzePhotoWithGemini({
                base64: b64,
                mimeType: imageMimeType,
                apiKey: geminiApiKey,
                existingCards: existingCardsForCheck,
              });
              applyReport(aiReport);
              return;
            }
            if (aiProvider === 'openrouter' && openRouterApiKey.trim()) {
              const aiReport = await analyzePhotoWithOpenRouter({
                base64: b64,
                mimeType: imageMimeType,
                apiKey: openRouterApiKey,
                existingCards: existingCardsForCheck,
              });
              applyReport(aiReport);
              return;
            }
          } catch (aiErr) {
            const msg = aiErr instanceof Error ? aiErr.message : 'AI request failed';
            // Try secondary AI provider if configured, then offline OCR on web.
            try {
              if (hasFallbackOpenRouter) {
                const alt = await analyzePhotoWithOpenRouter({
                  base64: b64,
                  mimeType: imageMimeType,
                  apiKey: openRouterApiKey,
                  existingCards: existingCardsForCheck,
                });
                alt.warnings.unshift(`Gemini fell back to OpenRouter: ${msg}`);
                applyReport(alt);
                return;
              }
              if (hasFallbackGemini) {
                const alt = await analyzePhotoWithGemini({
                  base64: b64,
                  mimeType: imageMimeType,
                  apiKey: geminiApiKey,
                  existingCards: existingCardsForCheck,
                });
                alt.warnings.unshift(`OpenRouter fell back to Gemini: ${msg}`);
                applyReport(alt);
                return;
              }
            } catch {
              // continue to offline OCR fallback
            }

            try {
              const ocrReport = await analyzePhotoWithOfflineOcr({
                imageUri,
                existingCards: existingCardsForCheck,
              });
              ocrReport.warnings.unshift(`AI vision fell back to offline OCR: ${msg}`);
              applyReport(ocrReport);
              return;
            } catch {
              setErrorMsg(`AI analysis failed: ${msg}`);
              return;
            }
          }
        }
      }

      const ocrReport = await analyzePhotoWithOfflineOcr({
        imageUri,
        existingCards: existingCardsForCheck,
      });
      applyReport(ocrReport);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not analyze photo. Connect a free Gemini/OpenRouter key above or paste text below.'
      );
    } finally {
      setAnalyzing(false);
    }
  }

  function runTextAnalysis() {
    if (!pasteText.trim()) {
      Alert.alert('Paste text first', 'Add a list of term — translation pairs to generate a report.');
      return;
    }
    setErrorMsg(null);
    const textReport = buildReportFromText(pasteText, existingCardsForCheck, 'text');
    applyReport(textReport);
  }

  function updateCandidate(
    id: string,
    field: 'term' | 'pronunciation' | 'translation',
    value: string
  ) {
    setReport((prev) =>
      prev
        ? {
            ...prev,
            candidates: prev.candidates.map((c) =>
              c.id === id ? { ...c, [field]: value } : c
            ),
          }
        : prev
    );
  }

  function toggleCandidate(id: string) {
    setReport((prev) =>
      prev
        ? {
            ...prev,
            candidates: prev.candidates.map((c) =>
              c.id === id ? { ...c, selected: !c.selected } : c
            ),
          }
        : prev
    );
  }

  function removeCandidate(id: string) {
    setReport((prev) =>
      prev
        ? {
            ...prev,
            candidates: prev.candidates.filter((c) => c.id !== id),
          }
        : prev
    );
  }

  function addBlankCandidate() {
    setReport((prev) =>
      prev
        ? {
            ...prev,
            candidates: [
              ...prev.candidates,
              {
                id: makeId(),
                term: '',
                translation: '',
                selected: true,
                confidence: 'high',
                note: 'Added manually',
              },
            ],
          }
        : prev
    );
  }

  function rescueSkippedItem(item: SkippedItem) {
    const newCandidate: ScanCandidate = {
      id: makeId(),
      term: item.partialTerm || item.rawText,
      translation: item.partialTranslation || '',
      selected: true,
      confidence: 'low',
      note: 'Rescued from skipped — verify both sides',
    };
    setReport((prev) =>
      prev
        ? {
            ...prev,
            candidates: [newCandidate, ...prev.candidates],
            skipped: prev.skipped.filter((s) => s.id !== item.id),
          }
        : prev
    );
  }

  function toggleAllCandidates(selectAll: boolean) {
    setReport((prev) =>
      prev
        ? {
            ...prev,
            candidates: prev.candidates.map((c) => ({ ...c, selected: selectAll })),
          }
        : prev
    );
  }

  const validSelected =
    report?.candidates.filter(
      (c) => c.selected && c.term.trim().length > 0 && c.translation.trim().length > 0
    ) ?? [];
  const incompleteSelected =
    report?.candidates.filter(
      (c) => c.selected && (!c.term.trim() || !c.translation.trim())
    ) ?? [];
  const duplicateCount =
    report?.skipped.filter((s) => s.reason === 'duplicate').length ?? 0;
  const skippedOtherCount =
    report?.skipped.filter((s) => s.reason !== 'duplicate').length ?? 0;

  function handleOpenConfirm() {
    if (targetMode === 'new' && !newDeckTitle.trim()) {
      Alert.alert('Deck title needed', 'Enter a name for your new deck before saving.');
      return;
    }
    if (incompleteSelected.length > 0) {
      Alert.alert(
        'Finish incomplete cards',
        `${incompleteSelected.length} selected card(s) are missing a term or translation. Complete or uncheck them first.`
      );
      return;
    }
    if (validSelected.length === 0) {
      Alert.alert('No cards selected', 'Select or add at least one complete card to save.');
      return;
    }
    setConfirmOpen(true);
  }

  function executeSave() {
    setConfirmOpen(false);
    onConfirmSave({
      mode: targetMode,
      existingDeckId: targetDeckId,
      newDeckTitle: newDeckTitle.trim() || 'Scanned Study Deck',
      newDeckLanguage,
      newDeckColor,
      cardsToAdd: validSelected.map((c) => ({
        term: c.term.trim(),
        pronunciation: c.pronunciation?.trim() || undefined,
        translation: c.translation.trim(),
      })),
    });
  }

  const targetDeckObj = decks.find((d) => d.id === targetDeckId) ?? decks[0];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable
          onPress={() => {
            if (step === 'report') {
              setStep('choose');
            } else {
              onBack();
            }
          }}
        >
          <Text style={styles.back}>
            {step === 'report' ? '‹  Back to photo / text' : '‹  Back'}
          </Text>
        </Pressable>

        <Text style={styles.kicker}>
          {step === 'choose' ? 'SCAN & EXTRACT' : 'PRE-SAVE AI REPORT'}
        </Text>
        <Text style={styles.heading}>
          {step === 'choose'
            ? 'Scan a page into a deck.'
            : 'Review report & confirm.'}
        </Text>
        <Text style={styles.subtitle}>
          {step === 'choose'
            ? 'Capture notes or a textbook page. You will see a full report of what will be added and what was skipped before anything is saved.'
            : 'Inspect what the scanner extracted, rescue anything it skipped, and confirm when ready.'}
        </Text>

        {step === 'choose' ? (
          <>
            <View style={styles.cardBox}>
              <Text style={styles.boxLabel}>WHERE SHOULD THESE CARDS GO?</Text>
              <View style={styles.segmentRow}>
                <Pressable
                  style={[
                    styles.segmentBtn,
                    targetMode === 'new' && styles.segmentActive,
                  ]}
                  onPress={() => setTargetMode('new')}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={16}
                    color={targetMode === 'new' ? colors.white : colors.ink}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      targetMode === 'new' && styles.segmentTextActive,
                    ]}
                  >
                    Create New Deck
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.segmentBtn,
                    targetMode === 'existing' && styles.segmentActive,
                  ]}
                  onPress={() => setTargetMode('existing')}
                >
                  <Ionicons
                    name="albums-outline"
                    size={16}
                    color={targetMode === 'existing' ? colors.white : colors.ink}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      targetMode === 'existing' && styles.segmentTextActive,
                    ]}
                  >
                    Existing Deck
                  </Text>
                </Pressable>
              </View>

              {targetMode === 'new' ? (
                <View style={styles.targetFields}>
                  <TextInput
                    value={newDeckTitle}
                    onChangeText={setNewDeckTitle}
                    placeholder="New deck title (or let AI suggest one)"
                    placeholderTextColor={colors.muted}
                    style={styles.input}
                  />
                  <View style={styles.chipRow}>
                    {LANGUAGES.map((lang) => (
                      <Pressable
                        key={lang}
                        style={[
                          styles.langChip,
                          newDeckLanguage === lang && styles.langChipActive,
                        ]}
                        onPress={() => setNewDeckLanguage(lang)}
                      >
                        <Text
                          style={[
                            styles.langChipText,
                            newDeckLanguage === lang && styles.langChipTextActive,
                          ]}
                        >
                          {lang}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : (
                <View style={styles.chipRow}>
                  {decks.map((deck) => (
                    <Pressable
                      key={deck.id}
                      style={[
                        styles.langChip,
                        targetDeckId === deck.id && styles.langChipActive,
                      ]}
                      onPress={() => setTargetDeckId(deck.id)}
                    >
                      <Text
                        style={[
                          styles.langChipText,
                          targetDeckId === deck.id && styles.langChipTextActive,
                        ]}
                      >
                        {deck.title}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            <Pressable
              style={styles.modeBanner}
              onPress={() => setShowQuickAiBox((v) => !v)}
            >
              <Ionicons
                name={hasAnyAi ? 'sparkles' : 'scan-outline'}
                size={20}
                color={hasAnyAi ? colors.purple : colors.orange}
              />
              <View style={styles.grow}>
                <Text style={styles.modeTitle}>
                  {hasManagedProxy
                    ? 'Managed Cloud AI Ready (Zero Setup)'
                    : hasAnyAi
                    ? `${aiProvider === 'gemini' ? 'Gemini Free' : 'OpenRouter Free'} AI Vision Ready`
                    : 'Offline OCR Only (Cannot Translate)'}
                </Text>
                <Text style={styles.modeSub}>
                  {hasManagedProxy
                    ? 'Connected via owner proxy — supports eng - spell - kz & handwriting automatically.'
                    : hasAnyAi
                    ? 'Understands 2-column & 3-column (eng - spell - kz) sheets. Tap to edit.'
                    : 'Offline OCR reads printed text on web only. Tap here to connect free AI or a proxy.'}
                </Text>
              </View>
              <Ionicons
                name={showQuickAiBox ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={colors.muted}
              />
            </Pressable>

            {showQuickAiBox && (
              <View style={styles.cardBox}>
                <View style={styles.segmentRow}>
                  <Pressable
                    style={[
                      styles.segmentBtn,
                      aiProvider === 'gemini' && styles.segmentActive,
                    ]}
                    onPress={() => {
                      onSaveAiConfig({ aiProvider: 'gemini' });
                      setKeyStatusMsg(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        aiProvider === 'gemini' && styles.segmentTextActive,
                      ]}
                    >
                      Gemini Free
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[
                      styles.segmentBtn,
                      aiProvider === 'openrouter' && styles.segmentActive,
                    ]}
                    onPress={() => {
                      onSaveAiConfig({ aiProvider: 'openrouter' });
                      setKeyStatusMsg(null);
                    }}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        aiProvider === 'openrouter' && styles.segmentTextActive,
                      ]}
                    >
                      OpenRouter Free
                    </Text>
                  </Pressable>
                </View>

                <TextInput
                  value={aiProvider === 'gemini' ? geminiApiKey : openRouterApiKey}
                  onChangeText={(val) => {
                    if (aiProvider === 'gemini') {
                      onSaveAiConfig({ geminiApiKey: val.trim() });
                    } else {
                      onSaveAiConfig({ openRouterApiKey: val.trim() });
                    }
                    setKeyStatusMsg(null);
                  }}
                  placeholder={
                    aiProvider === 'gemini'
                      ? 'Paste free Gemini API key (aistudio.google.com/apikey)'
                      : 'Paste free OpenRouter API key (openrouter.ai/keys)'
                  }
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[styles.input, { marginTop: 10 }]}
                />

                <Pressable
                  style={[styles.secondaryBtn, { marginTop: 10, padding: 11 }]}
                  disabled={testingKey}
                  onPress={runQuickVerify}
                >
                  <Text style={styles.secondaryBtnText}>
                    {testingKey ? 'Verifying connection...' : 'Verify Free AI Connection'}
                  </Text>
                </Pressable>

                {keyStatusMsg && (
                  <Text style={[styles.modeSub, { marginTop: 8, color: colors.ink }]}>
                    {keyStatusMsg}
                  </Text>
                )}
              </View>
            )}

            <View style={styles.photoBtnRow}>
              <Pressable style={styles.photoActionBtn} onPress={() => pickPhoto(true)}>
                <Ionicons name="camera-outline" size={26} color={colors.purple} />
                <Text style={styles.photoActionTitle}>Take Photo</Text>
                <Text style={styles.photoActionSub}>Camera scan</Text>
              </Pressable>
              <Pressable style={styles.photoActionBtn} onPress={() => pickPhoto(false)}>
                <Ionicons name="images-outline" size={26} color={colors.purple} />
                <Text style={styles.photoActionTitle}>Gallery</Text>
                <Text style={styles.photoActionSub}>Pick image</Text>
              </Pressable>
            </View>

            {imageUri && (
              <View style={styles.previewCard}>
                <Image source={{ uri: imageUri }} style={styles.previewImg} />
                <View style={styles.grow}>
                  <Text style={styles.previewTitle}>Photo ready for inspection</Text>
                  <Text style={styles.previewSub}>
                    Tap Analyze below to generate your pre-save report.
                  </Text>
                  <Pressable
                    style={[styles.primaryBtn, analyzing && styles.btnDisabled]}
                    disabled={analyzing}
                    onPress={runPhotoAnalysis}
                  >
                    {analyzing ? (
                      <ActivityIndicator color={colors.white} size="small" />
                    ) : (
                      <Ionicons name="sparkles-outline" size={18} color={colors.white} />
                    )}
                    <Text style={styles.primaryBtnText}>
                      {analyzing ? 'Analyzing photo…' : 'Analyze Photo & Show Report'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {errorMsg && (
              <View style={styles.warningBox}>
                <Ionicons name="alert-circle-outline" size={20} color={colors.red} />
                <Text style={styles.warningText}>{errorMsg}</Text>
              </View>
            )}

            <Text style={styles.orLabel}>OR PASTE NOTES / VOCABULARY LIST</Text>
            <TextInput
              multiline
              value={pasteText}
              onChangeText={setPasteText}
              placeholder={'Hemostasis — Гемостаз\nInflammation — Воспаление\nResilience'}
              placeholderTextColor={colors.muted}
              style={[styles.input, styles.textArea]}
            />
            <Pressable style={styles.secondaryBtn} onPress={runTextAnalysis}>
              <Text style={styles.secondaryBtnText}>Generate Pre-Save Report from Text →</Text>
            </Pressable>
          </>
        ) : report ? (
          <>
            {/* OVERALL REPORT CARD */}
            <View style={styles.reportHero}>
              <View style={styles.reportHeaderRow}>
                <View style={styles.sourcePill}>
                  <Ionicons
                    name={
                      report.source === 'proxy' ||
                      report.source === 'gemini' ||
                      report.source === 'openrouter'
                        ? 'sparkles'
                        : 'document-text-outline'
                    }
                    size={14}
                    color={colors.purple}
                  />
                  <Text style={styles.sourcePillText}>
                    {report.source === 'proxy'
                      ? `Managed AI (${report.modelUsed ?? 'free'})`
                      : report.source === 'gemini'
                      ? `Gemini (${report.modelUsed ?? 'free'})`
                      : report.source === 'openrouter'
                      ? `OpenRouter (${report.modelUsed ?? 'free'})`
                      : report.source === 'ocr'
                      ? 'Offline OCR Report'
                      : 'Text Parser Report'}
                  </Text>
                </View>
                <Text style={styles.linesFoundText}>
                  {report.totalLinesFound} items scanned
                </Text>
              </View>

              <Text style={styles.reportSummaryText}>{report.overallSummary}</Text>

              <View style={styles.statsBadgeRow}>
                <View style={[styles.statPill, { backgroundColor: colors.greenPale }]}>
                  <Text style={[styles.statPillNum, { color: colors.green }]}>
                    {validSelected.length}
                  </Text>
                  <Text style={[styles.statPillLabel, { color: colors.green }]}>
                    To Add
                  </Text>
                </View>
                <View style={[styles.statPill, { backgroundColor: colors.orangePale }]}>
                  <Text style={[styles.statPillNum, { color: colors.orange }]}>
                    {skippedOtherCount}
                  </Text>
                  <Text style={[styles.statPillLabel, { color: colors.orange }]}>
                    Skipped / Forgot
                  </Text>
                </View>
                <View style={[styles.statPill, { backgroundColor: colors.pale }]}>
                  <Text style={[styles.statPillNum, { color: colors.purple }]}>
                    {duplicateCount}
                  </Text>
                  <Text style={[styles.statPillLabel, { color: colors.purple }]}>
                    Duplicates
                  </Text>
                </View>
              </View>

              {report.warnings.map((warn, idx) => (
                <View key={idx} style={styles.reportWarnRow}>
                  <Ionicons name="warning-outline" size={16} color={colors.orange} />
                  <Text style={styles.reportWarnText}>{warn}</Text>
                </View>
              ))}
            </View>

            {/* TARGET DECK SUMMARY & QUICK EDIT */}
            <View style={styles.cardBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.boxLabel}>TARGET DECK</Text>
                <Pressable
                  onPress={() =>
                    setTargetMode((prev) => (prev === 'new' ? 'existing' : 'new'))
                  }
                >
                  <Text style={styles.linkText}>
                    {targetMode === 'new' ? 'Switch to existing' : 'Create new instead'}
                  </Text>
                </Pressable>
              </View>

              {targetMode === 'new' ? (
                <View style={styles.targetFields}>
                  <TextInput
                    value={newDeckTitle}
                    onChangeText={setNewDeckTitle}
                    placeholder="New deck name"
                    placeholderTextColor={colors.muted}
                    style={styles.input}
                  />
                  <View style={styles.chipRow}>
                    {LANGUAGES.map((lang) => (
                      <Pressable
                        key={lang}
                        style={[
                          styles.langChip,
                          newDeckLanguage === lang && styles.langChipActive,
                        ]}
                        onPress={() => setNewDeckLanguage(lang)}
                      >
                        <Text
                          style={[
                            styles.langChipText,
                            newDeckLanguage === lang && styles.langChipTextActive,
                          ]}
                        >
                          {lang}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              ) : (
                <View style={styles.chipRow}>
                  {decks.map((deck) => (
                    <Pressable
                      key={deck.id}
                      style={[
                        styles.langChip,
                        targetDeckId === deck.id && styles.langChipActive,
                      ]}
                      onPress={() => setTargetDeckId(deck.id)}
                    >
                      <Text
                        style={[
                          styles.langChipText,
                          targetDeckId === deck.id && styles.langChipTextActive,
                        ]}
                      >
                        {deck.title}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>

            {/* ORIGINAL PHOTO / RAW TEXT ACCORDION */}
            {(imageUri || report.rawText) && (
              <Pressable
                style={styles.accordionHeader}
                onPress={() => setShowRawPreview((v) => !v)}
              >
                <Text style={styles.accordionTitle}>
                  {showRawPreview
                    ? 'Hide original photo & raw text'
                    : 'Inspect original photo & raw text'}
                </Text>
                <Ionicons
                  name={showRawPreview ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.purple}
                />
              </Pressable>
            )}

            {showRawPreview && (
              <View style={styles.rawBox}>
                {imageUri && (
                  <Image
                    source={{ uri: imageUri }}
                    style={styles.rawFullImage}
                    resizeMode="contain"
                  />
                )}
                {report.rawText ? (
                  <Text style={styles.rawText}>{report.rawText}</Text>
                ) : (
                  <Text style={styles.mutedSmall}>No raw transcription returned.</Text>
                )}
              </View>
            )}

            {/* SECTION 1: READY TO ADD */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>
                Going to Add ({validSelected.length}/{report.candidates.length})
              </Text>
              <View style={styles.miniLinks}>
                <Pressable onPress={() => toggleAllCandidates(true)}>
                  <Text style={styles.linkText}>All</Text>
                </Pressable>
                <Text style={styles.mutedSmall}>·</Text>
                <Pressable onPress={() => toggleAllCandidates(false)}>
                  <Text style={styles.linkText}>None</Text>
                </Pressable>
              </View>
            </View>

            {report.candidates.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>
                  No ready pairs yet. Rescue skipped items below or add a card manually.
                </Text>
              </View>
            ) : (
              report.candidates.map((item) => (
                <View key={item.id} style={styles.candidateCard}>
                  <Pressable
                    onPress={() => toggleCandidate(item.id)}
                    style={[styles.checkbox, item.selected && styles.checked]}
                  >
                    {item.selected && (
                      <Ionicons name="checkmark" size={16} color={colors.white} />
                    )}
                  </Pressable>
                  <View style={styles.grow}>
                    <View style={styles.candidateMetaRow}>
                      <View
                        style={[
                          styles.confBadge,
                          item.confidence === 'high'
                            ? { backgroundColor: colors.greenPale }
                            : item.confidence === 'medium'
                            ? { backgroundColor: colors.goldPale }
                            : { backgroundColor: colors.orangePale },
                        ]}
                      >
                        <Text
                          style={[
                            styles.confText,
                            item.confidence === 'high'
                              ? { color: colors.green }
                              : item.confidence === 'medium'
                              ? { color: '#996F00' }
                              : { color: colors.orange },
                          ]}
                        >
                          {item.confidence === 'high'
                            ? 'High match'
                            : item.confidence === 'medium'
                            ? 'Double-check'
                            : 'Needs review'}
                        </Text>
                      </View>
                      <Pressable onPress={() => removeCandidate(item.id)}>
                        <Ionicons name="trash-outline" size={16} color={colors.muted} />
                      </Pressable>
                    </View>
                    {item.note ? (
                      <Text style={styles.candidateNote}>{item.note}</Text>
                    ) : null}
                    <TextInput
                      value={item.term}
                      onChangeText={(val) => updateCandidate(item.id, 'term', val)}
                      placeholder="Term / front"
                      placeholderTextColor={colors.muted}
                      style={styles.rowInput}
                    />
                    {(item.pronunciation !== undefined && item.pronunciation !== '') && (
                      <TextInput
                        value={item.pronunciation}
                        onChangeText={(val) => updateCandidate(item.id, 'pronunciation', val)}
                        placeholder="Spelling / pronunciation (optional)"
                        placeholderTextColor={colors.muted}
                        style={[styles.rowInput, { marginTop: 6 }]}
                      />
                    )}
                    <TextInput
                      value={item.translation}
                      onChangeText={(val) => updateCandidate(item.id, 'translation', val)}
                      placeholder="Translation / definition"
                      placeholderTextColor={colors.muted}
                      style={[styles.rowInput, { marginTop: 6 }]}
                    />
                  </View>
                </View>
              ))
            )}

            <Pressable onPress={addBlankCandidate} style={styles.addRowBtn}>
              <Ionicons name="add-circle-outline" size={18} color={colors.purple} />
              <Text style={styles.linkText}>Add another card manually</Text>
            </Pressable>

            {/* SECTION 2: WHAT WAS FORGOT / SKIPPED / DUPLICATES */}
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>
                Skipped / Forgot / Duplicates ({report.skipped.length})
              </Text>
            </View>

            {report.skipped.length === 0 ? (
              <View style={styles.allCleanBox}>
                <Ionicons name="checkmark-circle" size={20} color={colors.green} />
                <Text style={styles.allCleanText}>
                  Nothing was skipped or forgotten! Every visible line matched cleanly.
                </Text>
              </View>
            ) : (
              report.skipped.map((item) => {
                const badge = SKIP_LABELS[item.reason];
                return (
                  <View key={item.id} style={styles.skippedCard}>
                    <View style={styles.rowBetween}>
                      <View style={[styles.confBadge, { backgroundColor: badge.bg }]}>
                        <Text style={[styles.confText, { color: badge.fg }]}>
                          {badge.label}
                        </Text>
                      </View>
                      <Pressable
                        style={styles.rescueBtn}
                        onPress={() => rescueSkippedItem(item)}
                      >
                        <Ionicons name="arrow-up-circle-outline" size={16} color={colors.purple} />
                        <Text style={styles.rescueText}>Fix & Add</Text>
                      </Pressable>
                    </View>
                    <Text style={styles.skippedRaw}>“{item.rawText}”</Text>
                    <Text style={styles.skippedDetail}>{item.detail}</Text>
                  </View>
                );
              })
            )}

            <Pressable style={styles.confirmMainBtn} onPress={handleOpenConfirm}>
              <Text style={styles.confirmMainText}>
                Review & Confirm ({validSelected.length} cards)
              </Text>
              <Ionicons name="arrow-forward" size={20} color={colors.white} />
            </Pressable>
          </>
        ) : null}
      </ScrollView>

      {/* FINAL CONFIRMATION MODAL */}
      <Modal
        visible={confirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              <Ionicons name="checkmark-done" size={28} color={colors.purple} />
            </View>
            <Text style={styles.modalTitle}>Confirm & Save?</Text>
            <Text style={styles.modalBody}>
              You are adding{' '}
              <Text style={styles.bold}>{validSelected.length} cards</Text> into{' '}
              <Text style={styles.bold}>
                {targetMode === 'new'
                  ? `new deck “${newDeckTitle.trim() || 'Scanned Study Deck'}” (${newDeckLanguage})`
                  : `“${targetDeckObj?.title ?? 'Deck'}”`}
              </Text>
              .
              {report && report.skipped.length > 0
                ? `\n\n${report.skipped.length} skipped/duplicate item(s) will not be added.`
                : ''}
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                style={styles.modalCancel}
                onPress={() => setConfirmOpen(false)}
              >
                <Text style={styles.modalCancelText}>Go back</Text>
              </Pressable>
              <Pressable style={styles.modalConfirm} onPress={executeSave}>
                <Text style={styles.modalConfirmText}>Confirm & Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.paper },
  scroll: { padding: 20, paddingBottom: 60, maxWidth: 720, width: '100%', alignSelf: 'center' },
  back: { color: colors.purple, fontWeight: '800', fontSize: 15, marginBottom: 16 },
  kicker: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 1.4, marginBottom: 6 },
  heading: { color: colors.ink, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 },
  subtitle: { color: colors.muted, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 18 },
  cardBox: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 14,
  },
  boxLabel: { color: colors.muted, fontSize: 10, fontWeight: '800', letterSpacing: 1.2, marginBottom: 10 },
  segmentRow: { flexDirection: 'row', gap: 8 },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
  },
  segmentActive: { backgroundColor: colors.purple, borderColor: colors.purple },
  segmentText: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  segmentTextActive: { color: colors.white },
  targetFields: { marginTop: 12 },
  input: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    padding: 12,
    fontSize: 14,
    color: colors.ink,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  langChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
  },
  langChipActive: { backgroundColor: colors.pale, borderColor: colors.purple },
  langChipText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  langChipTextActive: { color: colors.purple },
  modeBanner: {
    backgroundColor: colors.pale,
    borderRadius: 16,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 14,
  },
  modeTitle: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  modeSub: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 2 },
  grow: { flex: 1 },
  photoBtnRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  photoActionBtn: {
    flex: 1,
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    alignItems: 'center',
  },
  photoActionTitle: { color: colors.ink, fontWeight: '800', fontSize: 14, marginTop: 8 },
  photoActionSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  previewCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.purple,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    marginBottom: 14,
  },
  previewImg: { width: 72, height: 88, borderRadius: 12, backgroundColor: colors.paper },
  previewTitle: { color: colors.ink, fontWeight: '800', fontSize: 14 },
  previewSub: { color: colors.muted, fontSize: 12, marginTop: 3, marginBottom: 10 },
  primaryBtn: {
    backgroundColor: colors.purple,
    borderRadius: 12,
    paddingVertical: 11,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { color: colors.white, fontWeight: '800', fontSize: 13 },
  btnDisabled: { opacity: 0.65 },
  warningBox: {
    backgroundColor: colors.redPale,
    borderRadius: 14,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  warningText: { color: colors.red, flex: 1, fontSize: 12, fontWeight: '600' },
  orLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginTop: 12,
    marginBottom: 8,
  },
  textArea: { minHeight: 120, textAlignVertical: 'top', lineHeight: 20 },
  secondaryBtn: {
    backgroundColor: colors.ink,
    borderRadius: 14,
    padding: 15,
    alignItems: 'center',
    marginTop: 12,
  },
  secondaryBtnText: { color: colors.white, fontWeight: '800', fontSize: 14 },
  reportHero: {
    backgroundColor: colors.white,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 14,
  },
  reportHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sourcePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.pale,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  sourcePillText: { color: colors.purple, fontSize: 11, fontWeight: '800' },
  linesFoundText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  reportSummaryText: { color: colors.ink, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  statsBadgeRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  statPill: { flex: 1, borderRadius: 14, paddingVertical: 10, alignItems: 'center' },
  statPillNum: { fontSize: 20, fontWeight: '800' },
  statPillLabel: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  reportWarnRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: colors.orangePale,
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
  },
  reportWarnText: { color: colors.ink, fontSize: 12, flex: 1, lineHeight: 17 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkText: { color: colors.purple, fontWeight: '800', fontSize: 13 },
  accordionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.pale,
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
  },
  accordionTitle: { color: colors.purple, fontWeight: '800', fontSize: 13 },
  rawBox: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.line,
    marginBottom: 14,
  },
  rawFullImage: { width: '100%', height: 220, borderRadius: 10, marginBottom: 10 },
  rawText: { color: colors.ink, fontSize: 12, lineHeight: 18 },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 10,
  },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  miniLinks: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  mutedSmall: { color: colors.muted, fontSize: 12 },
  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
  },
  emptyText: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  candidateCard: {
    backgroundColor: colors.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#C5C3D4',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  checked: { backgroundColor: colors.purple, borderColor: colors.purple },
  candidateMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  confBadge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 8 },
  confText: { fontSize: 11, fontWeight: '800' },
  candidateNote: { color: colors.muted, fontSize: 11, marginBottom: 6 },
  rowInput: {
    backgroundColor: colors.paper,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 9,
    fontSize: 14,
    color: colors.ink,
  },
  addRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    marginBottom: 12,
  },
  allCleanBox: {
    backgroundColor: colors.greenPale,
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  allCleanText: { color: colors.green, fontWeight: '700', fontSize: 13, flex: 1 },
  skippedCard: {
    backgroundColor: colors.white,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 13,
    marginBottom: 9,
  },
  rescueBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rescueText: { color: colors.purple, fontWeight: '800', fontSize: 12 },
  skippedRaw: { color: colors.ink, fontWeight: '700', fontSize: 14, marginTop: 8 },
  skippedDetail: { color: colors.muted, fontSize: 12, marginTop: 4, lineHeight: 17 },
  confirmMainBtn: {
    backgroundColor: colors.purple,
    borderRadius: 16,
    padding: 17,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    marginTop: 18,
  },
  confirmMainText: { color: colors.white, fontWeight: '800', fontSize: 16 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 18, 40, 0.5)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 24,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
  },
  modalIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.pale,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalTitle: { color: colors.ink, fontSize: 21, fontWeight: '800', marginBottom: 8 },
  modalBody: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginBottom: 20,
  },
  bold: { color: colors.ink, fontWeight: '800' },
  modalActions: { flexDirection: 'row', gap: 10, width: '100%' },
  modalCancel: {
    flex: 1,
    borderRadius: 13,
    padding: 14,
    backgroundColor: colors.paper,
    alignItems: 'center',
  },
  modalCancelText: { color: colors.ink, fontWeight: '700' },
  modalConfirm: {
    flex: 1.3,
    borderRadius: 13,
    padding: 14,
    backgroundColor: colors.purple,
    alignItems: 'center',
  },
  modalConfirmText: { color: colors.white, fontWeight: '800' },
});
