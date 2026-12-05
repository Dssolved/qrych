import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { accountBalances, pickableAccounts } from '@/db/accounts';
import { useDbQuery } from '@/db/useDbQuery';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';

import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';
import { Tap } from './Tap';
import { Card, EmojiTile } from './ui';

/**
 * The account of an operation (wave 11): the accounts offered for its kind with what is on them, and «Без счёта».
 * A deposit one can't spend from is not offered for an expense.
 */
export function AccountPicker({
  visible,
  kind,
  value,
  title,
  noneLabel,
  onPick,
  onClose,
}: {
  visible: boolean;
  kind: 'expense' | 'income';
  value: number | null;
  /** another title than «Счёт» (a transfer's «Откуда» / «Куда») */
  title?: string;
  /** what no account means here: «Без счёта» in an operation, «Не из счетов» in a transfer */
  noneLabel?: string;
  onPick: (accountId: number | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const list = useDbQuery(() => pickableAccounts(kind, value), ['accounts'], `${kind}:${value}`);
  const balances = useDbQuery(accountBalances, ['accounts', 'transactions']);
  const pick = (id: number | null) => {
    onPick(id);
    onClose();
  };
  return (
    <BottomSheet visible={visible} onClose={onClose} title={<Text style={s.title}>{title ?? t('accounts.pick')}</Text>}>
      <Card style={s.list}>
        {list.map((a, i) => (
          <Tap key={a.id} highlight onPress={() => pick(a.id)} style={[s.row, i > 0 && s.divider]}>
            <EmojiTile emoji={a.icon} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={s.name} numberOfLines={1}>
                {a.name}
              </Text>
              <Text style={s.balance}>{formatMoney(balances.get(a.id) ?? 0)}</Text>
            </View>
            {a.id === value && <Icon name="check" size={22} color={c.text} />}
          </Tap>
        ))}
        <Tap highlight onPress={() => pick(null)} style={[s.row, list.length > 0 && s.divider]}>
          <View style={s.none}>
            <Icon name="close" size={20} color={c.muted} />
          </View>
          <Text style={[s.name, { flex: 1, color: c.muted }]}>{noneLabel ?? t('accounts.none')}</Text>
          {value == null && <Icon name="check" size={22} color={c.text} />}
        </Tap>
      </Card>
    </BottomSheet>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    title: { ...t.headline, color: c.text },
    list: { padding: 0, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 14, paddingVertical: 8 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    name: { ...t.body, color: c.text },
    balance: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
    none: { width: 38, height: 38, borderRadius: 11, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  }),
);
