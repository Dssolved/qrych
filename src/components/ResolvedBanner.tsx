import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { BannerSlot } from '@/components/BannerSlot';
import { Icon } from '@/components/Icon';
import { Tap } from '@/components/Tap';
import { dismissResolved, useResolved } from '@/db/receiptChecks';
import { openScreen } from '@/lib/nav';
import { shortStoreName } from '@/lib/stores';
import { useUndo } from '@/lib/undo';
import { makeStyles, usePalette } from '@/lib/theme';

const SHOWN_MS = 6000;

/**
 * «MAGNUM CASH&CARRY / Чек разобран · 8 позиций»: a receipt OFD gave while the user was elsewhere. Tap opens it,
 * a swipe down sends it away. Waits while «Отменить» is up: the same place at the bottom, and undo cannot wait.
 */
export function ResolvedBanner() {
  const queued = useResolved();
  const undo = useUndo();
  const resolved = undo ? null : queued;
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();

  useEffect(() => {
    if (!resolved) return;
    const timer = setTimeout(dismissResolved, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [resolved]);

  if (!resolved) return null;
  const items = t('resolved.items', { count: resolved.items });
  // a receipt entered by hand: OFD's came, nothing changed yet — the receipt's screen asks to replace or keep
  const second = resolved.ask
    ? `${resolved.store ? `${t('resolved.arrived')} · ` : ''}${items} · ${t('resolved.replaceAsk')}`
    : resolved.store
      ? `${t('resolved.done')} · ${items}`
      : items;

  return (
    <BannerSlot key={resolved.id} onAway={dismissResolved}>
        <Tap
          scaleTo={0.97}
          onPress={() => {
            dismissResolved();
            openScreen(`/transaction/${resolved.id}`);
          }}
          style={s.banner}>
          <Icon name={resolved.ask ? 'qr' : 'check'} size={22} color={resolved.ask ? c.warning : c.income} />
          {/* the store on a line of its own, cut if it must: whether it worked and how many items always show */}
          <View style={s.lines}>
            <Text style={s.text} numberOfLines={1}>
              {resolved.store ? shortStoreName(resolved.store) : resolved.ask ? t('resolved.arrived') : t('resolved.done')}
            </Text>
            <Text style={s.muted} numberOfLines={2}>
              {second}
            </Text>
          </View>
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
    </BannerSlot>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 14,
      borderRadius: 18,
      backgroundColor: c.surfaceAlt,
      // the same shadow on iPhone as «Отменить» has: without it the banner melts into the cards there
      shadowColor: c.shadow,
      shadowOpacity: 0.35,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    lines: { flex: 1, gap: 2 },
    text: { ...t.callout, fontWeight: '600', color: c.text },
    muted: { ...t.footnote, color: c.muted },
  }),
);
