import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { CARD_BORDER, LIST_INSET, ROW_PADDING } from '@/components/listLayout';
import { Tap } from '@/components/Tap';
import { accountsTotal, listAccounts } from '@/db/accounts';
import { useDbQuery } from '@/db/useDbQuery';
import { formatMoney } from '@/lib/money';
import { openScreen } from '@/lib/nav';
import { useAmountsHidden, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

/**
 * «На счетах · 1 250 000 ₸» on the main screen, under the Inbox card (wave 11): the way to the accounts screen when
 * it is not a tab. Only once there are accounts; the total hides with the month summary.
 */
export function AccountsCard() {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const hidden = useAmountsHidden();
  const place = useSettings().devAccountsPlace;
  const any = useDbQuery(() => listAccounts().some((a) => !a.archived), ['accounts']);
  const total = useDbQuery(accountsTotal, ['accounts', 'transactions']);
  if (place !== 'home' || !any) return null;
  return (
    <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)} style={s.wrap}>
      <Tap highlight onPress={() => openScreen('/account')} accessibilityRole="button" style={s.card}>
        <Icon name="wallet" size={22} color={c.accent} />
        <Text style={s.title}>{t('accounts.homeCard')}</Text>
        <View style={{ flex: 1 }} />
        <Text style={[s.total, total < 0 && { color: c.expense }]}>{formatMoney(total, { hidden })}</Text>
        <Icon name="chevronRight" size={22} color={c.faint} />
      </Tap>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    // the Inbox card's place and shape
    wrap: { marginHorizontal: LIST_INSET, marginTop: 6, borderRadius: 18, overflow: 'hidden' },
    card: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: CARD_BORDER + ROW_PADDING, paddingVertical: 14, backgroundColor: c.surface },
    title: { ...t.callout, fontWeight: '600', color: c.text },
    total: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
