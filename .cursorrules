# FLashCard — Agent Rules

Mandatory UI/UX and code standards for this project. They apply to every screen, component, and style you write.
This file is mirrored byte-for-byte to `.cursorrules`: edit it here, then run `cp AGENTS.md .cursorrules`.

## Project snapshot

- **Stack:** Expo SDK 54 (managed workflow, no native `android/`/`ios/` folders), React Native 0.81, React 19, TypeScript `strict`.
- **Navigation:** none installed. `App.tsx` owns app state and switches screens through `screen` / `tab` state.
- **Layout:** `App.tsx` (Home "Decks" tab, "Play" tab, bottom nav, new-deck sheet) · `src/screens/` — `StudyScreens` (Flashcards + Quiz), `MatchScreen`, `DeckAndManualScreens`, `ImportReportScreen`, `QuestsAndLeagueScreen`, `SettingsScreen` · `src/components/GroupModals.tsx` · `src/utils/` (pure logic: `gamification`, `deckShare`, `reportParser`, `sound`) · `src/storage.ts` · `src/types.ts` · `src/theme.ts`.
- **Commands:** `npm run typecheck` and `npm test` — run both after every change and report the result honestly.

## Styling approach (locked)

- Structured `StyleSheet.create` with **centralized design tokens in `src/theme.ts`**. This is the established approach: do **not** introduce NativeWind/Tailwind, styled-components, or any other styling library.
- Every color, font, spacing, and radius comes from a `src/theme.ts` token. No new hex values, font sizes, or spacing literals inside screens. If a token is missing, add it to `theme.ts` first.
- Token groups: `colors` (semantic, light + dark pairs), `typography` (Inter / JetBrains Mono scale), `spacing` (8-grid), `radii`.

## 1. Typography

- **Inter** (`@expo-google-fonts/inter`) for all primary copy: headings, body, buttons, labels.
- **JetBrains Mono** (`@expo-google-fonts/jetbrains-mono`) for card counters, statistics (XP, streak, mastery %, scores), and timers.
- Both load through `expo-font` (`useFonts`), once at the root in `App.tsx`. Hold the first render until fonts are loaded instead of flashing the system font.
- Reference loaded faces by name through `typography` tokens (e.g. `Inter_400Regular`, `Inter_600SemiBold`, `Inter_800ExtraBold`, `JetBrainsMono_500Medium`). `fontWeight` on its own does not switch faces of a custom font.
- Import only the weights in use — every weight is a bundled font file. No other font families, and no system font for visible UI text.

Default type scale (dp; define once in `theme.ts`):

| Role           | Font          | Size / line-height | Weight |
| -------------- | ------------- | ------------------ | ------ |
| Display        | Inter         | 32 / 40            | 800    |
| Title          | Inter         | 24 / 32            | 800    |
| Heading        | Inter         | 20 / 28            | 700    |
| Body           | Inter         | 16 / 24            | 400    |
| Body strong    | Inter         | 16 / 24            | 600    |
| Label          | Inter         | 14 / 20            | 600    |
| Caption        | Inter         | 12 / 16            | 500    |
| Numeric        | JetBrains Mono | 14 / 20           | 500    |
| Numeric large  | JetBrains Mono | 24 / 32           | 700    |

- Nothing below 12. Body line-height is at least 1.4× the size. Never disable font scaling (`allowFontScaling={false}`) to make a layout fit.

## 2. Icons

- **Only** `@expo/vector-icons`. The default set is `Ionicons` (already used across the whole app). Use `MaterialIcons` / `MaterialCommunityIcons` only when Ionicons lacks a glyph, and never mix icon sets inside one component.
- Never hand-write or generate custom SVG icons. Never add `react-native-svg` for icons, icon fonts, Lottie, or downloaded image assets for UI icons.
- No emoji as icons in UI chrome or labels — they render differently per platform. Replace them with vector icons when a screen is redesigned.
- Sizes: 16 / 20 / 24 / 32. Color always from theme tokens. Icon-only buttons get an `accessibilityLabel`; decorative icons are hidden from assistive tech.

## 3. Color — 60-30-10 rule

- **60% neutral background:** one clean base surface per mode (`background`). No muddy or multi-color gradient backgrounds. Layers are separated by surface color, a subtle border, or light elevation — not by gradients.
- **30% cards and containers:** `surface` tokens with a 1dp subtle `border` token or light elevation (`elevation` 1–2 on Android, a soft low-opacity shadow on iOS).
- **10% single accent:** `colors.purple` (`#6757D9`), the app's existing primary, plus one dark-mode variant. Reserved for the primary CTA on a screen, active/selected states, focus rings, and progress indicators. Never for large surfaces or long text.
- Semantic colors carry meaning and are not accents: `success` (correct), `danger` (incorrect / "Again"), `warning` (streak / attention). Status is never conveyed by color alone — pair it with an icon or text.
- `deckColors` are identity tints for deck badges only — never for text or CTAs.
- **Light and dark are both mandatory.** Define every color token as a light + dark pair in `theme.ts` and resolve it with `useColorScheme()`. Keep `userInterfaceStyle: "automatic"` in `app.json` and let `<StatusBar style="auto" />` follow the scheme.
- **Contrast (WCAG AA):** text is at least 4.5:1 against its surface in both modes; large text and essential UI at least 3:1; flashcard text at least 7:1.

## 4. Spacing grid and mobile ergonomics

