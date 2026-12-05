import { AuthUser } from '../types';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(email));
}

/**
 * Deterministic salted hash for local account credentials (works identically
 * across React Native Hermes and Web without external crypto packages).
 */
export function hashPassword(password: string, salt: string): string {
  const input = `${salt}::${password}::flashcard-v1`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((h2 << 6) + (h2 >> 2));
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

export function accountStorageSuffix(email: string): string {
  const clean = normalizeEmail(email);
  return hashPassword(clean, 'acct');
}

export function registerAccountInMemory(
  existingUsers: AuthUser[],
  params: { name: string; email: string; password: string }
): { users: AuthUser[]; user: AuthUser } {
  const name = params.name.trim();
  const email = normalizeEmail(params.email);
  const password = params.password;

  if (!name) {
    throw new Error('Enter your name.');
  }
  if (!isValidEmail(email)) {
    throw new Error('Enter a valid email address.');
  }
  if (password.length < 4) {
    throw new Error('Password must be at least 4 characters.');
  }
  if (existingUsers.some((u) => u.email === email)) {
    throw new Error('An account with this email already exists. Sign in instead.');
  }

  const user: AuthUser = {
    id: accountStorageSuffix(email),
    name,
    email,
    passwordHash: hashPassword(password, email),
    createdAt: new Date().toISOString(),
  };

  return { users: [...existingUsers, user], user };
}

export function authenticateAccountInMemory(
  existingUsers: AuthUser[],
  params: { email: string; password: string }
): AuthUser {
  const email = normalizeEmail(params.email);
  if (!isValidEmail(email)) {
    throw new Error('Enter a valid email address.');
  }
  const found = existingUsers.find((u) => u.email === email);
  if (!found) {
    throw new Error('No account found for this email. Create an account first.');
  }
  if (found.passwordHash !== hashPassword(params.password, email)) {
    throw new Error('Incorrect password. Please try again.');
  }
  return found;
}
