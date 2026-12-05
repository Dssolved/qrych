import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { bindDeposit, depositToBind, type Mismatch, refuseDeposit } from '@/db/reconcile';
import { useDbQuery } from '@/db/useDbQuery';
import { useLocale } from '@/i18n';
import { formatDateTime } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { useAmountsHidden, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';
import { Button, Card } from './ui';

/**
 * An account that does not agree with what Kaspi's push said (wave 11, step 8): quiet, as the Inbox card — not an
 * alarm. On the accounts screen a tap opens the account; on the account's screen it has «Поправить остаток» with
 * the bank's number ready and «Скрыть».
 */
export function ReconcileCard({
  m,
  onPress,
  onFix,
  onHide,
  style,
}: {
  m: Mismatch;
  onPress?: () => void;
  onFix?: () => void;
  onHide?: () => void;
  style?: ViewStyle;
}) {
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const hidden = useAmountsHidden();
  const money = (tiyn: number) => formatMoney(tiyn, { hidden });
  const body = (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={s.title}>{t('reconcile.title', { name: m.name })}</Text>
      <Text style={s.body}>{t('reconcile.body', { bank: money(m.bank), ours: money(m.ours), date: formatDateTime(m.at, loc) })}</Text>
    </View>
  );
  return (
    <Card style={{ ...s.card, ...style }}>
      {onPress ? (
        <Tap onPress={onPress} style={s.row}>
          {body}
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
      ) : (
        body
      )}
      {(onFix || onHide) && (
        <View style={s.buttons}>
          {onFix && <Button title={t('reconcile.fix')} icon="edit" onPress={onFix} style={{ flex: 1 }} />}
          {onHide && <Button title={t('reconcile.hide')} onPress={onHide} style={{ flex: 1 }} />}
        </View>
      )}
    </Card>
  );
}

/** Interest came to a deposit number no account has: which deposit is it? Or «Не мой». */
export function DepositAskCard() {
  const { t } = useTranslation();
  const s = useStyles();
  const refused = useSettings().depositNotMine;
  const ask = useDbQuery(depositToBind, ['accounts', 'bank_notifications'], refused.join());
  if (!ask) return null;
  return (
    <Card style={s.card}>
      <Text style={s.title}>{t('reconcile.whose', { number: ask.number })}</Text>
      <View style={s.buttons}>
        {ask.candidates.map((a) => (
          <Button key={a.id} title={`${a.icon} ${a.name}`} onPress={() => bindDeposit(a.id, ask.number)} style={{ flexGrow: 1 }} />
        ))}
        <Button title={t('reconcile.notMine')} onPress={() => refuseDeposit(ask.number)} style={{ flexGrow: 1 }} />
      </View>
    </Card>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    card: { gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    title: { ...t.headline, color: c.text },
    body: { ...t.subhead, color: c.muted, fontVariant: ['tabular-nums'] },
    buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  }),
);
