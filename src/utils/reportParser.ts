import { LANGUAGES } from '../theme';
import {
  Card,
  DefinitionLang,
  Language,
  ScanCandidate,
  ScanReport,
  SkippedItem,
  SourceKind,
} from '../types';
import { makeId } from './gamification';

/** One OCR line with its mean recognition confidence (0-100), used by the scan pipeline. */
export type OcrLineInput = { text: string; confidence: number };

/** Optional extras for buildReportFromText; currently carries OCR line confidences. */
export type ParseLinesExtra = { lines?: OcrLineInput[] };

export function normalizeTermKey(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

const CYRILLIC_RE = /[а-яёәөүұқғңһі]/i;
const LATIN_RE = /[a-z]/i;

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

function hasLetters(line: string): boolean {
  return /[a-zа-яёәөүұқғңһі]/i.test(line);
}

function isPronunciationToken(line: string): boolean {
  const trimmed = line.trim();
  return /^(\[[^\]]+\]|\/[^/]+\/)$/.test(trimmed);
}

function isLikelyHeaderOrNoise(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length <= 1) return true;
  // Punctuation, digits, or dashes only (a very common OCR artifact around separators).
  if (!hasLetters(trimmed)) return true;
  if (/^\d+([.)\s]|$)/.test(trimmed) && !hasLetters(trimmed.replace(/^\d+([.)\s]|$)/, ''))) {
    return true;
  }
  if (
    /^(page|p\.|unit|chapter|lesson|section|vocabulary|glossary|стр\.?|глава|урок|сабақ)\b/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

type SplitPair = {
  term: string;
  pronunciation?: string;
  translation: string;
  via: string;
};

function cleanSide(value: string): string {
  return value
    .replace(/^[\s—–―~\-•▪·:;,.]+/, '')
    .replace(/[\s—–―~\-:;,]+$/, '')
    .trim();
}

function isScriptBoundarySplit(left: string, right: string): boolean {
  // English term → Cyrillic translation (the app's dominant direction), or the reverse.
  const leftCyr = CYRILLIC_RE.test(left);
  const rightCyr = CYRILLIC_RE.test(right);
  const leftLat = LATIN_RE.test(left);
  const rightLat = LATIN_RE.test(right);
  return (leftLat && rightCyr && !leftCyr) || (leftCyr && rightLat && !rightLat);
}

function findUnspacedScriptHyphen(text: string): number {
  for (let i = 1; i < text.length - 1; i++) {
    if (text[i] !== '-') continue;
    const prev = text[i - 1];
    const next = text[i + 1];
    if (!/[a-zа-яёәөүұқғңһі]/i.test(prev) || !/[a-zа-яёәөүұқғңһі]/i.test(next)) continue;
    const left = text.slice(0, i);
    const right = text.slice(i + 1);
    if (isScriptBoundarySplit(left, right)) return i;
  }
  return -1;
}

function findColumnSpaceSplit(text: string): number {
  // Column layouts OCR as one line when the gutter collapses to a single space.
  // Only split when the left side is one script and the right side is the other.
  for (let i = 0; i < text.length; i++) {
    if (!/\s/.test(text[i])) continue;
    const left = text.slice(0, i);
    const right = text.slice(i + 1);
    if (!left || !right) continue;
    if (CYRILLIC_RE.test(right[0]) && isScriptBoundarySplit(left, right)) return i;
  }
  return -1;
}

function tryThreeColumnSplit(cleaned: string): SplitPair | null {
  // Pattern 1: "word [transcription] translation" or "word - [transcription] - translation"
  const bracketMatch =
    /^(.+?)\s*(?:[—–―\-~|]\s*)?(\[[^\]]+\]|\/[^/]+\/)\s*(?:[—–―\-~:|]\s*)?(.+)$/.exec(
      cleaned
    );
  if (bracketMatch) {
    const term = cleanSide(bracketMatch[1]);
    const pronunciation = bracketMatch[2].trim();
    const translation = cleanSide(bracketMatch[3]);
    if (term && translation && hasLetters(term) && hasLetters(translation)) {
      return { term, pronunciation, translation, via: 'three_col' };
    }
  }

  // Pattern 2: Explicit 3-segment dash/tab/pipe/multi-space row: "eng - spell - kz"
  const tripleParts = cleaned
    .split(/\s+[—–―~-]\s+|\s+--+\s+|\t+|\s*\|\s*|\s{2,}/)
    .map((part) => cleanSide(part))
    .filter(Boolean);

  if (tripleParts.length === 3) {
    const [p1, p2, p3] = tripleParts;
    if (hasLetters(p1) && hasLetters(p3) && (LATIN_RE.test(p1) || CYRILLIC_RE.test(p3))) {
      return { term: p1, pronunciation: p2, translation: p3, via: 'three_col' };
    }
  }

  return null;
}

