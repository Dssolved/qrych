import type { ComponentProps, ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { TxSource } from '@/db/schema';
import { useCategories } from '@/hooks/useCategories';
import { makeStyles } from '@/lib/theme';

import { ReceiptTile, GroupTile } from './ReceiptIcon';
import { Tap } from './Tap';
import { EmojiTile } from './ui';

/** One operation in a short list: its tile, name, details and sum; `trailing` for a button or a checkbox. */
export function OperationRow({
  source,
  categoryId,
  name,
  meta,
  amount,
  divider,
  trailing,
  ...tap
}: {
  source: TxSource;
  categoryId: number | null;
  name: string;
  meta?: string;
  amount: string;
  divider?: boolean;
  trailing?: ReactNode;
} & ComponentProps<typeof Tap>) {
  const s = useStyles();
  const cats = useCategories();
  return (
    <Tap highlight scaleTo={1} {...tap} style={[s.row, !trailing && s.rowEnd, divider && s.divider]}>
      {source === 'group' ? (
        <GroupTile size={36} />
      ) : source === 'qr' ? (
        <ReceiptTile colorKey={cats.colorKey(categoryId)} size={36} />
      ) : (
        <EmojiTile emoji={cats.icon(categoryId)} colorKey={cats.colorKey(categoryId)} size={36} />
      )}
      <View style={{ flex: 1 }}>
        <Text style={s.name} numberOfLines={1}>
          {name}
        </Text>
        {!!meta && (
          <Text style={s.meta} numberOfLines={1}>
            {meta}
          </Text>
        )}
      </View>
      <Text style={s.sum}>{amount}</Text>
      {trailing}
    </Tap>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12, paddingRight: 4, paddingVertical: 8, overflow: 'hidden' },
    rowEnd: { paddingRight: 12 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    name: { ...t.callout, fontWeight: '500', color: c.text },
    meta: { ...t.caption, color: c.muted },
    sum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
