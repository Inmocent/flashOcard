import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  analyzePhotoWithOfflineOcr,
  analyzePhotoWithOpenRouter,
  analyzeSourceWithGemini,
  analyzeSourceWithProxy,
  buildReportFromText,
  readPickedFileForAnalysis,
  resolveImageBase64,
} from '../services/scanner';
import {
  deckColors,
  LANGUAGES,
  radii,
  spacing,
  typography,
} from '../theme';
import {
  AiProvider,
  Card,
  Deck,
  DeckType,
  GroundingMode,
  Language,
  ScanCandidate,
  ScanReport,
  SkippedItem,
  SkipReason,
  SourceKind,
  ThemePreference,
} from '../types';
import { makeId } from '../utils/gamification';
import { hapticSelection, hapticSuccess } from '../utils/haptics';
import { Strings } from '../utils/i18n';
import {
  detectSourceKindFromFile,
  detectSourceKindFromUrl,
} from '../utils/reportParser';
import { useAppTheme } from '../utils/useAppTheme';

type SourceTab = 'photo' | 'file' | 'url' | 'text';

type PickedFile = {
  uri: string;
  name: string;
  mimeType?: string;
  sourceKind: SourceKind;
};

type Props = {
  decks: Deck[];
  cards: Card[];
  initialDeckId: string;
  initialMode?: 'new' | 'existing';
  initialReport?: ScanReport | null;
  userEmail?: string;
  userName?: string;
  aiProvider: AiProvider;
  aiProxyUrl: string;
  geminiApiKey: string;
  openRouterApiKey: string;
  themePreference: ThemePreference;
  strings: Strings;
  onBack: () => void;
  onConfirmSave: (params: {
    mode: 'new' | 'existing';
    existingDeckId: string;
    newDeckTitle: string;
    newDeckLanguage: Language;
    newDeckType: DeckType;
    newDeckColor: string;
    sourceMeta?: {
      kind: SourceKind;
      title: string;
      url?: string;
      summary: string;
      extractedText: string;
    };
    cardsToAdd: Array<{
      term: string;
      pronunciation?: string;
      translation: string;
      translationRu?: string;
      translationKz?: string;
      context?: string;
      topic?: string;
      matchText?: string;
      quizDistractors?: string[];
    }>;
  }) => void;
};

