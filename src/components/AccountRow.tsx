import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Account } from '@/db/schema';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';
import { EmojiTile } from './ui';

export const ACCOUNT_ROW_HEIGHT = 60;

const TYPE_KEY = { card: 'accounts.typeCard', cash: 'accounts.typeCash', deposit: 'accounts.typeDeposit' } as const;

/** Emoji, name, type (and «основной»), the balance; a drag grip for active ones, a chevron for archived. */
export function AccountRow({ account, balance, handle, onPress }: { account: Account; balance: number; handle?: ReactNode; onPress: () => void }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const sub = [t(TYPE_KEY[account.type]), account.main ? t('accounts.mainBadge') : null].filter(Boolean).join(' · ');
  return (
    <View style={s.row}>
      <Tap highlight onPress={onPress} style={[s.rowMain, account.archived && { opacity: 0.55 }]}>
        <EmojiTile emoji={account.icon} size={38} />
        <View style={{ flex: 1 }}>
          <Text style={s.name} numberOfLines={1}>
            {account.name}
          </Text>
          <Text style={s.sub}>{sub}</Text>
        </View>
        <Text style={s.balance}>{formatMoney(balance, { sign: balance < 0 })}</Text>
        {!handle && <Icon name="chevronRight" size={22} color={c.faint} />}
      </Tap>
      {handle}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    row: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
    rowMain: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 14, paddingRight: 4 },
    name: { ...t.body, color: c.text },
    sub: { ...t.footnote, color: c.muted },
    balance: { ...t.body, color: c.text, fontVariant: ['tabular-nums'] },
  }),
);
