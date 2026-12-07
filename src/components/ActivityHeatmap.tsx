import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radii, spacing, ThemeColors, typography } from '../theme';
import { buildHeatmapMatrix, HeatmapCell } from '../utils/gamification';
import { Strings } from '../utils/i18n';

export function ActivityHeatmap({
  activityByDate,
  theme,
  strings,
  weeks = 12,
  compact = false,
  joinedAt,
}: {
  activityByDate: Record<string, number>;
  theme: ThemeColors;
  strings: Strings;
  weeks?: number;
  compact?: boolean;
  joinedAt?: string;
}) {
  const columns = useMemo(
    () => buildHeatmapMatrix(activityByDate, weeks, new Date(), joinedAt),
    [activityByDate, weeks, joinedAt]
  );
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);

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

  const totalCount = useMemo(
    () =>
      columns.reduce(
        (sum, col) => sum + col.days.reduce((s, d) => s + d.count, 0),
        0
      ),
    [columns]
  );

  return (
    <View>
      <View style={styles.headerRow}>
        <Text style={[styles.caption, { color: theme.textMuted }]}>
          {strings.activity12w} · {totalCount}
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

      <View style={styles.gridWrap}>
        {!compact && (
          <View style={styles.dayAxis}>
            {['mon', '', 'wed', '', 'fri', '', 'sun'].map((lbl, idx) => (
              <Text
                key={idx}
                style={[styles.axisLabel, { color: theme.textMuted }]}
              >
                {lbl}
              </Text>
            ))}
          </View>
        )}

        <View style={styles.columnsRow}>
          {columns.map((col) => (
            <View key={col.weekIndex} style={styles.weekCol}>
              {col.days.map((cell) => (
                <Pressable
                  key={cell.key}
                  accessibilityRole="button"
                  accessibilityLabel={`${cell.count} reviews on ${cell.label}`}
                  onPress={() => setSelectedCell(cell)}
                  style={[
                    compact ? styles.cellCompact : styles.cell,
                    {
                      backgroundColor: levelColor(cell.level),
                      borderColor:
                        selectedCell?.key === cell.key || cell.isToday
                          ? theme.accent
                          : 'transparent',
                      borderWidth:
                        selectedCell?.key === cell.key || cell.isToday ? 1.5 : 0,
                    },
                  ]}
                />
              ))}
              {!compact && (
                <Text
                  numberOfLines={1}
                  style={[styles.monthLabel, { color: theme.textMuted }]}
                >
                  {col.monthLabel ?? ''}
                </Text>
              )}
            </View>
          ))}
        </View>
      </View>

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
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  caption: { ...typography.caption },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendCell: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  gridWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  dayAxis: {
    justifyContent: 'space-between',
    paddingTop: 1,
    gap: 4,
  },
  axisLabel: {
    ...typography.caption,
    height: 15,
    lineHeight: 15,
  },
  columnsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 5,
  },
  weekCol: {
    alignItems: 'center',
    gap: 5,
  },
  cell: {
    width: 15,
    height: 15,
    borderRadius: 4,
  },
  cellCompact: {
    width: 18,
    height: 18,
    borderRadius: 4,
  },
  monthLabel: {
    ...typography.caption,
    marginTop: 2,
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
