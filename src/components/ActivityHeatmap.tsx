import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { spacing, ThemeColors, typography } from '../theme';
import { buildHeatmapMatrix, HeatmapCell } from '../utils/gamification';
import { Strings } from '../utils/i18n';

const CELL_GAP = 4;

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
  const [gridAreaWidth, setGridAreaWidth] = useState(0);
  const [selectedCell, setSelectedCell] = useState<HeatmapCell | null>(null);

  const targetCell = compact ? 16 : 14;
  const { visibleWeeks, cellSize } = useMemo(() => {
    if (gridAreaWidth <= 0) {
      return { visibleWeeks: weeks, cellSize: targetCell };
    }
    const step = targetCell + CELL_GAP;
    const count = Math.max(
      weeks,
      Math.min(52, Math.floor((gridAreaWidth + CELL_GAP) / step))
    );
    const size = Math.max(
      12,
      Math.floor((gridAreaWidth - (count - 1) * CELL_GAP) / count)
    );
    return { visibleWeeks: count, cellSize: size };
  }, [gridAreaWidth, weeks, targetCell]);

  const cellSizeStyle = useMemo(
    () => ({ width: cellSize, height: cellSize }),
    [cellSize]
  );
  const weekColSizeStyle = useMemo(() => ({ width: cellSize }), [cellSize]);

  const columns = useMemo(
    () => buildHeatmapMatrix(activityByDate, visibleWeeks, new Date(), joinedAt),
    [activityByDate, visibleWeeks, joinedAt]
  );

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
        <Text
          numberOfLines={1}
          style={[styles.caption, styles.headerLeft, { color: theme.textMuted }]}
        >
          {strings.activityWeeks(columns.length)} · {totalCount}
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
                style={[
                  styles.axisLabel,
                  {
                    color: theme.textMuted,
                    height: cellSize,
                    lineHeight: cellSize,
                  },
                ]}
              >
                {lbl}
              </Text>
            ))}
          </View>
        )}

        <View
          style={styles.columnsRow}
          onLayout={(e) => {
            const nextWidth = Math.floor(e.nativeEvent.layout.width);
            if (nextWidth > 0 && nextWidth !== gridAreaWidth) {
              setGridAreaWidth(nextWidth);
            }
          }}
        >
          {columns.map((col, idx) => {
            const nearbyLabel =
              idx > 0 &&
              (Boolean(columns[idx - 1]?.monthLabel) ||
                Boolean(columns[idx - 2]?.monthLabel));
            const showMonth = Boolean(col.monthLabel) && !nearbyLabel;
            return (
              <View
                key={col.weekIndex}
                style={[styles.weekCol, weekColSizeStyle]}
              >
                {col.days.map((cell) => {
                  const highlighted =
                    selectedCell?.key === cell.key || cell.isToday;
                  return (
                    <Pressable
                      key={cell.key}
                      accessibilityRole="button"
                      accessibilityLabel={`${cell.count} reviews on ${cell.label}`}
                      onPress={() => setSelectedCell(cell)}
                      style={[
                        styles.cellBase,
                        cellSizeStyle,
                        highlighted
                          ? [styles.cellHighlighted, { borderColor: theme.accent }]
                          : null,
                        { backgroundColor: levelColor(cell.level) },
                      ]}
                    />
                  );
                })}
                {!compact && (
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
                )}
              </View>
            );
          })}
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
  gridWrap: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    width: '100%',
  },
  dayAxis: {
    gap: CELL_GAP,
  },
  axisLabel: {
    ...typography.caption,
  },
  columnsRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: CELL_GAP,
  },
  weekCol: {
    alignItems: 'flex-start',
    gap: CELL_GAP,
  },
  cellBase: {
    borderRadius: 4,
  },
  cellHighlighted: {
    borderWidth: 1.5,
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
