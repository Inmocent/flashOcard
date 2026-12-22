import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { createWorker, PSM } from 'tesseract.js';
import {
  AiProvider,
  Card,
  Confidence,
  DeckType,
  GroundingMode,
  ScanCandidate,
  ScanReport,
  SkippedItem,
  SkipReason,
  SourceKind,
} from '../types';
import { makeId } from '../utils/gamification';
import {
  buildReportFromText,
  coerceLanguage,
  normalizePronunciationFields,
  normalizeTermKey,
  OcrLineInput,
  shouldFallbackGeminiModel,
} from '../utils/reportParser';

export { buildReportFromText };

// Kazakh letters live in their own traineddata pack, not in `rus`.
// Load the full chain first; fall back when a pack cannot be fetched.
const OCR_LANGUAGE_CHAIN = ['eng+rus+kaz', 'eng+rus', 'eng'] as const;

// PSM 6 treats the photo as one uniform text block, which keeps two-column
// vocab tables in reading order instead of letting Tesseract re-flow them.
const OCR_PAGE_SEGMENTATION_MODE: PSM = PSM.SINGLE_BLOCK;

export const GEMINI_VISION_MODELS = [
  'gemini-3.8-flash',
  'gemini-4-hydrogen',
  'gemini-2.5-flash',
] as const;
const OPENROUTER_FREE_VISION_MODELS = [
  'openrouter/free',
  'google/gemma-3-27b-it:free',
  'qwen/qwen2.5-vl-72b-instruct:free',
  'meta-llama/llama-3.2-11b-vision-instruct:free',
] as const;

const VISION_EXTRACTION_PROMPT = [
  'You are an expert multilingual study-card analyzer for a Quizlet/Duolingo-style flashcard app.',
  'Carefully read the image — including messy human handwriting, slanted notebook photos, textbook pages, printed tables, or screenshots.',
  'Transcribe Kazakh Cyrillic letters (ә, ө, ү, ұ, қ, ғ, ң, һ, і) and Russian Cyrillic accurately.',
  'LAYOUTS TO HANDLE:',
  '1) 2-column or 2-part rows: "English term — Russian/Kazakh translation".',
  '2) 3-column or 3-part rows: "English — Pronunciation/Spelling — Kazakh/Russian".',
  '3) English-only vocabulary lists (handwritten or printed words without written translations).',
  '4) Multi-template pages, numbered lists, or margin notes.',
  'SMART AUTO-COMPLETION RULES:',
  '- Case A (English + Russian or Kazakh translation already written): Keep the exact written translation in "translation". Keep any written Cyrillic pronunciation in "pronunciation"; if pronunciation is missing, generate BOTH a natural Cyrillic phonetic reading (e.g. "ризи́лиэнс") in "pronunciation" AND standard IPA (e.g. "/rɪˈzɪlɪəns/") in "pronunciationIpa". If you auto-added pronunciation, set "note" to "AI-completed: pronunciation".',
  '- Case B (Only English term written, no translation on the page): Generate BOTH Russian and Kazakh translations separated by " / " (e.g. "устойчивость / төзімділік") in "translation", PLUS Cyrillic phonetic reading in "pronunciation" AND IPA in "pronunciationIpa". Set "note" to "AI-completed: RU + KZ + pronunciation".',
  '- Case C (Truly unreadable, smudged, or cut-off fragment): Never guess unreadable handwriting — place it in "skipped" with reason "unclear" so the user can review it.',
  'STRICT FIELD SEPARATION:',
  '- "term": ONLY the English word, command, or phrase.',
  '- "pronunciation": ONLY Cyrillic phonetic transcription for Russian/Kazakh learners (e.g. "ризи́лиэнс"). NEVER put IPA here. Leave empty for technical commands like "ls -l" or "chmod".',
  '- "pronunciationIpa": ONLY standard IPA transcription (e.g. "/rɪˈzɪlɪəns/") for Smart Review reference. Leave empty for code/CLI commands.',
  '- "translation": The full meaning, definition, or Russian/Kazakh translation. NEVER mix pronunciation into "translation".',
  '- "matchText": A compact 2-6 word summary (max 36 chars) of "translation" adapted for fast Matchmaking tiles (e.g. for "Lists files and directories in long format, showing permissions, owner, group, size, and date." -> "Long list with permissions"). If "translation" is already short (<= 32 chars), omit or repeat it.',
  '- "quizDistractors": An array of 3 plausible, tricky WRONG answers in the EXACT SAME language, style, and approximate length as "translation" from the same topic/domain (so the learner must carefully read the context to tell them apart; never mix Russian and English).',
  'Return ONLY valid JSON matching this exact schema:',
  '{',
  '  "suggestedDeckTitle": "concise deck name from page topic",',
  '  "detectedLanguage": "Russian | Kazakh | English | Other",',
  '  "overallSummary": "2-3 sentence report summarizing extracted cards, handwriting/layout detected, AI-completed items, and anything skipped",',
  '  "warnings": ["short warning if edges cut off or handwriting blurry"],',
  '  "rawText": "plain transcription of visible text",',
  '  "cards": [',
  '    { "term": "English word or command", "pronunciation": "Cyrillic phonetic e.g. ризи́лиэнс", "pronunciationIpa": "/rɪˈzɪlɪəns/", "translation": "Full definition or Russian/Kazakh translation", "matchText": "Short 2-6 word match tile label", "quizDistractors": ["Plausible wrong answer 1", "Plausible wrong answer 2", "Plausible wrong answer 3"], "confidence": "high | medium | low", "note": "optional e.g. AI-completed: RU + KZ + pronunciation" }',
  '  ],',
  '  "skipped": [',
  '    { "rawText": "exact fragment not added", "reason": "missing_translation | unclear | non_vocab", "detail": "why skipped", "partialTerm": "optional guess", "partialTranslation": "optional guess" }',
  '  ]',
  '}',
].join('\n');