- **Strict 8dp grid.** Spacing, padding, margins, and gaps are multiples of 8 — `8, 16, 24, 32, 40, 48…` — expressed through `spacing` tokens. Screen edge padding is 16 on phones.
- **Safe areas are mandatory.** Use `react-native-safe-area-context`: one `SafeAreaProvider` at the root and `useSafeAreaInsets()` for top, bottom, left, and right padding. The core React Native `SafeAreaView` applies insets on iOS only (it is a plain `View` on Android, where SDK 54 runs edge-to-edge) and is never the sole mechanism. Absolutely positioned bottom bars, sheets, and modals must add the bottom inset themselves.
- **Touch targets of at least 48 × 48 dp** for every `Pressable`, `Touchable*`, `TextInput`, and icon button. A smaller visual is padded with `minWidth` / `minHeight: 48` plus centering, or `hitSlop`. Keep at least 8 between adjacent targets.
- **Reading text:** constrain line length (`maxWidth` of 320–360 on tablets and web), left-align multi-line body copy, and keep flashcard text in a centered column no wider than 320.
- **Keyboard:** screens with inputs keep the focused field and its primary button visible (`KeyboardAvoidingView`, or a scrolling container with `keyboardShouldPersistTaps="handled"`).
- **Accessibility baseline:** `accessibilityRole` / `accessibilityLabel` on icon-only controls and non-text pills.

## 5. Learning UX patterns (Quizlet-style)

- **Large flashcards.** The card fills roughly two thirds of the screen height, with term and translation in Inter at 28 or larger, constrained width, and at least 7:1 contrast.
- **3D flip with `react-native-reanimated`.** `perspective: 1000` on the container, separate front and back faces with `backfaceVisibility: 'hidden'`, and `rotateY` from 0 to 180 driven by `useSharedValue` + `useAnimatedStyle` with `withSpring` / `withTiming` (about 400 ms). Tap the card to flip. Respect `useReducedMotion()`.
- **Tactile feedback with `expo-haptics`.** Light impact on flip, success notification on a correct answer, warning (or medium impact) on an incorrect one, selection impact for chips and segments. Fire-and-forget — never awaited on the render path.
- **Instant answer feedback.** The chosen option recolors within 100 ms to `success` / `danger` together with a check/close icon and text; lock input for about 500 ms, then advance.
- **Session progress bar.** Every study mode (Flashcards, Quiz, Match) shows a persistent top progress bar in the accent color plus an `n / total` counter in JetBrains Mono, animated with Reanimated instead of jumping.
- **End of session:** a summary with score, accuracy, XP earned, and time, with the numbers in JetBrains Mono.

## 6. Animation and code conventions

- `react-native-reanimated` for all animation. Do not add Lottie, Moti, `react-native-animatable`, or similar unless explicitly requested. Never mix RN's built-in `Animated` with Reanimated in one component; migrate the existing `Animated` usage in `MatchScreen.tsx` when that screen is redesigned.
- `babel-preset-expo` 54 adds the Reanimated/Worklets Babel plugin automatically once the package is installed — no hand-written `babel.config.js` for it.
- Hoist static styles. No style objects or arrays allocated per item inside lists.
- TypeScript `strict`: no `any`, no `@ts-ignore`. Keep scheduling and gamification logic in `src/utils/` (pure, unit-tested) and out of screens.
- Add packages only with `npx expo install <pkg>` (SDK-matched versions). Approved for UI: `@expo-google-fonts/inter`, `@expo-google-fonts/jetbrains-mono`, `expo-font`, `expo-haptics`, `react-native-reanimated` (with `react-native-worklets`), `react-native-safe-area-context`, `@expo/vector-icons`. Ask before adding any other styling, animation, navigation, or icon package.

## 7. Redesign workflow

1. When the `juice` MCP server is available, generate the layout reference first (`create_generation` → `wait_for_generation` → `get_generation_html`), briefing it with these standards.
2. Implement in React Native, one screen per pass. The Juice output is a **layout reference only**: map it onto `src/theme.ts` tokens and the patterns above, and never port its HTML, CSS, colors, or fonts literally.
3. Keep the existing screen props and `App.tsx` handler contracts intact unless asked otherwise. Run `npm run typecheck` and `npm test`.

## Known gaps to close while redesigning (remove each line once done)

As of 2026-12-05 the code predates these standards. Apply them to every screen you create or redesign; do not mass-refactor screens you were not asked to touch.

- [ ] Install `@expo-google-fonts/inter`, `@expo-google-fonts/jetbrains-mono`, `expo-haptics`, `react-native-reanimated`, and `react-native-safe-area-context` (none are installed yet).
- [ ] Add `typography` / `spacing` / `radii` tokens and light + dark color pairs to `src/theme.ts`; switch `app.json` to `userInterfaceStyle: "automatic"` and `StatusBar` to `style="auto"` (currently light-only).
- [ ] Replace the core-`SafeAreaView`-only layouts with `SafeAreaProvider` + `useSafeAreaInsets` (6 files).
- [ ] Fix tokens that fail AA: `muted` text (4.26:1 on white), inactive nav label (2.52:1), status orange and green on white (2.35:1 / 3.33:1).
- [ ] Normalize off-grid spacing and sub-48 touch targets; replace emoji used as icons.
- [ ] Flashcards: add the 3D flip, haptics, and animated progress bar (currently a plain state swap with no animation).