export function ImportReportScreen({
  decks,
  cards,
  initialDeckId,
  initialMode = 'new',
  initialReport = null,
  userEmail,
  userName,
  aiProvider,
  aiProxyUrl,
  geminiApiKey,
  openRouterApiKey,
  themePreference,
  strings,
  onBack,
  onConfirmSave,
}: Props) {
  const theme = useAppTheme(themePreference);
  const insets = useSafeAreaInsets();

  const initialDeckObj = decks.find((d) => d.id === initialDeckId);
  const [step, setStep] = useState<'choose' | 'report'>(
    initialReport ? 'report' : 'choose'
  );
  const [sourceTab, setSourceTab] = useState<SourceTab>('photo');
  const [targetMode, setTargetMode] = useState<'new' | 'existing'>(initialMode);
  const [targetDeckId, setTargetDeckId] = useState<string>(
    initialDeckId || decks[0]?.id || ''
  );
  const [newDeckTitle, setNewDeckTitle] = useState(
    initialReport?.suggestedDeckTitle || ''
  );
  const [newDeckLanguage, setNewDeckLanguage] = useState<Language>(
    initialReport?.detectedLanguage || 'Russian'
  );
  const [extractionMode, setExtractionMode] = useState<DeckType>(
    initialReport?.deckType || initialDeckObj?.deckType || 'vocab'
  );
  const [grounding, setGrounding] = useState<GroundingMode>('enrich');
  const [newDeckColor] = useState(deckColors[decks.length % deckColors.length]);

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>('image/jpeg');
  const [pickedFile, setPickedFile] = useState<PickedFile | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [pasteText, setPasteText] = useState('');

  const [analyzing, setAnalyzing] = useState(false);
  const [analyzePct, setAnalyzePct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [report, setReport] = useState<ScanReport | null>(initialReport);
  const [showRawPreview, setShowRawPreview] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const progressBar = useSharedValue(0);
  const pctTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    progressBar.value = withTiming(analyzePct / 100, { duration: 220 });
  }, [analyzePct, progressBar]);

  useEffect(
    () => () => {
      if (pctTimerRef.current) clearInterval(pctTimerRef.current);
    },
    []
  );

  const progressFillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(progressBar.value * 100)}%`,
  }));

  const existingCardsForCheck =
    targetMode === 'existing'
      ? cards.filter((c) => c.deckId === targetDeckId)
      : [];

  function skipLabel(reason: SkipReason): { label: string; bg: string; fg: string } {
    switch (reason) {
      case 'missing_translation':
        return { label: 'Missing pair', bg: theme.warningSoft, fg: theme.warning };
      case 'unclear':
        return { label: 'Unclear', bg: theme.dangerSoft, fg: theme.danger };
      case 'duplicate':
        return { label: 'Duplicate', bg: theme.accentSoft, fg: theme.accentText };
      default:
        return { label: 'Header / skipped', bg: theme.surfaceMuted, fg: theme.textMuted };
    }
  }

  async function pickPhoto(useCamera: boolean) {
    hapticSelection();
    setErrorMsg(null);
    const permission = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert(
        'Permission needed',
        `Allow ${useCamera ? 'camera' : 'photo library'} access to continue.`
      );
      return;
    }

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
    setAnalyzePct(100);
    setTimeout(() => {
      setReport(nextReport);
      if (targetMode === 'new' && !newDeckTitle.trim()) {
        setNewDeckTitle(nextReport.suggestedDeckTitle);
        setNewDeckLanguage(nextReport.detectedLanguage);
      }
      hapticSuccess();
      setStep('report');
    }, 180);
  }

  function startSimulatedProgress() {
    setAnalyzePct(12);
    if (pctTimerRef.current) clearInterval(pctTimerRef.current);
    pctTimerRef.current = setInterval(() => {
      setAnalyzePct((prev) => {
        if (prev >= 92) return prev;
        const stepSize = prev < 50 ? 9 : prev < 78 ? 5 : 2;
        return Math.min(92, prev + stepSize);
      });
    }, 320);
  }

  function stopSimulatedProgress() {
    if (pctTimerRef.current) {
      clearInterval(pctTimerRef.current);
      pctTimerRef.current = null;
    }
  }

  async function pickDocumentFile() {
    hapticSelection();
    setErrorMsg(null);
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'text/plain',
          'text/markdown',
          'text/*',
        ],
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const kind = detectSourceKindFromFile(asset.name || 'document', asset.mimeType);
      setPickedFile({
        uri: asset.uri,
        name: asset.name || 'Document',
        mimeType: asset.mimeType,
        sourceKind: kind,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not open file picker.'
      );
    }
  }

  async function runUnifiedAiSource(payload: {
    sourceKind: SourceKind;
    base64?: string;
    mimeType?: string;
    fileName?: string;
    text?: string;
    url?: string;
  }) {
    const hasManagedProxy = aiProxyUrl.trim().length > 0;
    const hasGemini = geminiApiKey.trim().length > 0;

    if (hasManagedProxy && (aiProvider === 'proxy' || !hasGemini)) {
      return analyzeSourceWithProxy({
        ...payload,
        extractionMode,
        grounding,
        proxyUrl: aiProxyUrl,
        userEmail,
        userName,
        existingCards: existingCardsForCheck,
      });
    }
    if (hasGemini) {
      return analyzeSourceWithGemini({
        ...payload,
        extractionMode,
        grounding,
        geminiApiKey,
        existingCards: existingCardsForCheck,
      });
    }
    throw new Error(
      'Connect Managed AI Proxy or a Gemini API key in Settings to extract from this source.'
    );
  }

  async function runPhotoAnalysis() {
    if (!imageUri || analyzing) return;
    setAnalyzing(true);
    setErrorMsg(null);
    startSimulatedProgress();

    try {
      const hasManagedProxy = aiProxyUrl.trim().length > 0;
      const hasGemini = geminiApiKey.trim().length > 0;
      const hasOpenRouter = openRouterApiKey.trim().length > 0;

      if (hasManagedProxy || hasGemini || hasOpenRouter) {
        const b64 = await resolveImageBase64(imageUri, imageBase64);
        if (b64) {
          try {
            if (hasManagedProxy && (aiProvider === 'proxy' || (!hasGemini && !hasOpenRouter))) {
              const proxyReport = await runUnifiedAiSource({
                sourceKind: 'photo',
                base64: b64,
                mimeType: imageMimeType,
                fileName: 'Scanned Photo',
              });
              applyReport(proxyReport);
              return;
            }
            if (aiProvider === 'gemini' && hasGemini) {
              const aiReport = await runUnifiedAiSource({
                sourceKind: 'photo',
                base64: b64,
                mimeType: imageMimeType,
                fileName: 'Scanned Photo',
              });
              applyReport(aiReport);
              return;
            }
            if (aiProvider === 'openrouter' && hasOpenRouter) {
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
            try {
              const ocrReport = await analyzePhotoWithOfflineOcr({
                imageUri,
                existingCards: existingCardsForCheck,
              });
              ocrReport.warnings.unshift(`Fallback OCR used: ${msg}`);
              applyReport(ocrReport);
              return;
            } catch {
              setErrorMsg(msg);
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
        err instanceof Error ? err.message : 'Could not analyze photo.'
      );
    } finally {
      stopSimulatedProgress();
      setAnalyzing(false);
    }
  }

  async function runFileAnalysis() {
    if (!pickedFile || analyzing) return;
    setAnalyzing(true);
    setErrorMsg(null);
    startSimulatedProgress();
    try {
      const content = await readPickedFileForAnalysis({
        uri: pickedFile.uri,
        fileName: pickedFile.name,
        mimeType: pickedFile.mimeType,
        sourceKind: pickedFile.sourceKind,
      });
      const aiReport = await runUnifiedAiSource({
        sourceKind: pickedFile.sourceKind,
        base64: content.base64,
        text: content.text,
        mimeType: pickedFile.mimeType,
        fileName: pickedFile.name,
      });
      applyReport(aiReport);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not analyze file.'
      );
    } finally {
      stopSimulatedProgress();
      setAnalyzing(false);
    }
  }

  async function runUrlAnalysis() {
    const trimmed = sourceUrl.trim();
    if (!trimmed || analyzing) {
      Alert.alert('Enter a link', 'Paste a webpage or YouTube URL first.');
      return;
    }
    const normalizedUrl = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const detectedKind = detectSourceKindFromUrl(normalizedUrl);
    setAnalyzing(true);
    setErrorMsg(null);
    startSimulatedProgress();
    try {
      const aiReport = await runUnifiedAiSource({
        sourceKind: detectedKind,
        url: normalizedUrl,
      });
      applyReport(aiReport);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not fetch or analyze URL.'
      );
    } finally {
      stopSimulatedProgress();
      setAnalyzing(false);
    }
  }

  async function runAiTextAnalysis() {
    const trimmed = pasteText.trim();
    if (!trimmed || analyzing) {
      Alert.alert('Paste text first', 'Enter notes, paragraphs, or a word list.');
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    startSimulatedProgress();
    try {
      const aiReport = await runUnifiedAiSource({
        sourceKind: 'text',
        text: trimmed,
        fileName: 'Pasted Notes',
      });
      applyReport(aiReport);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'AI text extraction failed.'
      );
    } finally {
      stopSimulatedProgress();
      setAnalyzing(false);
    }
  }

  function runTextAnalysis() {
    if (!pasteText.trim()) {
      Alert.alert('Paste text first', 'Enter term — translation pairs.');
      return;
    }
    setErrorMsg(null);
    const textReport = buildReportFromText(pasteText, existingCardsForCheck, 'text');
    textReport.deckType = extractionMode;
    textReport.sourceKind = 'text';
    textReport.sourceTitle = 'Pasted Text';
    textReport.sourceText = pasteText.slice(0, 24000);
    applyReport(textReport);
  }

  function updateCandidate(
    id: string,
    field:
      | 'term'
      | 'pronunciation'
      | 'translation'
      | 'translationRu'
      | 'translationKz'
      | 'matchText'
      | 'context'
      | 'topic',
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
    hapticSelection();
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
              },
            ],
          }
        : prev
    );
  }

  function rescueSkippedItem(item: SkippedItem) {
    hapticSelection();
    const newCandidate: ScanCandidate = {
      id: makeId(),
      term: item.partialTerm || item.rawText,
      translation: item.partialTranslation || '',
      selected: true,
      confidence: 'low',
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
      Alert.alert('Deck title needed', 'Enter a deck title first.');
      return;
    }
    if (incompleteSelected.length > 0) {
      Alert.alert(
        'Finish incomplete rows',
        `${incompleteSelected.length} selected row(s) need both sides.`
      );
      return;
    }
    if (validSelected.length === 0) {
      Alert.alert('No cards selected', 'Select at least one card to save.');
      return;
    }
    setConfirmOpen(true);
  }

  function executeSave() {
    setConfirmOpen(false);
    const resolvedDeckType = report?.deckType || extractionMode;
    onConfirmSave({
      mode: targetMode,
      existingDeckId: targetDeckId,
      newDeckTitle: newDeckTitle.trim() || 'Scanned Deck',
      newDeckLanguage:
        resolvedDeckType === 'terminology' ? 'English' : newDeckLanguage,
      newDeckType: resolvedDeckType,
      newDeckColor,
      sourceMeta: report
        ? {
            kind: report.sourceKind || 'text',
            title: report.sourceTitle || report.suggestedDeckTitle || 'Source',
            url: report.sourceUrl,
            summary: report.overallSummary,
            extractedText: report.sourceText || report.rawText || '',
          }
        : undefined,
      cardsToAdd: validSelected.map((c) => ({
        term: c.term.trim(),
        pronunciation: c.pronunciation?.trim() || undefined,
        translation: c.translation.trim(),
        translationRu: c.translationRu?.trim() || undefined,
        translationKz: c.translationKz?.trim() || undefined,
        context: c.context?.trim() || undefined,
        topic: c.topic?.trim() || undefined,
        matchText: c.matchText?.trim() || undefined,
        quizDistractors: c.quizDistractors?.length ? c.quizDistractors : undefined,
      })),
    });
  }

  const targetDeckObj = decks.find((d) => d.id === targetDeckId) ?? decks[0];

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
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
        >
        <View style={styles.topActions}>
          <Pressable
            accessibilityRole="button"
            style={styles.backBtn}
            onPress={() => {
              if (step === 'report') setStep('choose');
              else onBack();
            }}
          >
            <Ionicons name="chevron-back" size={20} color={theme.accentText} />
            <Text style={[styles.backText, { color: theme.accentText }]}>
              {step === 'report' ? strings.scanMode : strings.allDecksBack}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={strings.aboutScanTitle}
            style={[styles.helpIconBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => setAboutOpen(true)}
          >
            <Ionicons
              name="help-circle-outline"
              size={22}
              color={theme.textMuted}
            />
          </Pressable>
        </View>

        <Text style={[styles.heading, { color: theme.text }]}>
          {step === 'choose' ? strings.scanScreenTitle : strings.reportScreenTitle}
        </Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          {step === 'choose' ? strings.scanScreenSub : strings.reportScreenSub}
        </Text>

        {step === 'choose' ? (
          <>
            <View
              style={[
                styles.cardBox,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.segmentRow}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: targetMode === 'new' }}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor:
                        targetMode === 'new' ? theme.accent : theme.surfaceMuted,
                      borderColor:
                        targetMode === 'new' ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => setTargetMode('new')}
                >
                  <Ionicons
                    name="add-circle-outline"
                    size={18}
                    color={targetMode === 'new' ? theme.onAccent : theme.text}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color:
                          targetMode === 'new' ? theme.onAccent : theme.text,
                      },
                    ]}
                  >
                    {strings.targetNewDeck}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: targetMode === 'existing' }}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor:
                        targetMode === 'existing'
                          ? theme.accent
                          : theme.surfaceMuted,
                      borderColor:
                        targetMode === 'existing' ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => setTargetMode('existing')}
                >
                  <Ionicons
                    name="albums-outline"
                    size={18}
                    color={
                      targetMode === 'existing' ? theme.onAccent : theme.text
                    }
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color:
                          targetMode === 'existing'
                            ? theme.onAccent
                            : theme.text,
                      },
                    ]}
                  >
                    {strings.targetExistingDeck}
                  </Text>
                </Pressable>
              </View>

              {targetMode === 'new' ? (
                <View style={styles.targetFields}>
                  <TextInput
                    value={newDeckTitle}
                    onChangeText={setNewDeckTitle}
                    placeholder={strings.deckTitlePlaceholder}
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.background,
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                  />
                  <View style={styles.chipRow}>
                    {LANGUAGES.map((lang) => {
                      const active = newDeckLanguage === lang;
                      return (
                        <Pressable
                          key={lang}
                          accessibilityRole="button"
                          style={[
                            styles.langChip,
                            {
                              backgroundColor: active
                                ? theme.accentSoft
                                : theme.surfaceMuted,
                              borderColor: active ? theme.accent : theme.border,
                            },
                          ]}
                          onPress={() => setNewDeckLanguage(lang)}
                        >
                          <Text
                            style={[
                              styles.langChipText,
                              {
                                color: active
                                  ? theme.accentText
                                  : theme.textMuted,
                              },
                            ]}
                          >
                            {lang}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : (
                <View style={styles.chipRow}>
                  {decks.map((deck) => {
                    const active = targetDeckId === deck.id;
                    return (
                      <Pressable
                        key={deck.id}
                        accessibilityRole="button"
                        style={[
                          styles.langChip,
                          {
                            backgroundColor: active
                              ? theme.accentSoft
                              : theme.surfaceMuted,
                            borderColor: active ? theme.accent : theme.border,
                          },
                        ]}
                        onPress={() => {
                          setTargetDeckId(deck.id);
                          if (deck.deckType) setExtractionMode(deck.deckType);
                        }}
                      >
                        <Text
                          style={[
                            styles.langChipText,
                            {
                              color: active ? theme.accentText : theme.textMuted,
                            },
                          ]}
                        >
                          {deck.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {/* NOTEBOOK CONTROLS: DECK TYPE & GROUNDING */}
            <View
              style={[
                styles.cardBox,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.boxLabel, { color: theme.textMuted }]}>
                {strings.extractionModeLabel}
              </Text>
              <View style={styles.segmentRow}>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: extractionMode === 'vocab' }}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor:
                        extractionMode === 'vocab'
                          ? theme.accent
                          : theme.surfaceMuted,
                      borderColor:
                        extractionMode === 'vocab' ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => {
                    hapticSelection();
                    setExtractionMode('vocab');
                  }}
                >
                  <Ionicons
                    name="language-outline"
                    size={18}
                    color={
                      extractionMode === 'vocab' ? theme.onAccent : theme.text
                    }
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color:
                          extractionMode === 'vocab'
                            ? theme.onAccent
                            : theme.text,
                      },
                    ]}
                  >
                    {strings.modeVocab}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{
                    selected: extractionMode === 'terminology',
                  }}
                  style={[
                    styles.segmentBtn,
                    {
                      backgroundColor:
                        extractionMode === 'terminology'
                          ? theme.accent
                          : theme.surfaceMuted,
                      borderColor:
                        extractionMode === 'terminology'
                          ? theme.accent
                          : theme.border,
                    },
                  ]}
                  onPress={() => {
                    hapticSelection();
                    setExtractionMode('terminology');
                  }}
                >
                  <Ionicons
                    name="school-outline"
                    size={18}
                    color={
                      extractionMode === 'terminology'
                        ? theme.onAccent
                        : theme.text
                    }
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      {
                        color:
                          extractionMode === 'terminology'
                            ? theme.onAccent
                            : theme.text,
                      },
                    ]}
                  >
                    {strings.modeTerminology}
                  </Text>
                </Pressable>
              </View>

              <View style={[styles.chipRow, { marginTop: spacing.xs }]}>
                <Pressable
                  accessibilityRole="button"
                  style={[
                    styles.langChip,
                    {
                      backgroundColor:
                        grounding === 'strict'
                          ? theme.accentSoft
                          : theme.surfaceMuted,
                      borderColor:
                        grounding === 'strict' ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => {
                    hapticSelection();
                    setGrounding('strict');
                  }}
                >
                  <Text
                    style={[
                      styles.langChipText,
                      {
                        color:
                          grounding === 'strict'
                            ? theme.accentText
                            : theme.textMuted,
                      },
                    ]}
                  >
                    {strings.groundingStrict}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[
                    styles.langChip,
                    {
                      backgroundColor:
                        grounding === 'enrich'
                          ? theme.accentSoft
                          : theme.surfaceMuted,
                      borderColor:
                        grounding === 'enrich' ? theme.accent : theme.border,
                    },
                  ]}
                  onPress={() => {
                    hapticSelection();
                    setGrounding('enrich');
                  }}
                >
                  <Text
                    style={[
                      styles.langChipText,
                      {
                        color:
                          grounding === 'enrich'
                            ? theme.accentText
                            : theme.textMuted,
                      },
                    ]}
                  >
                    {strings.groundingEnrich}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* MULTI-SOURCE HUB TABS */}
            <View style={styles.sourceTabsRow}>
              {(
                [
                  { id: 'photo', icon: 'camera-outline', label: strings.sourcePhoto },
                  { id: 'file', icon: 'document-text-outline', label: strings.sourceFile },
                  { id: 'url', icon: 'link-outline', label: strings.sourceLink },
                  { id: 'text', icon: 'create-outline', label: strings.sourceText },
                ] as const
              ).map((item) => {
                const active = sourceTab === item.id;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.sourceTabBtn,
                      {
                        backgroundColor: active
                          ? theme.accentSoft
                          : theme.surface,
                        borderColor: active ? theme.accent : theme.border,
                      },
                    ]}
                    onPress={() => {
                      hapticSelection();
                      setSourceTab(item.id);
                      setErrorMsg(null);
                    }}
                  >
                    <Ionicons
                      name={item.icon}
                      size={20}
                      color={active ? theme.accentText : theme.textMuted}
                    />
                    <Text
                      style={[
                        styles.sourceTabText,
                        { color: active ? theme.accentText : theme.textMuted },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {sourceTab === 'photo' && (
              <>
                <View style={styles.photoBtnRow}>
                  <Pressable
                    accessibilityRole="button"
                    style={[
                      styles.photoActionBtn,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                    ]}
                    onPress={() => pickPhoto(true)}
                  >
                    <Ionicons
                      name="camera-outline"
                      size={24}
                      color={theme.accentText}
                    />
                    <Text style={[styles.photoActionTitle, { color: theme.text }]}>
                      {strings.takePhoto}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    style={[
                      styles.photoActionBtn,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                    ]}
                    onPress={() => pickPhoto(false)}
                  >
                    <Ionicons
                      name="images-outline"
                      size={24}
                      color={theme.accentText}
                    />
                    <Text style={[styles.photoActionTitle, { color: theme.text }]}>
                      {strings.fromGallery}
                    </Text>
                  </Pressable>
                </View>

                {imageUri && (
                  <View
                    style={[
                      styles.previewCard,
                      { backgroundColor: theme.surface, borderColor: theme.accent },
                    ]}
                  >
                    <View style={styles.previewTop}>
                      <Image
                        source={{ uri: imageUri }}
                        style={[
                          styles.previewImg,
                          { backgroundColor: theme.surfaceMuted },
                        ]}
                      />
                      <View style={styles.grow}>
                        <Text style={[styles.previewTitle, { color: theme.text }]}>
                          {strings.photoReady}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          style={[
                            styles.primaryBtn,
                            { backgroundColor: theme.accent },
                            analyzing && styles.btnDisabled,
                          ]}
                          disabled={analyzing}
                          onPress={runPhotoAnalysis}
                        >
                          <Ionicons
                            name="scan-outline"
                            size={18}
                            color={theme.onAccent}
                          />
                          <Text
                            style={[styles.primaryBtnText, { color: theme.onAccent }]}
                          >
                            {analyzing ? strings.analyzingPhoto : strings.analyzePhoto}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                )}
              </>
            )}

            {sourceTab === 'file' && (
              <View
                style={[
                  styles.cardBox,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.boxLabel, { color: theme.textMuted }]}>
                  PDF · DOCX · TXT · MD
                </Text>
                <Pressable
                  accessibilityRole="button"
                  style={[
                    styles.secondaryBtn,
                    {
                      backgroundColor: theme.surfaceMuted,
                      borderColor: theme.border,
                      marginBottom: pickedFile ? spacing.sm : 0,
                    },
                  ]}
                  onPress={pickDocumentFile}
                >
                  <Ionicons
                    name="cloud-upload-outline"
                    size={20}
                    color={theme.accentText}
                  />
                  <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                    {pickedFile ? strings.changeFileBtn : strings.pickFileBtn}
                  </Text>
                </Pressable>

                {pickedFile && (
                  <View style={styles.pickedFileWrap}>
                    <View
                      style={[
                        styles.pickedFileBadge,
                        {
                          backgroundColor: theme.background,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name="document-attach-outline"
                        size={20}
                        color={theme.accentText}
                      />
                      <Text
                        numberOfLines={1}
                        style={[styles.pickedFileName, { color: theme.text }]}
                      >
                        {pickedFile.name}
                      </Text>
                      <Text
                        style={[
                          styles.confText,
                          { color: theme.accentText, textTransform: 'uppercase' },
                        ]}
                      >
                        {pickedFile.sourceKind}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      style={[
                        styles.primaryBtn,
                        { backgroundColor: theme.accent },
                        analyzing && styles.btnDisabled,
                      ]}
                      disabled={analyzing}
                      onPress={runFileAnalysis}
                    >
                      <Ionicons
                        name="sparkles-outline"
                        size={18}
                        color={theme.onAccent}
                      />
                      <Text
                        style={[styles.primaryBtnText, { color: theme.onAccent }]}
                      >
                        {analyzing ? strings.analyzingSource : strings.analyzeFileBtn}
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            )}

            {sourceTab === 'url' && (
              <View
                style={[
                  styles.cardBox,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={[styles.boxLabel, { color: theme.textMuted }]}>
                    {strings.urlOrYoutubeLabel}
                  </Text>
                  {sourceUrl.trim().length > 4 && (
                    <View
                      style={[
                        styles.noteBadge,
                        { backgroundColor: theme.accentSoft },
                      ]}
                    >
                      <Ionicons
                        name={
                          detectSourceKindFromUrl(sourceUrl) === 'youtube'
                            ? 'logo-youtube'
                            : 'globe-outline'
                        }
                        size={12}
                        color={theme.accentText}
                      />
                      <Text
                        style={[styles.noteBadgeText, { color: theme.accentText }]}
                      >
                        {detectSourceKindFromUrl(sourceUrl) === 'youtube'
                          ? 'YouTube'
                          : 'Web'}
                      </Text>
                    </View>
                  )}
                </View>
                <TextInput
                  value={sourceUrl}
                  onChangeText={setSourceUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  placeholder="https://... or youtube.com/watch?v=..."
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.background,
                      borderColor: theme.border,
                      color: theme.text,
                      marginBottom: spacing.sm,
                    },
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: theme.accent },
                    analyzing && styles.btnDisabled,
                  ]}
                  disabled={analyzing}
                  onPress={runUrlAnalysis}
                >
                  <Ionicons
                    name="sparkles-outline"
                    size={18}
                    color={theme.onAccent}
                  />
                  <Text style={[styles.primaryBtnText, { color: theme.onAccent }]}>
                    {analyzing ? strings.analyzingSource : strings.analyzeUrlBtn}
                  </Text>
                </Pressable>
              </View>
            )}

            {sourceTab === 'text' && (
              <View style={styles.textTabWrap}>
                <TextInput
                  multiline
                  value={pasteText}
                  onChangeText={setPasteText}
                  placeholder={
                    extractionMode === 'terminology'
                      ? strings.pasteTerminologyPlaceholder
                      : strings.pastePlaceholder
                  }
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.input,
                    styles.textArea,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      color: theme.text,
                    },
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  style={[
                    styles.primaryBtn,
                    { backgroundColor: theme.accent, marginBottom: spacing.xs },
                    analyzing && styles.btnDisabled,
                  ]}
                  disabled={analyzing}
                  onPress={runAiTextAnalysis}
                >
                  <Ionicons
                    name="sparkles-outline"
                    size={18}
                    color={theme.onAccent}
                  />
                  <Text style={[styles.primaryBtnText, { color: theme.onAccent }]}>
                    {analyzing ? strings.analyzingSource : strings.aiExtractTextBtn}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  style={[
                    styles.secondaryBtn,
                    {
                      backgroundColor: theme.surfaceMuted,
                      borderColor: theme.border,
                    },
                  ]}
                  onPress={runTextAnalysis}
                >
                  <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                    {strings.createFromText}
                  </Text>
                </Pressable>
              </View>
            )}

            {analyzing && (
              <View
                style={[
                  styles.cardBox,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.accent,
                    marginTop: spacing.xs,
                  },
                ]}
              >
                <View style={styles.progressLabels}>
                  <Text style={[styles.progressStage, { color: theme.textMuted }]}>
                    {analyzePct < 35
                      ? 'Reading source'
                      : analyzePct < 75
                      ? 'Extracting all terms'
                      : 'Building study cards'}
                  </Text>
                  <Text
                    style={[styles.progressPctText, { color: theme.accentText }]}
                  >
                    {analyzePct}%
                  </Text>
                </View>
                <View
                  style={[
                    styles.progressTrack,
                    { backgroundColor: theme.surfaceMuted },
                  ]}
                >
                  <Animated.View
                    style={[
                      styles.progressFill,
                      { backgroundColor: theme.accent },
                      progressFillStyle,
                    ]}
                  />
                </View>
              </View>
            )}

            {errorMsg && (
              <View
                style={[styles.warningBox, { backgroundColor: theme.dangerSoft }]}
              >
                <Ionicons
                  name="alert-circle-outline"
                  size={20}
                  color={theme.danger}
                />
                <Text style={[styles.warningText, { color: theme.danger }]}>
                  {errorMsg}
                </Text>
              </View>
            )}
          </>
        ) : report ? (
          <>
            {/* COMPACT REPORT SUMMARY */}
            <View
              style={[
                styles.reportHero,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.reportSummaryText, { color: theme.text }]}>
                {report.overallSummary}
              </Text>

              <View style={styles.statsBadgeRow}>
                <View
                  style={[styles.statPill, { backgroundColor: theme.successSoft }]}
                >
                  <Text style={[styles.statPillNum, { color: theme.success }]}>
                    {validSelected.length}
                  </Text>
                  <Text style={[styles.statPillLabel, { color: theme.success }]}>
                    To add
                  </Text>
                </View>
                <View
                  style={[styles.statPill, { backgroundColor: theme.warningSoft }]}
                >
                  <Text style={[styles.statPillNum, { color: theme.warning }]}>
                    {skippedOtherCount}
                  </Text>
                  <Text style={[styles.statPillLabel, { color: theme.warning }]}>
                    Skipped
                  </Text>
                </View>
                <View
                  style={[styles.statPill, { backgroundColor: theme.accentSoft }]}
                >
                  <Text style={[styles.statPillNum, { color: theme.accentText }]}>
                    {duplicateCount}
                  </Text>
                  <Text
                    style={[styles.statPillLabel, { color: theme.accentText }]}
                  >
                    Duplicates
                  </Text>
                </View>
              </View>

              {report.warnings.map((warn, idx) => (
                <View
                  key={idx}
                  style={[
                    styles.reportWarnRow,
                    { backgroundColor: theme.warningSoft },
                  ]}
                >
                  <Ionicons
                    name="warning-outline"
                    size={16}
                    color={theme.warning}
                  />
                  <Text style={[styles.reportWarnText, { color: theme.text }]}>
                    {warn}
                  </Text>
                </View>
              ))}
            </View>

            {/* TARGET DECK */}
            <View
              style={[
                styles.cardBox,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.boxLabel, { color: theme.textMuted }]}>
                  {targetMode === 'new'
                    ? strings.targetNewDeck
                    : strings.targetExistingDeck}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  style={styles.inlineHit}
                  onPress={() =>
                    setTargetMode((prev) =>
                      prev === 'new' ? 'existing' : 'new'
                    )
                  }
                >
                  <Text style={[styles.linkText, { color: theme.accentText }]}>
                    Switch
                  </Text>
                </Pressable>
              </View>

              {targetMode === 'new' ? (
                <View style={styles.targetFields}>
                  <TextInput
                    value={newDeckTitle}
                    onChangeText={setNewDeckTitle}
                    placeholder="Deck title"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.background,
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                  />
                  <View style={styles.chipRow}>
                    {LANGUAGES.map((lang) => {
                      const active = newDeckLanguage === lang;
                      return (
                        <Pressable
                          key={lang}
                          style={[
                            styles.langChip,
                            {
                              backgroundColor: active
                                ? theme.accentSoft
                                : theme.surfaceMuted,
                              borderColor: active ? theme.accent : theme.border,
                            },
                          ]}
                          onPress={() => setNewDeckLanguage(lang)}
                        >
                          <Text
                            style={[
                              styles.langChipText,
                              {
                                color: active
                                  ? theme.accentText
                                  : theme.textMuted,
                              },
                            ]}
                          >
                            {lang}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : (
                <View style={styles.chipRow}>
                  {decks.map((deck) => {
                    const active = targetDeckId === deck.id;
                    return (
                      <Pressable
                        key={deck.id}
                        style={[
                          styles.langChip,
                          {
                            backgroundColor: active
                              ? theme.accentSoft
                              : theme.surfaceMuted,
                            borderColor: active ? theme.accent : theme.border,
                          },
                        ]}
                        onPress={() => {
                          setTargetDeckId(deck.id);
                          if (deck.deckType) setExtractionMode(deck.deckType);
                        }}
                      >
                        <Text
                          style={[
                            styles.langChipText,
                            {
                              color: active ? theme.accentText : theme.textMuted,
                            },
                          ]}
                        >
                          {deck.title}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {/* RAW PREVIEW */}
            {(imageUri || report.rawText) && (
              <Pressable
                accessibilityRole="button"
                style={[
                  styles.accordionHeader,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
                onPress={() => setShowRawPreview((v) => !v)}
              >
                <Text style={[styles.accordionTitle, { color: theme.accentText }]}>
                  {showRawPreview ? 'Hide source' : 'View source photo / text'}
                </Text>
                <Ionicons
                  name={showRawPreview ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={theme.accentText}
                />
              </Pressable>
            )}

            {showRawPreview && (
              <View
                style={[
                  styles.rawBox,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                {imageUri && (
                  <Image
                    source={{ uri: imageUri }}
                    style={styles.rawFullImage}
                    resizeMode="contain"
                  />
                )}
                {report.rawText ? (
                  <Text style={[styles.rawText, { color: theme.textMuted }]}>
                    {report.rawText}
                  </Text>
                ) : null}
              </View>
            )}

            {/* CURATE / MODIFY NOTIFICATION BANNER */}
            <View
              style={[
                styles.curateNotice,
                {
                  backgroundColor: theme.accentSoft,
                  borderColor: theme.accent,
                },
              ]}
            >
              <Ionicons
                name="options-outline"
                size={20}
                color={theme.accentText}
              />
              <Text style={[styles.curateNoticeText, { color: theme.text }]}>
                {strings.curateNoticeText}
              </Text>
            </View>

            {/* TO ADD */}
            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                {strings.goingToAdd(validSelected.length, report.candidates.length)}
              </Text>
              <View style={styles.miniLinks}>
                <Pressable
                  style={styles.inlineHit}
                  onPress={() => toggleAllCandidates(true)}
                >
                  <Text style={[styles.linkText, { color: theme.accentText }]}>
                    All
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.inlineHit}
                  onPress={() => toggleAllCandidates(false)}
                >
                  <Text style={[styles.linkText, { color: theme.textMuted }]}>
                    None
                  </Text>
                </Pressable>
              </View>
            </View>

            {report.candidates.map((item) => (
              <View
                key={item.id}
                style={[
                  styles.candidateCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.selected }}
                  onPress={() => toggleCandidate(item.id)}
                  style={styles.checkboxHit}
                >
                  <View
                    style={[
                      styles.checkbox,
                      {
                        borderColor: item.selected
                          ? theme.accent
                          : theme.border,
                        backgroundColor: item.selected
                          ? theme.accent
                          : 'transparent',
                      },
                    ]}
                  >
                    {item.selected && (
                      <Ionicons
                        name="checkmark"
                        size={16}
                        color={theme.onAccent}
                      />
                    )}
                  </View>
                </Pressable>

                <View style={styles.grow}>
                  <View style={styles.candidateMetaRow}>
                    <View style={styles.candidateBadges}>
                      <View
                        style={[
                          styles.confBadge,
                          {
                            backgroundColor:
                              item.confidence === 'high'
                                ? theme.successSoft
                                : item.confidence === 'medium'
                                ? theme.goldSoft
                                : theme.warningSoft,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.confText,
                            {
                              color:
                                item.confidence === 'high'
                                  ? theme.success
                                  : item.confidence === 'medium'
                                  ? theme.gold
                                  : theme.warning,
                            },
                          ]}
                        >
                          {item.confidence === 'high'
                            ? 'High'
                            : item.confidence === 'medium'
                            ? 'Check'
                            : 'Review'}
                        </Text>
                      </View>
                      {item.note ? (
                        <View
                          style={[
                            styles.noteBadge,
                            { backgroundColor: theme.infoSoft },
                          ]}
                        >
                          <Ionicons
                            name="sparkles-outline"
                            size={12}
                            color={theme.info}
                          />
                          <Text
                            numberOfLines={1}
                            style={[styles.noteBadgeText, { color: theme.info }]}
                          >
                            {item.note}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      style={styles.trashHit}
                      onPress={() => removeCandidate(item.id)}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={18}
                        color={theme.textMuted}
                      />
                    </Pressable>
                  </View>
                  <TextInput
                    value={item.term}
                    onChangeText={(val) => updateCandidate(item.id, 'term', val)}
                    placeholder="Term"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.rowInput,
                      {
                        backgroundColor: theme.background,
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                  />
                  {((item.pronunciation !== undefined && item.pronunciation !== '') ||
                    (item.pronunciationIpa !== undefined &&
                      item.pronunciationIpa !== '')) && (
                    <TextInput
                      value={item.pronunciation ?? ''}
                      onChangeText={(val) =>
                        updateCandidate(item.id, 'pronunciation', val)
                      }
                      placeholder="Pronunciation (Cyrillic)"
                      placeholderTextColor={theme.textMuted}
                      style={[
                        styles.rowInput,
                        {
                          marginTop: spacing.xs,
                          backgroundColor: theme.background,
                          borderColor: theme.border,
                          color: theme.accentText,
                        },
                      ]}
                    />
                  )}
                  {item.pronunciationIpa ? (
                    <View
                      style={[
                        styles.ipaReviewRow,
                        {
                          backgroundColor: theme.surfaceMuted,
                          borderColor: theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[styles.ipaReviewLabel, { color: theme.textMuted }]}
                      >
                        IPA
                      </Text>
                      <Text
                        style={[styles.ipaReviewValue, { color: theme.text }]}
                      >
                        {item.pronunciationIpa}
                      </Text>
                      <Text
                        style={[styles.ipaReviewHint, { color: theme.textMuted }]}
                      >
                        Review only
                      </Text>
                    </View>
                  ) : null}
                  <TextInput
                    value={item.translation}
                    onChangeText={(val) =>
                      updateCandidate(item.id, 'translation', val)
                    }
                    multiline={(report.deckType || extractionMode) === 'terminology'}
                    placeholder={
                      (report.deckType || extractionMode) === 'terminology'
                        ? 'Full Definition (EN)'
                        : 'Translation'
                    }
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.rowInput,
                      {
                        marginTop: spacing.xs,
                        backgroundColor: theme.background,
                        borderColor: theme.border,
                        color: theme.text,
                      },
                    ]}
                  />
                  {((report.deckType || extractionMode) === 'terminology' ||
                    Boolean(item.matchText || item.context || item.topic)) && (
                    <View style={styles.termExtrasWrap}>
                      {item.topic ? (
                        <View
                          style={[
                            styles.topicChip,
                            {
                              backgroundColor: theme.surfaceMuted,
                              borderColor: theme.border,
                            },
                          ]}
                        >
                          <Ionicons
                            name="pricetag-outline"
                            size={12}
                            color={theme.accentText}
                          />
                          <Text
                            style={[
                              styles.topicChipText,
                              { color: theme.accentText },
                            ]}
                          >
                            {item.topic}
                          </Text>
                        </View>
                      ) : null}
                      <TextInput
                        value={item.matchText ?? ''}
                        onChangeText={(val) =>
                          updateCandidate(item.id, 'matchText', val)
                        }
                        placeholder="Core meaning (short 1-liner)"
                        placeholderTextColor={theme.textMuted}
                        style={[
                          styles.rowInput,
                          {
                            marginTop: spacing.xs,
                            backgroundColor: theme.background,
                            borderColor: theme.border,
                            color: theme.accentText,
                          },
                        ]}
                      />
                      <TextInput
                        value={item.context ?? ''}
                        onChangeText={(val) =>
                          updateCandidate(item.id, 'context', val)
                        }
                        multiline
                        placeholder="In context / example (optional)"
                        placeholderTextColor={theme.textMuted}
                        style={[
                          styles.rowInput,
                          {
                            marginTop: spacing.xs,
                            backgroundColor: theme.background,
                            borderColor: theme.border,
                            color: theme.textMuted,
                          },
                        ]}
                      />
                      {(item.translationRu || item.translationKz) && (
                        <View style={styles.altLangPillsRow}>
                          {item.translationRu ? (
                            <View
                              style={[
                                styles.altLangPill,
                                { backgroundColor: theme.surfaceMuted },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.altLangTag,
                                  { color: theme.accentText },
                                ]}
                              >
                                RU
                              </Text>
                              <Text
                                numberOfLines={2}
                                style={[
                                  styles.altLangPreview,
                                  { color: theme.textMuted },
                                ]}
                              >
                                {item.translationRu}
                              </Text>
                            </View>
                          ) : null}
                          {item.translationKz ? (
                            <View
                              style={[
                                styles.altLangPill,
                                { backgroundColor: theme.surfaceMuted },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.altLangTag,
                                  { color: theme.accentText },
                                ]}
                              >
                                KZ
                              </Text>
                              <Text
                                numberOfLines={2}
                                style={[
                                  styles.altLangPreview,
                                  { color: theme.textMuted },
                                ]}
                              >
                                {item.translationKz}
                              </Text>
                            </View>
                          ) : null}
                        </View>
                      )}
                    </View>
                  )}
                </View>
              </View>
            ))}

            <Pressable onPress={addBlankCandidate} style={styles.addRowBtn}>
              <Ionicons
                name="add-circle-outline"
                size={18}
                color={theme.accentText}
              />
              <Text style={[styles.linkText, { color: theme.accentText }]}>
                {strings.addManualBtn}
              </Text>
            </Pressable>

            {/* SKIPPED / FORGOT */}
            <Text style={[styles.sectionTitle, { color: theme.text, marginTop: spacing.xs }]}>
              {strings.skippedSection(report.skipped.length)}
            </Text>

            {report.skipped.length === 0 ? (
              <View
                style={[
                  styles.allCleanBox,
                  { backgroundColor: theme.successSoft },
                ]}
              >
                <Ionicons
                  name="checkmark-circle"
                  size={20}
                  color={theme.success}
                />
                <Text style={[styles.allCleanText, { color: theme.success }]}>
                  Everything matched cleanly.
                </Text>
              </View>
            ) : (
              report.skipped.map((item) => {
                const badge = skipLabel(item.reason);
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.skippedCard,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <View
                        style={[styles.confBadge, { backgroundColor: badge.bg }]}
                      >
                        <Text style={[styles.confText, { color: badge.fg }]}>
                          {badge.label}
                        </Text>
                      </View>
                      <Pressable
                        style={styles.inlineHit}
                        onPress={() => rescueSkippedItem(item)}
                      >
                        <Ionicons
                          name="arrow-up-circle-outline"
                          size={18}
                          color={theme.accentText}
                        />
                        <Text
                          style={[styles.linkText, { color: theme.accentText }]}
                        >
                          {strings.fixAndAdd}
                        </Text>
                      </Pressable>
                    </View>
                    <Text style={[styles.skippedRaw, { color: theme.text }]}>
                      “{item.rawText}”
                    </Text>
                    <Text
                      style={[styles.skippedDetail, { color: theme.textMuted }]}
                    >
                      {item.detail}
                    </Text>
                  </View>
                );
              })
            )}

            <Pressable
              accessibilityRole="button"
              style={[styles.confirmMainBtn, { backgroundColor: theme.accent }]}
              onPress={handleOpenConfirm}
            >
              <Text style={[styles.confirmMainText, { color: theme.onAccent }]}>
                {strings.confirmSaveBtn(validSelected.length)}
              </Text>
              <Ionicons
                name="arrow-forward"
                size={20}
                color={theme.onAccent}
              />
            </Pressable>
          </>
        ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* FINAL CONFIRMATION MODAL */}
      <Modal
        visible={confirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmOpen(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.modalIconCircle,
                { backgroundColor: theme.accentSoft },
              ]}
            >
              <Ionicons
                name="checkmark-done"
                size={28}
                color={theme.accentText}
              />
            </View>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {strings.confirmModalTitle}
            </Text>
            <Text style={[styles.modalBody, { color: theme.textMuted }]}>
              {validSelected.length} cards →{' '}
              {targetMode === 'new'
                ? `${newDeckTitle.trim() || 'Scanned Deck'} (${newDeckLanguage})`
                : targetDeckObj?.title ?? 'Deck'}
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                style={[styles.modalCancel, { backgroundColor: theme.surfaceMuted }]}
                onPress={() => setConfirmOpen(false)}
              >
                <Text style={[styles.modalCancelText, { color: theme.text }]}>
                  {strings.cancel}
                </Text>
              </Pressable>
              <Pressable
                style={[styles.modalConfirm, { backgroundColor: theme.accent }]}
                onPress={executeSave}
              >
                <Text
                  style={[styles.modalConfirmText, { color: theme.onAccent }]}
                >
                  {strings.confirmAction}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* ABOUT SCANNING MODAL */}
      <Modal
        visible={aboutOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAboutOpen(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: theme.overlay }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[
                styles.modalIconCircle,
                { backgroundColor: theme.accentSoft },
              ]}
            >
              <Ionicons
                name="sparkles-outline"
                size={26}
                color={theme.accentText}
              />
            </View>
            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {strings.aboutScanTitle}
            </Text>
            <Text style={[styles.modalBody, { color: theme.textMuted }]}>
              {strings.aboutScanBody}
            </Text>
            <Pressable
              style={[
                styles.modalConfirm,
                { width: '100%', backgroundColor: theme.accent },
              ]}
              onPress={() => setAboutOpen(false)}
            >
              <Text style={[styles.modalConfirmText, { color: theme.onAccent }]}>
                OK
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    padding: spacing.sm,
    paddingBottom: spacing.xxl,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  topActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 48,
    marginBottom: spacing.xs,
  },
  backBtn: {
    minHeight: 48,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  backText: { ...typography.label },
  helpIconBtn: {
    width: 48,
    height: 48,
    borderRadius: radii.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { ...typography.title },
  subtitle: { ...typography.body, marginTop: 4, marginBottom: spacing.sm },
  cardBox: {
    borderRadius: radii.lg,
    padding: spacing.sm,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  boxLabel: { ...typography.caption },
  segmentRow: { flexDirection: 'row', gap: spacing.xs },
  segmentBtn: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  segmentText: { ...typography.label },
  targetFields: { marginTop: spacing.sm },
  input: {
    ...typography.body,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  langChip: {
    minHeight: 40,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
    borderWidth: 1,
    justifyContent: 'center',
  },
  langChipText: { ...typography.caption },
  grow: { flex: 1 },
  photoBtnRow: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.sm },
  photoActionBtn: {
    flex: 1,
    minHeight: 80,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  photoActionTitle: { ...typography.label },
  previewCard: {
    borderRadius: radii.lg,
    padding: spacing.sm,
    borderWidth: 1.5,
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  previewTop: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  previewImg: { width: 64, height: 76, borderRadius: radii.md },
  previewTitle: { ...typography.label, marginBottom: spacing.xs },
  primaryBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    paddingHorizontal: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  primaryBtnText: { ...typography.label },
  btnDisabled: { opacity: 0.7 },
  progressWrap: { gap: 6 },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressStage: { ...typography.caption },
  progressPctText: { ...typography.numeric },
  progressTrack: {
    height: 8,
    borderRadius: radii.full,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: radii.full },
  warningBox: {
    borderRadius: radii.md,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  warningText: { ...typography.caption, flex: 1 },
  textArea: { minHeight: 104, textAlignVertical: 'top' },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xs,
  },
  secondaryBtnText: { ...typography.label },
  reportHero: {
    borderRadius: radii.lg,
    padding: spacing.sm,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  reportSummaryText: { ...typography.bodyStrong },
  statsBadgeRow: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm },
  statPill: {
    flex: 1,
    borderRadius: radii.md,
    paddingVertical: spacing.xs,
    alignItems: 'center',
  },
  statPillNum: { ...typography.numericLarge },
  statPillLabel: { ...typography.caption, marginTop: 2 },
  reportWarnRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    borderRadius: radii.md,
    padding: spacing.xs,
    marginTop: spacing.xs,
  },
  reportWarnText: { ...typography.caption, flex: 1 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  inlineHit: {
    minHeight: 40,
    paddingHorizontal: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  linkText: { ...typography.label },
  accordionHeader: {
    minHeight: 48,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md,
    marginBottom: spacing.sm,
  },
  accordionTitle: { ...typography.label },
  rawBox: {
    borderRadius: radii.md,
    padding: spacing.sm,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  rawFullImage: { width: '100%', height: 200, borderRadius: radii.sm, marginBottom: spacing.xs },
  rawText: { ...typography.caption },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  sectionTitle: { ...typography.heading },
  miniLinks: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  candidateCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.sm,
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  checkboxHit: {
    minWidth: 40,
    minHeight: 48,
    alignItems: 'center',
    paddingTop: 4,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  candidateMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
    gap: spacing.xs,
  },
  candidateBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
    flex: 1,
  },
  confBadge: { paddingHorizontal: spacing.xs, paddingVertical: 4, borderRadius: radii.sm },
  confText: { ...typography.caption },
  noteBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
    borderRadius: radii.sm,
    maxWidth: '100%',
  },
  noteBadgeText: { ...typography.caption, flexShrink: 1 },
  ipaReviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  ipaReviewLabel: { ...typography.caption },
  ipaReviewValue: { ...typography.numeric, flex: 1 },
  ipaReviewHint: { ...typography.caption },
  trashHit: {
    minWidth: 40,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowInput: {
    ...typography.body,
    minHeight: 48,
    borderRadius: radii.sm,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
  },
  addRowBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  allCleanBox: {
    borderRadius: radii.md,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  allCleanText: { ...typography.label, flex: 1 },
  skippedCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.sm,
    marginBottom: spacing.xs,
  },
  skippedRaw: { ...typography.bodyStrong, marginTop: spacing.xs },
  skippedDetail: { ...typography.caption, marginTop: 4 },
  confirmMainBtn: {
    minHeight: 56,
    borderRadius: radii.lg,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  confirmMainText: { ...typography.bodyStrong },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.md,
  },
  modalCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    padding: spacing.md,
    maxWidth: 400,
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
  },
  modalIconCircle: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  modalTitle: { ...typography.heading, marginBottom: spacing.xs, textAlign: 'center' },
  modalBody: {
    ...typography.body,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  modalActions: { flexDirection: 'row', gap: spacing.xs, width: '100%' },
  modalCancel: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { ...typography.label },
  modalConfirm: {
    flex: 1.3,
    minHeight: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: { ...typography.bodyStrong },
  sourceTabsRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  sourceTabBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 4,
  },
  sourceTabText: { ...typography.caption },
  pickedFileWrap: { gap: spacing.xs },
  pickedFileBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.sm,
    minHeight: 48,
  },
  pickedFileName: { ...typography.label, flex: 1 },
  textTabWrap: { gap: spacing.xs },
  curateNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.sm,
    marginBottom: spacing.sm,
  },
  curateNoticeText: { ...typography.caption, flex: 1 },
  termExtrasWrap: { marginTop: spacing.xs },
  topicChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.xs,
    paddingVertical: 4,
  },
  topicChipText: { ...typography.caption },
  altLangPillsRow: { gap: 6, marginTop: spacing.xs },
  altLangPill: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.xs,
    paddingVertical: 6,
  },
  altLangTag: { ...typography.numeric, fontSize: 12 },
  altLangPreview: { ...typography.caption, flex: 1 },
});