function splitPair(rawLine: string): SplitPair | null {
  const cleaned = rawLine.replace(/^\s*(?:\d+[.)]\s*|[•\-*▪]\s+)/, '').trim();
  if (!cleaned) return null;

  const threeCol = tryThreeColumnSplit(cleaned);
  if (threeCol) return threeCol;

  const attempts: Array<{ index: number; sepLength: number; via: string }> = [];

  // Spaced dashes first (most reliable), including OCR misreads of the em-dash.
  let m = /\s+[—–―~-]\s+|\s+--+\s+/.exec(cleaned);
  if (m && m.index !== undefined) {
    attempts.push({ index: m.index, sepLength: m[0].length, via: 'dash' });
  }

  // Unspaced em/en dash or double hyphen.
  m = /[—–―]|--+/.exec(cleaned);
  if (m && m.index !== undefined && m.index > 0) {
    attempts.push({ index: m.index, sepLength: m[0].length, via: 'dash' });
  }

  // Colon with a following space, equals sign, tab, pipe.
  m = /\s*:\s+|\s*=\s*|\t+|\s*\|\s*/.exec(cleaned);
  if (m && m.index !== undefined && m.index > 0) {
    attempts.push({ index: m.index, sepLength: m[0].length, via: 'separator' });
  }

  // Hyphen between two words of different scripts (word-слово).
  const hyphen = findUnspacedScriptHyphen(cleaned);
  if (hyphen > 0) {
    attempts.push({ index: hyphen, sepLength: 1, via: 'hyphen' });
  }

  // Column gutter collapsed to 2+ spaces, then to a single script-boundary space.
  m = /\s{2,}/.exec(cleaned);
  if (m && m.index !== undefined && m.index > 0) {
    attempts.push({ index: m.index, sepLength: m[0].length, via: 'column' });
  }
  const colSpace = findColumnSpaceSplit(cleaned);
  if (colSpace > 0) {
    attempts.push({ index: colSpace, sepLength: 1, via: 'column' });
  }

  for (const attempt of attempts) {
    const left = cleanSide(cleaned.slice(0, attempt.index));
    const right = cleanSide(cleaned.slice(attempt.index + attempt.sepLength));
    if (left && right && hasLetters(left) && hasLetters(right)) {
      return { term: left, translation: right, via: attempt.via };
    }
  }

  return null;
}

function pairAdjacentLines(
  first: string,
  second: string
): SplitPair | null {
  // Two consecutive separator-less lines in different scripts are almost always
  // a term and its translation from a column layout OCR'd line-by-line.
  if (isLikelyHeaderOrNoise(first) || isLikelyHeaderOrNoise(second)) return null;
  if (isPronunciationToken(first) || isPronunciationToken(second)) return null;
  if (!isScriptBoundarySplit(first, second)) return null;
  const term = cleanSide(first.replace(/^\s*(?:\d+[.)]\s*|[•\-*▪]\s+)/, ''));
  const translation = cleanSide(second.replace(/^\s*(?:\d+[.)]\s*|[•\-*▪]\s+)/, ''));
  if (!term || !translation) return null;
  return { term, translation, via: 'adjacent' };
}

function pairThreeStackedLines(
  first: string,
  second: string,
  third: string
): SplitPair | null {
  if (isLikelyHeaderOrNoise(first) || isLikelyHeaderOrNoise(third)) return null;
  if (!isPronunciationToken(second)) return null;
  if (!isScriptBoundarySplit(first, third)) return null;
  const term = cleanSide(first.replace(/^\s*(?:\d+[.)]\s*|[•\-*▪]\s+)/, ''));
  const translation = cleanSide(third.replace(/^\s*(?:\d+[.)]\s*|[•\-*▪]\s+)/, ''));
  if (!term || !translation) return null;
  return {
    term,
    pronunciation: second.trim(),
    translation,
    via: 'three_col',
  };
}

function confidenceForLine(confidence: number | undefined): {
  grade: 'add' | 'review' | 'reject';
  confidence: 'high' | 'medium' | 'low';
} {
  const value = typeof confidence === 'number' && confidence >= 0 ? confidence : 100;
  if (value < 45) return { grade: 'reject', confidence: 'low' };
  if (value < 70) return { grade: 'review', confidence: 'low' };
  if (value < 85) return { grade: 'add', confidence: 'medium' };
  return { grade: 'add', confidence: 'high' };
}

