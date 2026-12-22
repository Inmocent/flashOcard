export type ThemeColors = {
  mode: 'light' | 'dark';
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  navInactive: string;
  accent: string;
  accentText: string;
  accentSoft: string;
  onAccent: string;
  secondary: string;
  secondarySoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningIcon: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  gold: string;
  goldIcon: string;
  goldSoft: string;
  info: string;
  infoSoft: string;
  heat0: string;
  heat1: string;
  heat2: string;
  heat3: string;
  heat4: string;
  overlay: string;
};

/**
 * Serika-inspired warm ivory Light Theme paired with deep charcoal ink and
 * amber-gold CTA accents for comfortable daytime study (>4.5:1 AA text).
 */
export const lightThemeColors: ThemeColors = {
  mode: 'light',
  background: '#F2F1EC',
  surface: '#FFFFFF',
  surfaceMuted: '#E7E5DC',
  border: '#D9D6CA',
  text: '#262729',
  textMuted: '#5B5C60',
  navInactive: '#616266',
  accent: '#E2B714',
  accentText: '#8A6900',
  accentSoft: '#FBF3D0',
  onAccent: '#1D1E20',
  secondary: '#4B63B8',
  secondarySoft: '#EAEFFD',
  success: '#1E824C',
  successSoft: '#E6F6EC',
  warning: '#B45309',
  warningIcon: '#D97706',
  warningSoft: '#FCEFE1',
  danger: '#C53030',
  dangerSoft: '#FBEAED',
  gold: '#8A6900',
  goldIcon: '#C99B00',
  goldSoft: '#FBF3D0',
  info: '#3B5998',
  infoSoft: '#E9EEF8',
  heat0: '#E7E5DC',
  heat1: '#F4DF89',
  heat2: '#ECCB4D',
  heat3: '#E2B714',
  heat4: '#B58E05',
  overlay: 'rgba(26, 27, 29, 0.56)',
};

/**
 * Monkeytype-inspired Charcoal Dark Theme:
 * #323437 canvas, #2C2E31 recessed panels, #D1D0C5 warm copy, #E2B714 gold accent,
 * #CA4754 muted crimson errors, and #4ADE80 mint mastery indicators.
 */
export const darkThemeColors: ThemeColors = {
  mode: 'dark',
  background: '#323437',
  surface: '#2C2E31',
  surfaceMuted: '#242629',
  border: '#3F4145',
  text: '#D1D0C5',
  textMuted: '#9B9DA3',
  navInactive: '#8F9197',
  accent: '#E2B714',
  accentText: '#E2B714',
  accentSoft: '#3D3723',
  onAccent: '#1F2022',
  secondary: '#7B93EB',
  secondarySoft: '#293047',
  success: '#4ADE80',
  successSoft: '#1D3326',
  warning: '#F59E0B',
  warningIcon: '#FBBF24',
  warningSoft: '#3A2E1A',
  danger: '#E05A66',
  dangerSoft: '#3B2226',
  gold: '#E2B714',
  goldIcon: '#E2B714',
  goldSoft: '#3D3723',
  info: '#7B93EB',
  infoSoft: '#293047',
  heat0: '#242629',
  heat1: '#594C1E',
  heat2: '#877122',
  heat3: '#B5951B',
  heat4: '#E2B714',
  overlay: 'rgba(14, 15, 17, 0.76)',
};

export function getThemeColors(scheme: 'light' | 'dark' | null | undefined): ThemeColors {
  return scheme === 'dark' ? darkThemeColors : lightThemeColors;
}

export const colors = {
  ink: lightThemeColors.text,
  muted: lightThemeColors.textMuted,
  line: lightThemeColors.border,
  paper: lightThemeColors.background,
  white: lightThemeColors.surface,
  purple: lightThemeColors.accent,
  purpleDark: lightThemeColors.accentText,
  pale: lightThemeColors.accentSoft,
  orange: lightThemeColors.warning,
  orangePale: lightThemeColors.warningSoft,
  gold: lightThemeColors.goldIcon,
  goldPale: lightThemeColors.goldSoft,
  green: lightThemeColors.success,
  greenPale: lightThemeColors.successSoft,
  red: lightThemeColors.danger,
  redPale: lightThemeColors.dangerSoft,
  blue: lightThemeColors.info,
};

export const typography = {
  display: {
    fontFamily: 'Inter_800ExtraBold',
    fontSize: 32,
    lineHeight: 40,
  },
  title: {
    fontFamily: 'Inter_800ExtraBold',
    fontSize: 24,
    lineHeight: 32,
  },
  heading: {
    fontFamily: 'Inter_700Bold',
    fontSize: 20,
    lineHeight: 28,
  },
  body: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 24,
  },
  bodyStrong: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    lineHeight: 24,
  },
  label: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    lineHeight: 20,
  },
  caption: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 16,
  },
  numeric: {
    fontFamily: 'JetBrainsMono_500Medium',
    fontSize: 14,
    lineHeight: 20,
  },
  numericLarge: {
    fontFamily: 'JetBrainsMono_700Bold',
    fontSize: 24,
    lineHeight: 32,
  },
} as const;

export const spacing = {
  xs: 8,
  sm: 16,
  md: 24,
  lg: 32,
  xl: 40,
  xxl: 48,
} as const;

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
} as const;

export const COVER_PRESETS = [
  { id: 'amber', label: 'Amber Dusk', bg: '#3B3420', accent: '#E2B714' },
  { id: 'slate', label: 'Charcoal', bg: '#26282B', accent: '#7B93EB' },
  { id: 'forest', label: 'Pine', bg: '#1E3128', accent: '#4ADE80' },
  { id: 'crimson', label: 'Garnet', bg: '#362126', accent: '#E05A66' },
  { id: 'indigo', label: 'Night Sky', bg: '#21273D', accent: '#8DA4F7' },
] as const;

export const deckColors = [
  '#C99B00',
  '#4B63B8',
  '#177245',
  '#B8323E',
  '#8A5A9E',
];

export const DECK_ICON_PRESETS = [
  'albums-outline',
  'shield-checkmark-outline',
  'terminal-outline',
  'code-slash-outline',
  'book-outline',
  'language-outline',
  'flask-outline',
  'medkit-outline',
  'briefcase-outline',
  'school-outline',
  'globe-outline',
  'rocket-outline',
  'bulb-outline',
  'musical-notes-outline',
  'heart-outline',
  'star-outline',
] as const;

export const LANGUAGES = ['Russian', 'Kazakh', 'English', 'Other'] as const;