function parseJsonResponse(text: string): Record<string, unknown> {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    // Some open models wrap JSON with brief prose; extract outermost JSON object.
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('AI response was not valid JSON.');
  }
}

function coerceConfidence(value: unknown): Confidence {
  if (value === 'high' || value === 'medium' || value === 'low') return value;
  return 'medium';
}

function coerceSkipReason(value: unknown): SkipReason {
  if (
    value === 'missing_translation' ||
    value === 'unclear' ||
    value === 'duplicate' ||
    value === 'non_vocab'
  ) {
    return value;
  }
  return 'unclear';
}

function normalizeAiPayloadToReport(
  parsed: Record<string, unknown>,
  existingCards: Card[],
  source: 'proxy' | 'gemini' | 'openrouter',
  modelUsed: string,
  meta?: {
    deckType?: DeckType;
    sourceKind?: SourceKind;
    sourceTitle?: string;
    sourceUrl?: string;
    sourceText?: string;
  }
): ScanReport {
  const rawText = typeof parsed.rawText === 'string' ? parsed.rawText : '';

  const existingKeys = new Set(existingCards.map((c) => normalizeTermKey(c.term)));
  const seenInBatch = new Set<string>();

  const rawCards = Array.isArray(parsed.cards) ? parsed.cards : [];
  const rawSkipped = Array.isArray(parsed.skipped) ? parsed.skipped : [];

  const candidates: ScanCandidate[] = [];
  const skipped: SkippedItem[] = [];

  for (const entry of rawCards) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const term = typeof item.term === 'string' ? item.term.trim() : '';
    const translation = typeof item.translation === 'string' ? item.translation.trim() : '';
    const translationRu =
      typeof item.translationRu === 'string' && item.translationRu.trim()
        ? item.translationRu.trim()
        : undefined;
    const translationKz =
      typeof item.translationKz === 'string' && item.translationKz.trim()
        ? item.translationKz.trim()
        : undefined;
    const context =
      typeof item.context === 'string' && item.context.trim()
        ? item.context.trim()
        : undefined;
    const topic =
      typeof item.topic === 'string' && item.topic.trim()
        ? item.topic.trim()
        : undefined;
    const { pronunciation, pronunciationIpa } = normalizePronunciationFields(
      item.pronunciation,
      item.pronunciationIpa
    );

    if (!term || !translation) {
      if (term || translation) {
        skipped.push({
          id: makeId(),
          rawText: term || translation,
          reason: 'missing_translation',
          detail: 'AI detected only one side of this card.',
          partialTerm: term,
          partialTranslation: translation,
        });
      }
      continue;
    }

    const key = normalizeTermKey(term);
    if (existingKeys.has(key) || seenInBatch.has(key)) {
      skipped.push({
        id: makeId(),
        rawText: `${term}${pronunciation ? ` ${pronunciation}` : ''} — ${translation}`,
        reason: 'duplicate',
        detail: existingKeys.has(key)
          ? 'Already exists in the target deck.'
          : 'Duplicated within this source.',
        partialTerm: term,
        partialTranslation: translation,
      });
      continue;
    }

    seenInBatch.add(key);
    const matchText =
      typeof item.matchText === 'string' && item.matchText.trim()
        ? item.matchText.trim()
        : undefined;
    const quizDistractors = Array.isArray(item.quizDistractors)
      ? item.quizDistractors
          .filter(
            (d): d is string =>
              typeof d === 'string' &&
              d.trim().length > 0 &&
              d.trim().toLowerCase() !== translation.toLowerCase()
          )
          .map((d) => d.trim())
          .slice(0, 3)
      : undefined;
    candidates.push({
      id: makeId(),
      term,
      pronunciation,
      pronunciationIpa,
      translation,
      translationRu,
      translationKz,
      context,
      topic,
      matchText,
      quizDistractors: quizDistractors?.length ? quizDistractors : undefined,
      selected: true,
      confidence: coerceConfidence(item.confidence),
      note: typeof item.note === 'string' && item.note.trim() ? item.note.trim() : undefined,
    });
  }

  for (const entry of rawSkipped) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const raw = typeof item.rawText === 'string' ? item.rawText.trim() : '';
    if (!raw) continue;
    skipped.push({
      id: makeId(),
      rawText: raw,
      reason: coerceSkipReason(item.reason),
      detail:
        typeof item.detail === 'string' && item.detail.trim()
          ? item.detail.trim()
          : 'Flagged by AI for your review.',
      partialTerm: typeof item.partialTerm === 'string' ? item.partialTerm.trim() : raw,
      partialTranslation:
        typeof item.partialTranslation === 'string' ? item.partialTranslation.trim() : '',
    });
  }

  const warnings = Array.isArray(parsed.warnings)
    ? parsed.warnings.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
    : [];

  const detectedLanguage = coerceLanguage(parsed.detectedLanguage, rawText);
  const suggestedDeckTitle =
    typeof parsed.suggestedDeckTitle === 'string' && parsed.suggestedDeckTitle.trim()
      ? parsed.suggestedDeckTitle.trim()
      : meta?.sourceTitle || 'AI Scanned Deck';
  const overallSummary =
    typeof parsed.overallSummary === 'string' && parsed.overallSummary.trim()
      ? parsed.overallSummary.trim()
      : `AI (${modelUsed}) extracted ${candidates.length} cards and flagged ${skipped.length} items for your review.`;

  return {
    source,
    modelUsed,
    deckType: meta?.deckType,
    sourceKind: meta?.sourceKind,
    sourceTitle: meta?.sourceTitle || suggestedDeckTitle,
    sourceUrl: meta?.sourceUrl,
    sourceText: (meta?.sourceText || rawText).slice(0, 24000),
    suggestedDeckTitle,
    detectedLanguage,
    overallSummary,
    totalLinesFound: candidates.length + skipped.length,
    candidates,
    skipped,
    rawText,
    warnings,
  };
}

