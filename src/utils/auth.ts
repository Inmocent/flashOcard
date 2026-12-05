import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthUser } from '../types';
import {
  accountStorageSuffix,
  authenticateAccountInMemory,
  normalizeEmail,
  registerAccountInMemory,
} from './authCore';

export { accountStorageSuffix };

const AUTH_USERS_KEY = 'flashcard-auth-users-v1';
const ACTIVE_EMAIL_KEY = 'flashcard-auth-active-email-v1';

export async function loadStoredUsers(): Promise<AuthUser[]> {
  try {
    const raw = await AsyncStorage.getItem(AUTH_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuthUser[]) : [];
  } catch {
    return [];
  }
}

export async function loadActiveUser(): Promise<AuthUser | null> {
  try {
    const [activeEmail, users] = await Promise.all([
      AsyncStorage.getItem(ACTIVE_EMAIL_KEY),
      loadStoredUsers(),
    ]);
    if (!activeEmail) return null;
    return users.find((u) => u.email === normalizeEmail(activeEmail)) ?? null;
  } catch {
    return null;
  }
}

export async function registerUser(params: {
  name: string;
  email: string;
  password: string;
}): Promise<AuthUser> {
  const existing = await loadStoredUsers();
  const { users, user } = registerAccountInMemory(existing, params);
  await AsyncStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
  await AsyncStorage.setItem(ACTIVE_EMAIL_KEY, user.email);
  return user;
}

export async function signInUser(params: {
  email: string;
  password: string;
}): Promise<AuthUser> {
  const existing = await loadStoredUsers();
  const user = authenticateAccountInMemory(existing, params);
  await AsyncStorage.setItem(ACTIVE_EMAIL_KEY, user.email);
  return user;
}

export async function signOutUser(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ACTIVE_EMAIL_KEY);
  } catch {
    // ignore
  }
}
