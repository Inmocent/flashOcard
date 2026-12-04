import { LANGUAGES } from '../theme';
import {
  Card,
  Language,
  ScanCandidate,
  ScanReport,
  SkippedItem,
} from '../types';
import { makeId } from './gamification';

export function normalizeTermKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function detectLanguageFromText(text: string): Language {
  if (/[әөүұқғңһіӘӨҮҰҚҒҢҺІ]/.test(text)) return 'Kazakh';
  if (/[а-яА-ЯёЁ]/.test(text)) return 'Russian';
  if (/[a-zA-Z]/.test(text)) return 'English';
  return 'Other';
}

export function coerceLanguage(value: unknown, fallbackText: string): Language {
  if (typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)) {
    return value as Language;
  }
  return detectLanguageFromText(fallbackText);
}

function isLikelyHeaderOrNoise(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length <= 1) return true;
  if (/^\d+$/.test(trimmed)) return true;
  if (
    /^(page|p\.|unit|chapter|lesson|section|vocabulary|glossary|стр\.?|глава|урок)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

function splitPair(rawLine: string): { term: string; translation: string } | null {
  const cleaned = rawLine.replace(/^\s*(?:\d+[.)]|[•\-*▪])\s+/, '').trim();
  if (!cleaned) return null;

  const separators = [
    /\s+[—–-]\s+/,
    /\s*—\s*/,
    /\s*–\s*/,
    /\s*:\s+/,
    /\s*=\s*/,
    /\t+/,
    /\s*\|\s*/,
    /\s+-\s*/,
  ];

  for (const sep of separators) {
    const match = cleaned.match(sep);
    if (match && match.index !== undefined) {
      const left = cleaned.slice(0, match.index).trim();
      const right = cleaned.slice(match.index + match[0].length).trim();
      if (left || right) {
        return { term: left, translation: right };
      }
    }
  }

  return null;
}

export function buildReportFromText(
  rawText: string,
  existingCards: Card[],
  source: 'text' | 'ocr' = 'text'
): ScanReport {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const existingKeys = new Set(existingCards.map((c) => normalizeTermKey(c.term)));
  const seenInBatch = new Set<string>();

  const candidates: ScanCandidate[] = [];
  const skipped: SkippedItem[] = [];
  let firstHeader: string | null = null;

  for (const line of lines) {
    const pair = splitPair(line);

    if (pair && pair.term && pair.translation) {
      const key = normalizeTermKey(pair.term);
      if (existingKeys.has(key) || seenInBatch.has(key)) {
        skipped.push({
          id: makeId(),
          rawText: line,
          reason: 'duplicate',
          detail: existingKeys.has(key)
            ? 'Already in the selected deck.'
            : 'Appeared more than once in this scan.',
          partialTerm: pair.term,
          partialTranslation: pair.translation,
        });
        continue;
      }

      seenInBatch.add(key);
      candidates.push({
        id: makeId(),
        term: pair.term,
        translation: pair.translation,
        selected: true,
        confidence: source === 'ocr' ? 'medium' : 'high',
      });
      continue;
    }

    if (isLikelyHeaderOrNoise(line)) {
      if (!firstHeader && line.length >= 3 && line.length <= 40 && !/^\d+$/.test(line)) {
        firstHeader = line;
      }
      skipped.push({
        id: makeId(),
        rawText: line,
        reason: 'non_vocab',
        detail: 'Looks like a title, page number, or heading rather than a card.',
        partialTerm: line,
        partialTranslation: '',
      });
      continue;
    }

    skipped.push({
      id: makeId(),
      rawText: line,
      reason: 'missing_translation',
      detail: 'No separator or translation found — review and complete if needed.',
      partialTerm: pair?.term || line,
      partialTranslation: pair?.translation || '',
    });
  }

  const detectedLanguage = detectLanguageFromText(rawText);
  const warnings: string[] = [];
  if (source === 'ocr') {
    warnings.push(
      'Extracted with offline OCR. Handwriting or Kazakh special letters may need quick edits.'
    );
  }
  if (skipped.some((item) => item.reason === 'missing_translation')) {
    warnings.push(
      'Some lines had no clear translation separator ("—", "-", or ":"). Check the Skipped section below.'
    );
  }

  const summaryParts = [
    `Ready to add ${candidates.length} card${candidates.length === 1 ? '' : 's'}.`,
  ];
  if (skipped.length > 0) {
    summaryParts.push(
      `${skipped.length} line${skipped.length === 1 ? ' was' : 's were'} left out (incomplete, header, or duplicate) so you can inspect and rescue anything missed.`
    );
  }

  return {
    source,
    suggestedDeckTitle: firstHeader || 'Scanned Study Deck',
    detectedLanguage,
    overallSummary: summaryParts.join(' '),
    totalLinesFound: lines.length,
    candidates,
    skipped,
    rawText,
    warnings,
  };
}
