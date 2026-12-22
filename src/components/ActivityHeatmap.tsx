import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { radii, spacing, ThemeColors, typography } from '../theme';
import {
  buildMonthCalendarGrid,
  buildYearCalendarHeatmap,
  HeatmapCell,
} from '../utils/gamification';
import { Strings } from '../utils/i18n';

const CELL_GAP = 4;
const YEAR_CELL_SIZE = 14;
const WEEKDAY_HEADERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'] as const;

type CalendarViewMode = 'year' | 'month';

export function ActivityHeatmap({
  activityByDate,
  theme,
  strings,
  compact = false,
}: {
  activityByDate: Record<string, number>;
  theme: ThemeColors;
  strings: Strings;
  weeks?: number;
  compact?: boolean;
  joinedAt?: string;
}) {
  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const [viewMode, setViewMode] = useState<CalendarViewMode>('year');
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);

  const yearScrollRef = useRef<ScrollView | null>(null);

  const yearData = useMemo(
    () => buildYearCalendarHeatmap(activityByDate, selectedYear, now),
    [activityByDate, selectedYear, now]
  );

  const monthData = useMemo(
    () => buildMonthCalendarGrid(activityByDate, selectedYear, selectedMonth, now),
    [activityByDate, selectedYear, selectedMonth, now]
  );

  const cellSize = compact ? YEAR_CELL_SIZE : 14;
  const colStep = cellSize + CELL_GAP;

  // Auto-scroll the 1-year timeline near today's column when viewing the current year.
  useEffect(() => {
    if (viewMode !== 'year' || selectedYear !== currentYear) return;
    const todayColIdx = yearData.columns.findIndex((col) =>
      col.days.some((d) => d.isToday)
    );
    if (todayColIdx < 0) return;
    const targetX = Math.max(0, (todayColIdx - 10) * colStep);
    const timer = setTimeout(() => {
      yearScrollRef.current?.scrollTo({ x: targetX, animated: false });
    }, 60);
    return () => clearTimeout(timer);
  }, [viewMode, selectedYear, currentYear, yearData.columns, colStep]);

  const levelColor = (level: 0 | 1 | 2 | 3 | 4): string => {
    switch (level) {
      case 1:
        return theme.heat1;
      case 2:
        return theme.heat2;
      case 3:
        return theme.heat3;
      case 4:
        return theme.heat4;
      default:
        return theme.heat0;
    }
  };

  function shiftMonth(delta: number) {
    let nextM = selectedMonth + delta;
    let nextY = selectedYear;
    if (nextM < 0) {
      nextM = 11;
      nextY -= 1;
    } else if (nextM > 11) {
      nextM = 0;
      nextY += 1;
    }
    setSelectedYear(nextY);
    setSelectedMonth(nextM);
    setSelectedCell(null);
  }

  return (
    <View>
      {/* Top toolbar: mode toggle icons on the right, slightly above the stats/legend row */}
      <View style={styles.toolbarRow}>
        <View style={styles.periodRow}>
          {viewMode === 'year' ? (
            <View style={styles.navGroup}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous year"
                hitSlop={8}
                style={styles.navIconBtn}
                onPress={() => {
                  setSelectedYear((y) => y - 1);
                  setSelectedCell(null);
                }}
              >
                <Ionicons name="chevron-back" size={16} color={theme.textMuted} />
              </Pressable>
              <Text style={[styles.periodLabel, { color: theme.text }]}>
                {selectedYear}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next year"
                hitSlop={8}
                disabled={selectedYear >= currentYear}
                style={[
                  styles.navIconBtn,
                  selectedYear >= currentYear && styles.navDisabled,
                ]}
                onPress={() => {
                  setSelectedYear((y) => Math.min(currentYear, y + 1));
                  setSelectedCell(null);
                }}
              >
                <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
              </Pressable>
            </View>
          ) : (
            <View style={styles.navGroup}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Previous month"
                hitSlop={8}
                style={styles.navIconBtn}
                onPress={() => shiftMonth(-1)}
              >
                <Ionicons name="chevron-back" size={16} color={theme.textMuted} />
              </Pressable>
              <Text style={[styles.periodLabel, { color: theme.text }]}>
                {monthData.monthLabel.toUpperCase()} {monthData.year}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Next month"
                hitSlop={8}
                disabled={
                  selectedYear > currentYear ||
                  (selectedYear === currentYear && selectedMonth >= currentMonth)
                }
                style={[
                  styles.navIconBtn,
                  (selectedYear > currentYear ||
                    (selectedYear === currentYear && selectedMonth >= currentMonth)) &&
                    styles.navDisabled,
                ]}
                onPress={() => shiftMonth(1)}
              >
                <Ionicons name="chevron-forward" size={16} color={theme.textMuted} />
              </Pressable>
            </View>
          )}
        </View>

        <View
          style={[
            styles.modeToggleWrap,
            { backgroundColor: theme.surfaceMuted, borderColor: theme.border },
          ]}
        >
          <Pressable
            accessibilityRole="tab"
            accessibilityLabel="Yearly calendar timeline"
            accessibilityState={{ selected: viewMode === 'year' }}
            hitSlop={6}
            style={[
              styles.modeIconBtn,
              viewMode === 'year' && { backgroundColor: theme.accentSoft },
            ]}
            onPress={() => {
              setViewMode('year');
              setSelectedCell(null);
            }}
          >
            <Ionicons
              name="calendar-outline"
              size={16}
              color={viewMode === 'year' ? theme.accentText : theme.textMuted}
            />
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityLabel="Monthly streak calendar"
            accessibilityState={{ selected: viewMode === 'month' }}
            hitSlop={6}
            style={[
              styles.modeIconBtn,
              viewMode === 'month' && { backgroundColor: theme.accentSoft },
            ]}
            onPress={() => {
              setViewMode('month');
              setSelectedCell(null);
            }}
          >
            <Ionicons
              name="today-outline"
              size={16}
              color={viewMode === 'month' ? theme.accentText : theme.textMuted}
            />
          </Pressable>
        </View>
      </View>

      {/* Stats + Legend Row */}
      <View style={styles.headerRow}>
        <Text
          numberOfLines={1}
          style={[styles.caption, styles.headerLeft, { color: theme.textMuted }]}
        >
          {viewMode === 'year'
            ? `${selectedYear} · ${yearData.totalCount} (${yearData.activeDays}d)`
            : `${monthData.monthLabel} · ${monthData.totalCount} (${monthData.activeDays}d)`}
        </Text>
        <View style={styles.legendRow}>
          <Text style={[styles.caption, { color: theme.textMuted }]}>
            {strings.activityLess}
          </Text>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <View
              key={lvl}
              style={[
                styles.legendCell,
                { backgroundColor: levelColor(lvl) },
              ]}
            />
          ))}
          <Text style={[styles.caption, { color: theme.textMuted }]}>
            {strings.activityMore}
          </Text>
        </View>
      </View>

      {viewMode === 'year' ? (
        /* 1-YEAR CONTINUOUS CALENDAR TIMELINE (Jan 1 -> Dec 31, no gaps between months) */
        <ScrollView
          ref={yearScrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.yearScrollContent}
        >
          {yearData.columns.map((col, idx) => {
            const nearbyLabel =
              idx > 0 &&
              (Boolean(yearData.columns[idx - 1]?.monthLabel) ||
                Boolean(yearData.columns[idx - 2]?.monthLabel));
            const showMonth = Boolean(col.monthLabel) && !nearbyLabel;
            return (
              <View
                key={col.colIndex}
                style={[styles.weekCol, { width: cellSize }]}
              >
                {col.days.map((cell) => {
                  const highlighted =
                    selectedCell?.key === cell.key || cell.isToday;
                  return (
                    <Pressable
                      key={cell.key}
                      disabled={cell.isFuture}
                      accessibilityRole="button"
                      accessibilityLabel={`${cell.count} reviews on ${cell.label}`}
                      onPress={() => setSelectedCell(cell)}
                      style={[
                        styles.cellBase,
                        { width: cellSize, height: cellSize },
                        highlighted
                          ? [styles.cellHighlighted, { borderColor: theme.accent }]
                          : null,
                        cell.isFuture ? styles.cellFuture : null,
                        { backgroundColor: levelColor(cell.level) },
                      ]}
                    />
                  );
                })}
                <View style={styles.monthSlot}>
                  {showMonth ? (
                    <Text
                      numberOfLines={1}
                      style={[styles.monthLabel, { color: theme.textMuted }]}
                    >
                      {col.monthLabel}
                    </Text>
                  ) : null}
                </View>
              </View>
            );
          })}
        </ScrollView>
      ) : (
        /* MONTHLY STREAK CALENDAR (Days 1..31 with day numbers) */
        <View style={styles.monthGridWrap}>
          <View style={styles.monthWeekdayRow}>
            {WEEKDAY_HEADERS.map((lbl, idx) => (
              <Text
                key={`${lbl}-${idx}`}
                style={[styles.monthWeekdayText, { color: theme.textMuted }]}
              >
                {lbl}
              </Text>
            ))}
          </View>
          <View style={styles.monthDaysGrid}>
            {Array.from({ length: monthData.leadingBlanks }).map((_, idx) => (
              <View key={`blank-${idx}`} style={styles.monthDaySlot} />
            ))}
            {monthData.days.map((cell) => {
              const highlighted = selectedCell?.key === cell.key || cell.isToday;
              const isDarkFill = cell.level >= 3;
              return (
                <View key={cell.key} style={styles.monthDaySlot}>
                  <Pressable
                    disabled={cell.isFuture}
                    accessibilityRole="button"
                    accessibilityLabel={`${cell.count} reviews on ${cell.label}`}
                    onPress={() => setSelectedCell(cell)}
                    style={[
                      styles.monthDayCell,
                      { backgroundColor: levelColor(cell.level) },
                      highlighted && [
                        styles.cellHighlighted,
                        { borderColor: theme.accent },
                      ],
                      cell.isFuture && styles.cellFuture,
                    ]}
                  >
                    <Text
                      style={[
                        styles.monthDayNum,
                        {
                          color: isDarkFill
                            ? theme.onAccent
                            : cell.level > 0
                            ? theme.text
                            : theme.textMuted,
                        },
                      ]}
                    >
                      {cell.dayNumber}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {selectedCell && (
        <View style={styles.tooltipRow}>
          <Ionicons name="calendar-outline" size={14} color={theme.accentText} />
          <Text style={[styles.tooltipText, { color: theme.text }]}>
            {selectedCell.count} · {selectedCell.label}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  toolbarRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  periodRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  navGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  navIconBtn: {
    minWidth: 28,
    minHeight: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navDisabled: {
    opacity: 0.3,
  },
  periodLabel: {
    ...typography.numeric,
  },
  modeToggleWrap: {
    flexDirection: 'row',
    borderRadius: radii.sm,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  modeIconBtn: {
    width: 32,
    height: 28,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  headerLeft: {
    flexShrink: 1,
  },
  caption: { ...typography.caption },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  legendCell: {
    width: 9,
    height: 9,
    borderRadius: 2,
  },
  yearScrollContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: CELL_GAP,
    paddingBottom: 2,
  },
  weekCol: {
    alignItems: 'flex-start',
    gap: CELL_GAP,
  },
  cellBase: {
    borderRadius: 3,
  },
  cellHighlighted: {
    borderWidth: 1.5,
  },
  cellFuture: {
    opacity: 0.25,
  },
  monthSlot: {
    height: 16,
    width: 34,
    overflow: 'visible',
  },
  monthLabel: {
    ...typography.caption,
    marginTop: 2,
  },
  monthGridWrap: {
    width: '100%',
  },
  monthWeekdayRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  monthWeekdayText: {
    ...typography.caption,
    width: '14.285%',
    textAlign: 'center',
  },
  monthDaysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  monthDaySlot: {
    width: '14.285%',
    padding: 2,
  },
  monthDayCell: {
    height: 32,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthDayNum: {
    ...typography.numeric,
    fontSize: 12,
    lineHeight: 16,
  },
  tooltipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.xs,
  },
  tooltipText: {
    ...typography.numeric,
  },
});