export async function analyzePhotoWithGemini(params: {
  base64: string;
  mimeType?: string;
  apiKey: string;
  existingCards: Card[];
}): Promise<ScanReport> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error('Gemini API key is empty.');
  }

  let lastError: Error | null = null;

  for (const model of GEMINI_VISION_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: VISION_EXTRACTION_PROMPT },
              {
                inlineData: {
                  mimeType: params.mimeType || 'image/jpeg',
                  data: params.base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.15,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      let errDetail = `Gemini ${model} error (${response.status})`;
      try {
        const errJson = (await response.json()) as { error?: { message?: string } };
        if (errJson?.error?.message) {
          errDetail = errJson.error.message;
        }
      } catch {
        // ignore parse failure
      }
      lastError = new Error(errDetail);
      // Fall back to the next Gemini model (e.g. Flash) if frontier model is unavailable or rate-limited.
      if (shouldFallbackGeminiModel(response.status, errDetail)) {
        continue;
      }
      throw lastError;
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!responseText) {
      lastError = new Error(`Gemini (${model}) returned an empty response.`);
      continue;
    }

    const parsed = parseJsonResponse(responseText);
    return normalizeAiPayloadToReport(parsed, params.existingCards, 'gemini', model);
  }

  throw lastError ?? new Error('All Gemini models failed to respond.');
}

