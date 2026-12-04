import { Platform } from 'react-native';
import { createWorker } from 'tesseract.js';
import {
  Card,
  Confidence,
  ScanCandidate,
  ScanReport,
  SkippedItem,
  SkipReason,
} from '../types';
import { makeId } from '../utils/gamification';
import {
  buildReportFromText,
  coerceLanguage,
  normalizeTermKey,
} from '../utils/reportParser';

export { buildReportFromText };

function parseJsonResponse(text: string): Record<string, unknown> {
  const cleaned = text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned) as Record<string, unknown>;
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

  const prompt = [
    'You are an expert study-card extractor for a Quizlet/Duolingo-style flashcard app.',
    'Carefully inspect the image (textbook page, handwritten notes, vocabulary sheet, or slide).',
    'Extract ALL vocabulary/concept pairs you can read accurately.',
    'Crucially, also report EVERYTHING visible in the image that you skipped, forgot, could not pair, or could not read clearly (missing translations, cut-off edges, blurry words, headings/page numbers) in the "skipped" array so the user gets a transparent pre-save report before confirming.',
    'Return ONLY valid JSON matching this exact structure:',
    '{',
    '  "suggestedDeckTitle": "concise title for a new deck based on the page topic",',
    '  "detectedLanguage": "Russian | Kazakh | English | Other",',
    '  "overallSummary": "2-3 sentence report summarizing what will be added, what was skipped/unclear, and overall scan quality",',
    '  "warnings": ["short warning string if edges cut off, blurry, etc."],',
    '  "rawText": "plain text transcription of all visible lines",',
    '  "cards": [',
    '    { "term": "front word/concept", "translation": "back translation/definition", "confidence": "high | medium | low", "note": "optional short note" }',
    '  ],',
    '  "skipped": [',
    '    { "rawText": "exact visible fragment", "reason": "missing_translation | unclear | non_vocab", "detail": "why it was skipped", "partialTerm": "best guess of term if any", "partialTranslation": "best guess of translation if any" }',
    '  ]',
    '}',
  ].join('\n');

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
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
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    let errDetail = `Gemini API error (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        errDetail = errJson.error.message;
      }
    } catch {
      // ignore parse failure
    }
    throw new Error(errDetail);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const responseText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  if (!responseText) {
    throw new Error('Gemini returned an empty response.');
  }

  const parsed = parseJsonResponse(responseText);
  const rawText = typeof parsed.rawText === 'string' ? parsed.rawText : '';

  const existingKeys = new Set(params.existingCards.map((c) => normalizeTermKey(c.term)));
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
        rawText: `${term} — ${translation}`,
        reason: 'duplicate',
        detail: existingKeys.has(key)
          ? 'Already exists in the target deck.'
          : 'Duplicated within this photo.',
        partialTerm: term,
        partialTranslation: translation,
      });
      continue;
    }

    seenInBatch.add(key);
    candidates.push({
      id: makeId(),
      term,
      translation,
      selected: true,
      confidence: coerceConfidence(item.confidence),
      note: typeof item.note === 'string' ? item.note.trim() : undefined,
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
      : 'AI Scanned Deck';
  const overallSummary =
    typeof parsed.overallSummary === 'string' && parsed.overallSummary.trim()
      ? parsed.overallSummary.trim()
      : `AI extracted ${candidates.length} cards and flagged ${skipped.length} items for your review.`;

  return {
    source: 'gemini',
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

export async function analyzePhotoWithOfflineOcr(params: {
  imageUri: string;
  existingCards: Card[];
}): Promise<ScanReport> {
  if (Platform.OS !== 'web') {
    throw new Error(
      'Offline OCR runs in web preview only. On mobile, add your Gemini API key in Settings for instant AI photo scanning, or paste text below.'
    );
  }

  let worker;
  try {
    worker = await createWorker('eng+rus');
  } catch {
    worker = await createWorker('eng');
  }

  try {
    const result = await worker.recognize(params.imageUri);
    return buildReportFromText(result.data.text || '', params.existingCards, 'ocr');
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
