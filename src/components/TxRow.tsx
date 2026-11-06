import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { makeStyles } from '@/lib/theme';

import { ROW_PADDING } from './listLayout';
import { TagPills } from './TagPills';
import { Tap } from './Tap';

/** Styles of a list row; taken once by the parent (a day card, the entry preview) and passed down, so rows don't each subscribe. */
export const useRowStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: ROW_PADDING, paddingVertical: 8, gap: 12 },
    text: { flex: 1 },
    titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { ...t.body, fontWeight: '500', color: c.text, flexShrink: 1 },
    subRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
    sub: { ...t.footnote, color: c.muted, flexShrink: 1 },
    subRight: { marginLeft: 'auto' },
    amount: { ...t.body, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
  }),
);

/**
 * A transaction as a row of the main list: tile, title with tags, grey subtitle and what goes after it, amount on the right. The
 * list and the manual entry's preview draw the same row. onPressAmount makes the amount its own
 * tap target (the preview: amount → amount step, the rest → category).
 */
export function TxRow({
  s,
  tile,
  title,
  subtitle,
  subtitleRight,
  subtitleColor,
  tags,
  amount,
  amountColor,
  onPress,
  onPressAmount,
}: {
  s: ReturnType<typeof useRowStyles>;
  tile: ReactNode;
  title: string;
  subtitle?: string;
  subtitleRight?: string;
  subtitleColor?: string;
  tags?: string[] | null;
  amount: string;
  amountColor: string;
  onPress?: () => void;
  onPressAmount?: () => void;
}) {
  const amountText = <Text style={[s.amount, { color: amountColor }]}>{amount}</Text>;
  return (
    <Tap onPress={onPress} disabled={!onPress} highlight style={s.row}>
      {tile}
      <View style={s.text}>
        <View style={s.titleRow}>
          <Text style={s.title} numberOfLines={1}>
            {title}
          </Text>
          {!!tags?.length && <TagPills tags={tags} max={2} />}
        </View>
        {(!!subtitle || !!subtitleRight) && (
          <View style={s.subRow}>
            {!!subtitle && (
              <Text style={[s.sub, subtitleColor != null && { color: subtitleColor }]} numberOfLines={1}>
                {subtitle}
              </Text>
            )}
            {!!subtitleRight && (
              <Text style={[s.sub, !!subtitle && s.subRight]} numberOfLines={1}>
                {subtitleRight}
              </Text>
            )}
          </View>
        )}
      </View>
      {onPressAmount ? (
        <Tap onPress={onPressAmount} hitSlop={10} scaleTo={0.95}>
          {amountText}
        </Tap>
      ) : (
        amountText
      )}
    </Tap>
  );
}