export async function analyzePhotoWithOpenRouter(params: {
  base64: string;
  mimeType?: string;
  apiKey: string;
  existingCards: Card[];
}): Promise<ScanReport> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error('OpenRouter API key is empty.');
  }

  const dataUrl = `data:${params.mimeType || 'image/jpeg'};base64,${params.base64}`;
  let lastError: Error | null = null;

  for (const model of OPENROUTER_FREE_VISION_MODELS) {
    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'X-Title': 'FLashCard Study App',
      },
      body: JSON.stringify({
        model,
        temperature: 0.15,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: VISION_EXTRACTION_PROMPT },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      let errDetail = `OpenRouter ${model} error (${response.status})`;
      try {
        const errJson = (await response.json()) as { error?: { message?: string } };
        if (errJson?.error?.message) errDetail = errJson.error.message;
      } catch {
        // ignore
      }
      lastError = new Error(errDetail);
      if (response.status === 429 || response.status === 404 || response.status === 503) {
        continue;
      }
      throw lastError;
    }

    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json.choices?.[0]?.message?.content ?? '';
    if (!content) {
      lastError = new Error(`OpenRouter (${model}) returned empty content.`);
      continue;
    }

    const parsed = parseJsonResponse(content);
    return normalizeAiPayloadToReport(parsed, params.existingCards, 'openrouter', model);
  }

  throw lastError ?? new Error('All free OpenRouter vision models failed to respond.');
}

