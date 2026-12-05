import { useTranslation } from 'react-i18next';

import { adjustBalance } from '@/db/accounts';
import { deleteTransaction } from '@/db/repo';
import { formatMoney } from '@/lib/money';
import { showUndo } from '@/lib/undo';

import { NumberSheet } from './NumberSheet';

/**
 * «Поправить остаток» (wave 11): the real balance on the keypad, starting from the app's; the difference goes to
 * «Не записано» on this account, with «Отменить» on the banner.
 */
export function AdjustSheet({ visible, accountId, balance, onClose }: { visible: boolean; accountId: number; balance: number; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <NumberSheet
      visible={visible}
      title={t('accounts.balanceAsk')}
      value={balance / 100}
      unit="₸"
      onClose={onClose}
      onSave={(tenge) => {
        const done = adjustBalance(accountId, Math.round(tenge * 100));
        if (done) showUndo(t('accounts.adjusted', { sum: formatMoney(done.diff, { sign: true }) }), () => void deleteTransaction(done.id));
      }}
    />
  );
}
