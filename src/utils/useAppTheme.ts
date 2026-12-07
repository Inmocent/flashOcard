import { useColorScheme } from 'react-native';
import { getThemeColors, ThemeColors } from '../theme';
import { ThemePreference } from '../types';

export function useAppTheme(preference: ThemePreference = 'dark'): ThemeColors {
  const systemScheme = useColorScheme();
  if (preference === 'dark') return getThemeColors('dark');
  if (preference === 'light') return getThemeColors('light');
  return getThemeColors(systemScheme);
}