export async function analyzePhotoWithProxy(params: {
  base64: string;
  mimeType?: string;
  proxyUrl: string;
  userEmail?: string;
  userName?: string;
  existingCards: Card[];
}): Promise<ScanReport> {
  const proxyUrl = params.proxyUrl.trim();
  if (!proxyUrl) {
    throw new Error('AI Proxy URL is empty.');
  }

  const response = await fetch(proxyUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base64: params.base64,
      mimeType: params.mimeType || 'image/jpeg',
      userEmail: params.userEmail || '',
      userName: params.userName || '',
    }),
  });

  if (!response.ok) {
    let errDetail = `AI Proxy error (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson?.error) errDetail = errJson.error;
    } catch {
      // ignore
    }
    throw new Error(errDetail);
  }

  const data = (await response.json()) as {
    modelUsed?: string;
    rawJsonText?: string;
    report?: Record<string, unknown>;
  };

  if (data.report && typeof data.report === 'object') {
    return normalizeAiPayloadToReport(
      data.report,
      params.existingCards,
      'proxy',
      data.modelUsed || 'managed-proxy'
    );
  }

  const text = data.rawJsonText || '';
  if (!text) {
    throw new Error('AI Proxy returned an empty response.');
  }
  const parsed = parseJsonResponse(text);
  return normalizeAiPayloadToReport(
    parsed,
    params.existingCards,
    'proxy',
    data.modelUsed || 'managed-proxy'
  );
}

export type MultiSourceAnalyzeParams = {
  sourceKind: SourceKind;
  extractionMode: DeckType;
  grounding: GroundingMode;
  base64?: string;
  mimeType?: string;
  fileName?: string;
  text?: string;
  url?: string;
  proxyUrl?: string;
  geminiApiKey?: string;
  userEmail?: string;
  userName?: string;
  existingCards: Card[];
};

function buildDirectGeminiPrompt(params: {
  extractionMode: DeckType;
  grounding: GroundingMode;
  existingTerms: string[];
}): string {
  const dedup =
    params.existingTerms.length > 0
      ? `ALREADY IN DECK (DO NOT REPEAT): ${params.existingTerms.slice(0, 120).join(', ')}`
      : '';
  const grounding =
    params.grounding === 'strict'
      ? 'STRICT SOURCE GROUNDING: Extract ONLY terms and definitions explicitly supported by the source.'
      : 'SOURCE + AI ENRICHMENT: Use the source as primary truth and enrich with concise examples and RU/KZ translations.';

  if (params.extractionMode === 'terminology') {
    return [
      'You are an expert NotebookLM-style study-card extractor for a terminology & concept flashcard app.',
      'Extract ALL meaningful terms, concepts, commands, acronyms, or definitions present in the source so the learner can review and uncheck any they do not need.',
      grounding,
      dedup,
      'For every card output: term, topic (1-2 words), matchText (2-6 word core meaning <= 40 chars), translation (English full definition), translationRu (Russian definition), translationKz (Kazakh definition), context (example or snippet from source), quizDistractors (3 plausible wrong English definitions from the same domain), confidence, note.',
      'Return ONLY valid JSON: {"suggestedDeckTitle":"...","detectedLanguage":"English|Russian|Kazakh|Other","overallSummary":"...","warnings":[],"rawText":"...","cards":[{"term":"...","topic":"...","matchText":"...","translation":"...","translationRu":"...","translationKz":"...","context":"...","quizDistractors":["...","...","..."],"confidence":"high|medium|low","note":""}],"skipped":[]}',
    ]
      .filter(Boolean)
      .join('\n');
  }
  return [VISION_EXTRACTION_PROMPT, grounding, dedup].filter(Boolean).join('\n');
}

export async function analyzeSourceWithProxy(
  params: MultiSourceAnalyzeParams
): Promise<ScanReport> {
  const proxyUrl = (params.proxyUrl || '').trim();
  if (!proxyUrl) {
    throw new Error('AI Proxy URL is empty.');
  }

  const existingTerms = params.existingCards.map((c) => c.term);
  const response = await fetch(proxyUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'analyze',
      sourceKind: params.sourceKind,
      extractionMode: params.extractionMode,
      grounding: params.grounding,
      base64: params.base64 || undefined,
      mimeType: params.mimeType || undefined,
      fileName: params.fileName || undefined,
      text: params.text || undefined,
      url: params.url || undefined,
      existingTerms,
      userEmail: params.userEmail || '',
      userName: params.userName || '',
    }),
  });

  if (!response.ok) {
    let errDetail = `AI Proxy error (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson?.error) errDetail = errJson.error;
    } catch {
      // ignore
    }
    throw new Error(errDetail);
  }

  const data = (await response.json()) as {
    modelUsed?: string;
    rawJsonText?: string;
    sourceKind?: SourceKind;
    sourceTitle?: string;
    sourceText?: string;
    report?: Record<string, unknown>;
  };

  const payload =
    data.report && typeof data.report === 'object'
      ? data.report
      : parseJsonResponse(data.rawJsonText || '');

  return normalizeAiPayloadToReport(
    payload,
    params.existingCards,
    'proxy',
    data.modelUsed || 'managed-proxy',
    {
      deckType: params.extractionMode,
      sourceKind: data.sourceKind || params.sourceKind,
      sourceTitle: data.sourceTitle || params.fileName || params.url,
      sourceUrl: params.url,
      sourceText: data.sourceText || params.text,
    }
  );
}

