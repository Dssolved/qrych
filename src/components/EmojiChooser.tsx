import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { Kind } from '@/db/schema';
import { CATEGORY_EMOJI, isEmoji } from '@/lib/categoryLooks';
import { makeStyles, usePalette } from '@/lib/theme';
import { EMOJI } from '@/lib/typography';

import { Icon } from './Icon';
import { Tap } from './Tap';

/**
 * A category's emoji: the ready ones of its kind in a grid, and «Свой эмодзи» — any one from the keyboard. One
 * chooser for a category's screen, a new subcategory's sheet and the «＋ Новая» form on entry. `own`: the pick came
 * from the field (typing goes on), not a tap on the grid. `onOwn`: «Свой эмодзи» is a button and the caller takes
 * the keyboard itself (the form types it into its emoji square: a field down here would sit under the keyboard).
 */
export function EmojiChooser({
  kind,
  items,
  value,
  onPick,
  onOwn,
}: {
  kind: Kind;
  /** another set than the category's (an account's) */
  items?: string[];
  value?: string | null;
  onPick: (icon: string, own: boolean) => void;
  onOwn?: () => void;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const [own, setOwn] = useState('');
  return (
    <View style={{ gap: 8 }}>
      <Grid
        items={items ?? CATEGORY_EMOJI[kind]}
        columns={8}
        render={(e) => (
          <Tap highlight onPress={() => onPick(e, false)} style={[s.emoji, value === e && s.emojiActive]} accessibilityLabel={e}>
            <Text style={s.emojiText}>{e}</Text>
          </Tap>
        )}
      />
      {onOwn ? (
        <Tap highlight scaleTo={1} onPress={onOwn} accessibilityRole="button" style={[s.own, s.ownButton]}>
          <Icon name="keyboard" size={20} color={c.muted} />
          <Text style={s.ownText}>{t('categories.ownIcon')}</Text>
        </Tap>
      ) : (
        <TextInput
          value={own}
          onChangeText={(v) => {
            // letters and digits are no emoji: the field keeps only what is
            const clean = v.trim().slice(0, 16);
            if (clean && !isEmoji(clean)) return;
            setOwn(v);
            if (clean) onPick(clean, true);
          }}
          placeholder={t('categories.ownIcon')}
          placeholderTextColor={c.faint}
          style={s.own}
        />
      )}
    </View>
  );
}

/** Equal cells sized from the measured width (percent widths with aspectRatio leave gaps on Android). */
export function Grid({ items, columns, cellHeight, render }: { items: string[]; columns: number; cellHeight?: number; render: (item: string) => ReactNode }) {
  const [width, setWidth] = useState(0);
  // a share of the width, not a rounded-down size: the remainder (up to 7 dp) piled up on the right,
  // and the whole grid looked shifted left in its card
  const cell = { width: `${100 / columns}%` as const, height: cellHeight ?? width / columns };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 &&
        items.map((item) => (
          <View key={item} style={[cell, { alignItems: 'center', justifyContent: 'center' }]}>
            {render(item)}
          </View>
        ))}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    emoji: { width: '92%', height: '92%', alignItems: 'center', justifyContent: 'center', borderRadius: 10, overflow: 'hidden' },
    emojiActive: { backgroundColor: c.surfaceAlt },
    emojiText: { fontSize: EMOJI.big },
    own: { ...t.body, color: c.text, backgroundColor: c.surfaceAlt, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
    ownButton: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    ownText: { ...t.body, color: c.faint },
  }),
);
