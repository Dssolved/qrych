import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { listAccounts } from '@/db/accounts';
import type { Transaction } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { formatMoney } from '@/lib/money';
import { openScreen } from '@/lib/nav';
import { useAmountsHidden } from '@/lib/settings';
import { usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { TxRow, type useRowStyles } from './TxRow';

/**
 * A transfer in a list (wave 11): «Депозит → Наличные», its comment under it, the amount in the text colour — neither
 * red nor green, it is neither spent nor earned. In an account's history (`forAccount`) the amount has that
 * account's sign and colour: money left it or came to it.
 */
export function TransferRow({ tx, s, forAccount }: { tx: Pick<Transaction, 'id' | 'total' | 'note' | 'accountId' | 'toAccountId'>; s: ReturnType<typeof useRowStyles>; forAccount?: number }) {
  const { t } = useTranslation();
  const c = usePalette();
  const hidden = useAmountsHidden();
  const accounts = useDbQuery(listAccounts, ['accounts']);
  const name = (id: number | null) => accounts.find((a) => a.id === id)?.name ?? t('transfer.outside');
  const delta = forAccount == null ? null : tx.toAccountId === forAccount ? tx.total : -tx.total;
  return (
    <TxRow
      s={s}
      onPress={() => openScreen({ pathname: '/transfer', params: { id: String(tx.id) } })}
      tile={
        <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="transfer" size={22} color={c.muted} />
        </View>
      }
      title={t('transfer.row', { from: name(tx.accountId), to: name(tx.toAccountId) })}
      subtitle={tx.note ?? undefined}
      amount={formatMoney(delta ?? tx.total, { sign: delta != null, hidden: hidden && forAccount != null })}
      amountColor={delta == null ? c.text : delta > 0 ? c.income : c.expense}
    />
  );
}