export async function analyzeSourceWithGemini(
  params: MultiSourceAnalyzeParams
): Promise<ScanReport> {
  const apiKey = (params.geminiApiKey || '').trim();
  if (!apiKey) {
    throw new Error('Gemini API key is empty.');
  }
  if (params.sourceKind === 'url' || params.sourceKind === 'youtube' || params.sourceKind === 'docx') {
    throw new Error(
      'URL, YouTube, and DOCX extraction require the Managed AI Proxy (switch AI Provider to Managed Proxy in Settings).'
    );
  }

  const prompt = buildDirectGeminiPrompt({
    extractionMode: params.extractionMode,
    grounding: params.grounding,
    existingTerms: params.existingCards.map((c) => c.term),
  });

  const parts: Array<Record<string, unknown>> = [];
  if (params.base64 && (params.sourceKind === 'pdf' || params.sourceKind === 'photo')) {
    parts.push({ text: prompt });
    parts.push({
      inlineData: {
        mimeType:
          params.mimeType ||
          (params.sourceKind === 'pdf' ? 'application/pdf' : 'image/jpeg'),
        data: params.base64,
      },
    });
  } else if (params.text?.trim()) {
    parts.push({
      text: `${prompt}\n\nSOURCE CONTENT:\n"""\n${params.text.slice(0, 32000)}\n"""`,
    });
  } else {
    throw new Error('No source content provided.');
  }

  let lastError: Error | null = null;
  for (const model of GEMINI_VISION_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature: 0.15,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      let errDetail = `Gemini ${model} error (${response.status})`;
      try {
        const errJson = (await response.json()) as { error?: { message?: string } };
        if (errJson?.error?.message) errDetail = errJson.error.message;
      } catch {
        // ignore
      }
      lastError = new Error(errDetail);
      if (shouldFallbackGeminiModel(response.status, errDetail)) continue;
      throw lastError;
    }

    const data = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!responseText) {
      lastError = new Error(`Gemini (${model}) returned an empty response.`);
      continue;
    }

    const parsed = parseJsonResponse(responseText);
    return normalizeAiPayloadToReport(parsed, params.existingCards, 'gemini', model, {
      deckType: params.extractionMode,
      sourceKind: params.sourceKind,
      sourceTitle: params.fileName || 'Source',
      sourceText: params.text,
    });
  }

  throw lastError ?? new Error('All Gemini models failed to respond.');
}

export type CardExplanationResult = {
  explanation: string;
  example?: string;
  sourceQuote?: string;
  modelUsed?: string;
};

export async function explainCardWithAi(params: {
  term: string;
  definition: string;
  context?: string;
  sourceTitle?: string;
  sourceText?: string;
  appLanguage: 'English' | 'Русский';
  aiProvider: AiProvider;
  proxyUrl: string;
  geminiApiKey: string;
  userEmail?: string;
}): Promise<CardExplanationResult> {
  if (params.aiProvider === 'proxy' && params.proxyUrl.trim()) {
    const res = await fetch(params.proxyUrl.trim(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'explain',
        term: params.term,
        definition: params.definition,
        context: params.context,
        sourceTitle: params.sourceTitle,
        sourceText: params.sourceText,
        appLanguage: params.appLanguage,
        userEmail: params.userEmail || '',
      }),
    });
    if (!res.ok) {
      let msg = `Explain error (${res.status})`;
      try {
        const err = (await res.json()) as { error?: string };
        if (err?.error) msg = err.error;
      } catch {
        // ignore
      }
      throw new Error(msg);
    }
    const data = (await res.json()) as { rawJsonText?: string; modelUsed?: string };
    const parsed = parseJsonResponse(data.rawJsonText || '');
    return {
      explanation:
        typeof parsed.explanation === 'string' && parsed.explanation.trim()
          ? parsed.explanation.trim()
          : params.definition,
      example:
        typeof parsed.example === 'string' && parsed.example.trim()
          ? parsed.example.trim()
          : undefined,
      sourceQuote:
        typeof parsed.sourceQuote === 'string' && parsed.sourceQuote.trim()
          ? parsed.sourceQuote.trim()
          : undefined,
      modelUsed: data.modelUsed,
    };
  }

  if (params.geminiApiKey.trim()) {
    const replyLang = params.appLanguage === 'Русский' ? 'Russian' : 'English';
    const prompt = [
      `You are a concise study tutor. Reply in ${replyLang}.`,
      `Explain the term "${params.term}" clearly.`,
      `Definition: ${params.definition}`,
      params.context ? `Context: ${params.context}` : '',
      params.sourceTitle ? `Source: ${params.sourceTitle}` : '',
      params.sourceText ? `Source excerpt:\n${params.sourceText.slice(0, 10000)}` : '',
      'Return ONLY JSON: {"explanation":"2-4 clear sentences","example":"1 concrete example","sourceQuote":"optional short quote from source"}',
    ]
      .filter(Boolean)
      .join('\n');

    for (const model of GEMINI_VISION_MODELS) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          params.geminiApiKey.trim()
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: 'application/json',
            },
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const txt = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        if (txt) {
          const parsed = parseJsonResponse(txt);
          return {
            explanation:
              typeof parsed.explanation === 'string' ? parsed.explanation.trim() : params.definition,
            example:
              typeof parsed.example === 'string' && parsed.example.trim()
                ? parsed.example.trim()
                : undefined,
            sourceQuote:
              typeof parsed.sourceQuote === 'string' && parsed.sourceQuote.trim()
                ? parsed.sourceQuote.trim()
                : undefined,
            modelUsed: model,
          };
        }
      }
    }
  }

  throw new Error('Connect Managed AI Proxy or a Gemini API key in Settings to use Explain with Source.');
}