export function buildReportFromText(
  rawText: string,
  existingCards: Card[],
  source: 'text' | 'ocr' = 'text',
  extra?: ParseLinesExtra
): ScanReport {
  const useLines = source === 'ocr' && extra?.lines && extra.lines.length > 0;

  const lines: string[] = useLines
    ? extra!.lines!.map((l) => l.text.trim())
    : rawText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
  const confidenceOf = (index: number): number | undefined =>
    useLines ? extra!.lines![index]?.confidence : undefined;

  const existingKeys = new Set(existingCards.map((c) => normalizeTermKey(c.term)));
  const seenInBatch = new Set<string>();

  const candidates: ScanCandidate[] = [];
  const skipped: SkippedItem[] = [];
  let firstHeader: string | null = null;

  const pushCandidate = (
    index: number,
    pair: SplitPair,
    note?: string
  ): void => {
    const key = normalizeTermKey(pair.term);
    if (existingKeys.has(key) || seenInBatch.has(key)) {
      skipped.push({
        id: makeId(),
        rawText: `${pair.term} — ${pair.translation}`,
        reason: 'duplicate',
        detail: existingKeys.has(key)
          ? 'Already in the selected deck.'
          : 'Appeared more than once in this scan.',
        partialTerm: pair.term,
        partialTranslation: pair.translation,
      });
      return;
    }
    seenInBatch.add(key);
    const gate = confidenceForLine(confidenceOf(index));
    if (gate.grade === 'reject') {
      // Very low OCR confidence: almost always garbage on bad photos.
      // Park it in the review list instead of silently adding junk.
      skipped.push({
        id: makeId(),
        rawText: `${pair.term} — ${pair.translation}`,
        reason: 'unclear',
        detail: 'Low OCR confidence — verify the text before adding.',
        partialTerm: pair.term,
        partialTranslation: pair.translation,
      });
      return;
    }
    candidates.push({
      id: makeId(),
      term: pair.term,
      pronunciation: pair.pronunciation,
      translation: pair.translation,
      selected: true,
      confidence: gate.confidence,
      note,
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    const pair = splitPair(line);
    if (pair && pair.term && pair.translation) {
      pushCandidate(
        i,
        pair,
        pair.via === 'adjacent' || pair.via === 'column'
          ? 'Reconstructed from a column layout — verify both sides'
          : pair.via === 'three_col'
          ? 'Extracted 3-part (word · spelling · translation)'
          : undefined
      );
      continue;
    }

    const next = i + 1 < lines.length ? lines[i + 1].trim() : '';
    const third = i + 2 < lines.length ? lines[i + 2].trim() : '';

    // 3-line stacked rescue: term / [pronunciation] / translation.
    if (next && third) {
      const triple = pairThreeStackedLines(line, next, third);
      if (triple) {
        pushCandidate(i, triple, 'Paired 3-column (word · spelling · translation)');
        i += 2;
        continue;
      }
    }

    // Adjacent-line rescue: line i (no separator) + line i+1 (no separator).
    if (next) {
      const nextPair = splitPair(next);
      const adjacent = pairAdjacentLines(line, next);
      if (adjacent && !nextPair) {
        pushCandidate(i, adjacent, 'Paired from adjacent OCR lines — verify both sides');
        i += 1; // consume the second line
        continue;
      }
    }

    if (isLikelyHeaderOrNoise(line)) {
      const bare = line.replace(/[^a-zа-яёәөүұқғңһі ]/gi, '').trim();
      if (!firstHeader && bare.length >= 3 && bare.length <= 40) {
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

const IPA_TOKEN_RE = /(\/[^/\n]{1,80}\/|\[[^\]\n]{1,80}\])/;

/**
 * Separates Cyrillic phonetic pronunciation (saved to deck cards) from IPA
 * transcription (shown only in Smart Review).
 */
export function normalizePronunciationFields(
  rawPronunciation: unknown,
  rawPronunciationIpa: unknown
): { pronunciation?: string; pronunciationIpa?: string } {
  const rawPron =
    typeof rawPronunciation === 'string' ? rawPronunciation.trim() : '';
  let pronunciationIpa =
    typeof rawPronunciationIpa === 'string' && rawPronunciationIpa.trim()
      ? rawPronunciationIpa.trim()
      : undefined;

  if (!rawPron) {
    return { pronunciation: undefined, pronunciationIpa };
  }

  const ipaMatch = rawPron.match(IPA_TOKEN_RE);
  if (ipaMatch && !CYRILLIC_RE.test(ipaMatch[1])) {
    if (!pronunciationIpa) {
      pronunciationIpa = ipaMatch[1].trim();
    }
    const remainder = rawPron
      .replace(ipaMatch[1], '')
      .replace(/^[\s()\[\]·•\-—–,;:/|]+|[\s()\[\]·•\-—–,;:/|]+$/g, '')
      .trim();

    if (remainder && CYRILLIC_RE.test(remainder)) {
      return { pronunciation: remainder, pronunciationIpa };
    }
    // Pure IPA without Cyrillic stays in pronunciationIpa only so IPA never leaks into saved deck cards.
    return { pronunciation: undefined, pronunciationIpa };
  }

  if (!CYRILLIC_RE.test(rawPron) && LATIN_RE.test(rawPron)) {
    // Non-Cyrillic phonetic/IPA fallback belongs in review-only IPA rather than Cyrillic deck field.
    return {
      pronunciation: undefined,
      pronunciationIpa: pronunciationIpa ?? rawPron,
    };
  }

  return { pronunciation: rawPron, pronunciationIpa };
}

/**
 * Decides whether a failed Gemini model call should fall back to the next
 * model in the chain (e.g. paid/frontier model unavailable on a free-tier key).
 */
export function shouldFallbackGeminiModel(
  status: number,
  errorMessage = ''
): boolean {
  if (status === 401) return false;
  if (/api[_\s-]?key[_\s-]?(not[_\s-]?valid|invalid|expired)/i.test(errorMessage)) {
    return false;
  }
  if (status === 403 || status === 404 || status === 429 || status === 500 || status === 503) {
    return true;
  }
  if (
    status === 400 &&
    /(billing|tier|quota|not supported|not found|permission|unavailable|model)/i.test(
      errorMessage
    )
  ) {
    return true;
  }
  return false;
}

export function extractYouTubeId(rawUrl: string): string | null {
  try {
    const normalized = /^https?:\/\//i.test(rawUrl.trim())
      ? rawUrl.trim()
      : `https://${rawUrl.trim()}`;
    const u = new URL(normalized);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      return u.pathname.split('/').filter(Boolean)[0] || null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com') {
      const v = u.searchParams.get('v');
      if (v) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
        return parts[1] || null;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function detectSourceKindFromUrl(rawUrl: string): 'youtube' | 'url' {
  return extractYouTubeId(rawUrl) ? 'youtube' : 'url';
}

export function detectSourceKindFromFile(
  fileName: string,
  mimeType?: string
): SourceKind {
  const name = fileName.trim().toLowerCase();
  const mime = (mimeType || '').trim().toLowerCase();
  if (name.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (
    name.endsWith('.docx') ||
    mime ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'docx';
  }
  if (mime.startsWith('image/') || /\.(png|jpe?g|webp|heic)$/i.test(name)) {
    return 'photo';
  }
  return 'file';
}

export function resolveCardDefinition(
  card: Pick<Card, 'translation' | 'translationRu' | 'translationKz'>,
  preferredLang: DefinitionLang
): { text: string; activeLang: DefinitionLang; hasAltLangs: boolean } {
  const hasRu = Boolean(card.translationRu && card.translationRu.trim());
  const hasKz = Boolean(card.translationKz && card.translationKz.trim());
  const hasAltLangs = hasRu || hasKz;

  if (preferredLang === 'ru' && hasRu) {
    return { text: card.translationRu!.trim(), activeLang: 'ru', hasAltLangs };
  }
  if (preferredLang === 'kz' && hasKz) {
    return { text: card.translationKz!.trim(), activeLang: 'kz', hasAltLangs };
  }
  return { text: card.translation, activeLang: 'en', hasAltLangs };
}

export function nextDefinitionLang(
  current: DefinitionLang,
  card?: Pick<Card, 'translationRu' | 'translationKz'>
): DefinitionLang {
  const available: DefinitionLang[] = ['en'];
  if (!card || card.translationRu?.trim()) available.push('ru');
  if (!card || card.translationKz?.trim()) available.push('kz');
  const idx = available.indexOf(current);
  return available[(idx + 1) % available.length];
}

export function buildHintFromContext(
  term: string,
  context?: string,
  matchText?: string
): string | null {
  const source = (context || matchText || '').trim();
  if (!source) return null;
  // Mask exact term inside context so the hint doesn't give away the answer when reversed
  const escaped = term.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const masked = escaped
    ? source.replace(new RegExp(escaped, 'gi'), '___')
    : source;
  const words = masked.split(/\s+/).filter(Boolean);
  if (words.length <= 10) return masked;
  return `${words.slice(0, 10).join(' ')}…`;
}
