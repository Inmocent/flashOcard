import { Card, Deck, Language } from '../types';
import { deckColors, LANGUAGES } from '../theme';
import { makeId } from './gamification';

export type SharedDeckPayload = {
  v: 1;
  title: string;
  language: Language;
  color?: string;
  cards: Array<{ term: string; translation: string }>;
};

const PREFIX = 'FC1:';

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  if (typeof globalThis.btoa === 'function') {
    return globalThis.btoa(binary);
  }
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b1 = bytes[i];
    const b2 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b3 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b1 << 16) | (b2 << 8) | b3;
    output += chars[(triplet >> 18) & 63];
    output += chars[(triplet >> 12) & 63];
    output += i + 1 < bytes.length ? chars[(triplet >> 6) & 63] : '=';
    output += i + 2 < bytes.length ? chars[triplet & 63] : '=';
  }
  return output;
}

function base64ToUtf8(b64: string): string {
  let binary = '';
  if (typeof globalThis.atob === 'function') {
    binary = globalThis.atob(b64);
  } else {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const clean = b64.replace(/=+$/, '');
    const bytesList: number[] = [];
    for (let i = 0; i < clean.length; i += 4) {
      const c1 = chars.indexOf(clean[i]);
      const c2 = chars.indexOf(clean[i + 1]);
      const c3 = i + 2 < clean.length ? chars.indexOf(clean[i + 2]) : 0;
      const c4 = i + 3 < clean.length ? chars.indexOf(clean[i + 3]) : 0;
      const triplet = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
      bytesList.push((triplet >> 16) & 255);
      if (i + 2 < clean.length) bytesList.push((triplet >> 8) & 255);
      if (i + 3 < clean.length) bytesList.push(triplet & 255);
    }
    return new TextDecoder().decode(new Uint8Array(bytesList));
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeDeckShareCode(deck: Deck, deckCards: Card[]): string {
  const payload: SharedDeckPayload = {
    v: 1,
    title: deck.title,
    language: deck.language,
    color: deck.color,
    cards: deckCards.map((c) => ({ term: c.term, translation: c.translation })),
  };
  return PREFIX + utf8ToBase64(JSON.stringify(payload));
}

export function decodeDeckShareCode(rawInput: string): SharedDeckPayload {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Paste a deck share code or JSON payload first.');
  }

  let jsonText = trimmed;
  if (trimmed.startsWith(PREFIX)) {
    try {
      jsonText = base64ToUtf8(trimmed.slice(PREFIX.length).trim());
    } catch {
      throw new Error('Invalid share code format. Make sure the full FC1:... code was copied.');
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Could not read deck data. Check that the share code is complete.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid deck data.');
  }

  const record = parsed as Record<string, unknown>;
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  if (!title) {
    throw new Error('Shared deck is missing a title.');
  }

  const rawLang = typeof record.language === 'string' ? record.language : 'Other';
  const language: Language = (LANGUAGES as readonly string[]).includes(rawLang)
    ? (rawLang as Language)
    : 'Other';

  const rawCards = Array.isArray(record.cards) ? record.cards : [];
  const cards = rawCards
    .filter((item): item is { term: string; translation: string } => {
      if (!item || typeof item !== 'object') return false;
      const obj = item as Record<string, unknown>;
      return (
        typeof obj.term === 'string' &&
        obj.term.trim().length > 0 &&
        typeof obj.translation === 'string' &&
        obj.translation.trim().length > 0
      );
    })
    .map((item) => ({
      term: item.term.trim(),
      translation: item.translation.trim(),
    }));

  if (cards.length === 0) {
    throw new Error('Shared deck does not contain any valid cards.');
  }

  return {
    v: 1,
    title,
    language,
    color: typeof record.color === 'string' ? record.color : undefined,
    cards,
  };
}

export function materializeSharedDeck(
  payload: SharedDeckPayload,
  existingDeckCount: number
): { deck: Deck; cards: Card[] } {
  const deckId = makeId();
  const deck: Deck = {
    id: deckId,
    title: payload.title,
    language: payload.language,
    color: payload.color || deckColors[existingDeckCount % deckColors.length],
    createdAt: 'shared',
  };
  const cards: Card[] = payload.cards.map((item) => ({
    id: makeId(),
    deckId,
    term: item.term,
    translation: item.translation,
    dueAt: 0,
    interval: 0,
    streak: 0,
    mastery: 0,
  }));
  return { deck, cards };
}