export async function readPickedFileForAnalysis(params: {
  uri: string;
  fileName: string;
  mimeType?: string;
  sourceKind: SourceKind;
}): Promise<{ base64?: string; text?: string }> {
  const needsBinary =
    params.sourceKind === 'pdf' ||
    params.sourceKind === 'docx' ||
    params.sourceKind === 'photo';

  if (Platform.OS === 'web') {
    const res = await fetch(params.uri);
    if (!needsBinary) {
      return { text: await res.text() };
    }
    const blob = await res.blob();
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const idx = result.indexOf(',');
        resolve(idx >= 0 ? result.slice(idx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not read file.'));
      reader.readAsDataURL(blob);
    });
    return { base64 };
  }

  if (!needsBinary) {
    const text = await FileSystem.readAsStringAsync(params.uri, {
      encoding: FileSystem.EncodingType.UTF8,
    });
    return { text };
  }

  const base64 = await FileSystem.readAsStringAsync(params.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return { base64 };
}

export async function notifyOwnerSignup(params: {
  webhookUrl: string;
  name: string;
  email: string;
}): Promise<boolean> {
  const url = params.webhookUrl.trim();
  if (!url) return false;
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'flashcard_user_signup',
        name: params.name,
        email: params.email,
        createdAt: new Date().toISOString(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function testAiConnection(params: {
  provider: AiProvider;
  apiKey: string;
  proxyUrl?: string;
}): Promise<{ ok: boolean; message: string; model?: string }> {
  if (params.provider === 'proxy') {
    const proxyUrl = (params.proxyUrl ?? '').trim();
    if (!proxyUrl) {
      return { ok: false, message: 'Enter your Cloudflare/Backend Proxy URL first.' };
    }
    try {
      const res = await fetch(proxyUrl);
      if (res.ok) {
        return { ok: true, message: 'Verified! Managed AI Proxy is online.' };
      }
      return { ok: false, message: `Proxy returned HTTP ${res.status}.` };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? `Cannot reach proxy: ${err.message}`
            : 'Cannot reach proxy.',
      };
    }
  }

  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    return {
      ok: false,
      message: `Enter a ${params.provider === 'gemini' ? 'Gemini' : 'OpenRouter'} free API key first.`,
    };
  }

  try {
    if (params.provider === 'gemini') {
      let lastDetail = '';
      for (const model of GEMINI_VISION_MODELS) {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
          apiKey
        )}`;
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'Reply with OK' }] }],
            generationConfig: { maxOutputTokens: 8 },
          }),
        });
        if (res.ok) {
          return {
            ok: true,
            model,
            message: `Verified! Connected to ${model}.`,
          };
        }
        let detail = `HTTP ${res.status}`;
        try {
          const j = (await res.json()) as { error?: { message?: string } };
          if (j?.error?.message) detail = j.error.message;
        } catch {
          // ignore
        }
        lastDetail = detail;
        if (!shouldFallbackGeminiModel(res.status, detail)) {
          return { ok: false, message: `Gemini rejected key: ${detail}` };
        }
      }
      return {
        ok: false,
        message: lastDetail
          ? `Gemini models unavailable right now: ${lastDetail}`
          : 'Gemini quota temporarily busy (429). Try again in a minute.',
      };
    }

    const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (res.ok) {
      return {
        ok: true,
        model: OPENROUTER_FREE_VISION_MODELS[0],
        message: `Verified! OpenRouter connected (free vision models ready).`,
      };
    }
    return {
      ok: false,
      message: `OpenRouter key check failed (HTTP ${res.status}).`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Network error: ${err.message}`
          : 'Could not reach AI service.',
    };
  }
}

