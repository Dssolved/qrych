import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { accountBalances, listAccounts } from '@/db/accounts';
import { useDbQuery } from '@/db/useDbQuery';
import { formatMoney } from '@/lib/money';
import { openScreen } from '@/lib/nav';
import { updateSettings, useAmountsHidden, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';
import { Card, EmojiTile, Segmented } from './ui';

/**
 * How much is where (wave 11, docs/ACCOUNTS.md): everything together on top, then each account with what is on it;
 * a tap opens its history. The same screen as a tab and as a screen from the main one (QRych Dev picks which).
 * Amounts hide with the month summary's switch.
 */
export function AccountsOverview({ title }: { title?: boolean }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const hidden = useAmountsHidden();
  const place = useSettings().devAccountsPlace;
  const list = useDbQuery(listAccounts, ['accounts']);
  const balances = useDbQuery(accountBalances, ['accounts', 'transactions']);
  const balanceOf = (id: number) => balances.get(id) ?? 0;
  // an archived account still holding money is still money: shown, dimmed, until it is empty
  const shown = list.filter((a) => !a.archived || balanceOf(a.id) !== 0);
  const total = list.reduce((sum, a) => sum + balanceOf(a.id), 0);
  const money = (tiyn: number) => formatMoney(tiyn, { hidden, sign: false });

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      {title && <Text style={s.title}>{t('accounts.title')}</Text>}
      {__DEV__ && (
        <Segmented<'tab' | 'home'>
          value={place}
          onChange={(devAccountsPlace) => updateSettings({ devAccountsPlace })}
          options={[
            { value: 'tab', label: t('accounts.devTab') },
            { value: 'home', label: t('accounts.devHome') },
          ]}
        />
      )}

      <Card style={s.totalCard}>
        <Text style={s.label}>{t('accounts.total')}</Text>
        <Text style={s.total} numberOfLines={1} adjustsFontSizeToFit>
          {money(total)}
        </Text>
      </Card>

      {shown.length > 0 && (
        <Card style={s.list}>
          {shown.map((a, i) => (
            <Tap
              key={a.id}
              highlight
              onPress={() => openScreen({ pathname: '/account/[id]', params: { id: String(a.id) } })}
              style={[s.row, i > 0 && s.divider, a.archived && { opacity: 0.55 }]}>
              <EmojiTile emoji={a.icon} size={40} />
              <Text style={s.name} numberOfLines={1}>
                {a.name}
              </Text>
              <Text style={[s.balance, balanceOf(a.id) < 0 && { color: c.expense }]}>{money(balanceOf(a.id))}</Text>
              <Icon name="chevronRight" size={22} color={c.faint} />
            </Tap>
          ))}
        </Card>
      )}

      <Tap highlight onPress={() => openScreen('/accounts')} style={s.manage}>
        <Icon name="settings" size={18} color={c.muted} />
        <Text style={s.manageText}>{t('accounts.manage')}</Text>
      </Tap>
      <View style={{ height: 24 }} />
    </ScrollView>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12 },
    title: { ...t.largeTitle, color: c.text, marginBottom: 4 },
    totalCard: { gap: 2 },
    label: { ...t.subhead, color: c.muted },
    total: { ...t.amount, color: c.text, fontVariant: ['tabular-nums'] },
    list: { padding: 0, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingRight: 8, paddingVertical: 10 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    name: { ...t.body, color: c.text, flex: 1 },
    balance: { ...t.body, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    manage: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10 },
    manageText: { ...t.subhead, color: c.muted },
  }),
);