async function createOcrWorker(): Promise<Awaited<ReturnType<typeof createWorker>>> {
  let lastError: unknown = null;
  for (const langs of OCR_LANGUAGE_CHAIN) {
    try {
      return await createWorker(langs, 1);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Offline OCR could not load its language packs.');
}

async function preprocessForOcr(imageUri: string): Promise<string | null> {
  if (Platform.OS !== 'web') return null;
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('image load failed'));
      element.src = imageUri;
    });

    const naturalWidth = image.naturalWidth || image.width;
    const naturalHeight = image.naturalHeight || image.height;
    if (!naturalWidth || !naturalHeight) return null;

    const targetWidth = Math.min(2200, Math.max(1600, naturalWidth * 2));
    const scale = targetWidth / naturalWidth;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(naturalWidth * scale);
    canvas.height = Math.round(naturalHeight * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = imageData.data;
    const gray = new Uint8ClampedArray(pixels.length / 4);
    for (let i = 0; i < gray.length; i++) {
      gray[i] = Math.round(
        0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2]
      );
    }

    let min = 255;
    let max = 0;
    for (const value of gray) {
      if (value < min) min = value;
      if (value > max) max = value;
    }
    const range = max - min;
    if (range > 20) {
      for (let i = 0; i < gray.length; i++) {
        gray[i] = Math.round(((gray[i] - min) / range) * 255);
      }
    }

    for (let i = 0; i < gray.length; i++) {
      pixels[i * 4] = gray[i];
      pixels[i * 4 + 1] = gray[i];
      pixels[i * 4 + 2] = gray[i];
      pixels[i * 4 + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function extractOcrLines(data: { text?: string; blocks?: unknown }): {
  text: string;
  lines: OcrLineInput[];
} {
  const lines: OcrLineInput[] = [];
  const blocks = Array.isArray(data.blocks) ? data.blocks : [];
  for (const block of blocks as Array<{
    paragraphs?: Array<{ lines?: Array<{ text?: string; confidence?: number }> }>;
  }>) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        const text = typeof line.text === 'string' ? line.text.trim() : '';
        if (text) {
          lines.push({
            text: line.text ?? '',
            confidence:
              typeof line.confidence === 'number' && line.confidence >= 0
                ? line.confidence
                : 0,
          });
        }
      }
    }
  }
  return { text: data.text || '', lines };
}

export async function analyzePhotoWithOfflineOcr(params: {
  imageUri: string;
  existingCards: Card[];
}): Promise<ScanReport> {
  if (Platform.OS !== 'web') {
    throw new Error(
      'Offline OCR runs in web preview only. Connect a free Gemini or OpenRouter key in Settings to scan photos on mobile.'
    );
  }

  const worker = await createOcrWorker();

  try {
    await worker.setParameters({
      tessedit_pageseg_mode: OCR_PAGE_SEGMENTATION_MODE,
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
    });

    const preprocessed = await preprocessForOcr(params.imageUri);
    const result = await worker.recognize(
      preprocessed ?? params.imageUri,
      {},
      { text: true, blocks: true }
    );
    const { text, lines } = extractOcrLines(result.data);

    return buildReportFromText(text, params.existingCards, 'ocr', { lines });
  } finally {
    await worker.terminate();
  }
}

export async function resolveImageBase64(
  uri: string,
  pickerBase64?: string | null
): Promise<string | null> {
  if (pickerBase64 && pickerBase64.length > 0) {
    return pickerBase64;
  }
  if (Platform.OS === 'web') {
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      return await new Promise<string | null>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const commaIndex = result.indexOf(',');
          resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : null);
        };
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } catch {
      return null;
    }
  }
  return null;
}
