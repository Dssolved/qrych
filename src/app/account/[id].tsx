import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SectionList, StyleSheet, Text, View } from 'react-native';

import { AdjustSheet } from '@/components/AdjustSheet';
import { DepositCard } from '@/components/DepositCard';
import { ReconcileCard } from '@/components/ReconcileCard';
import { ReceiptTile, GroupTile } from '@/components/ReceiptIcon';
import { showsAsReceipt } from '@/db/schema';
import { TransferRow } from '@/components/TransferRow';
import { TxRow, useRowStyles } from '@/components/TxRow';
import { Button, Card, EmojiTile, IconButton } from '@/components/ui';
import { accountBalances, accountDelta, accountHistory, listAccounts } from '@/db/accounts';
import { accountMismatch, hideMismatch } from '@/db/reconcile';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useLocale } from '@/i18n';
import { formatDate, formatDay, fromLocalIso } from '@/lib/dates';
import { buildSections, type Row } from '@/lib/listSections';
import { formatMoney } from '@/lib/money';
import { openScreen } from '@/lib/nav';
import { useAmountsHidden, useSettings } from '@/lib/settings';
import { makeStyles, usePalette } from '@/lib/theme';

const TYPE_KEY = { card: 'accounts.typeCard', cash: 'accounts.typeCash', deposit: 'accounts.typeDeposit' } as const;

/** One account (wave 11): what is on it, and every operation with it by day; where its typed balance was, a line says so. */
export default function AccountScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const id = Number(idParam);
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const r = useRowStyles();
  const cats = useCategories();
  const hidden = useAmountsHidden();
  const account = useDbQuery(() => listAccounts().find((a) => a.id === id), ['accounts'], id);
  const balance = useDbQuery(() => accountBalances().get(id) ?? 0, ['accounts', 'transactions'], id);
  const history = useDbQuery(() => accountHistory(id), ['transactions', 'items'], id);
  const receiptLabel = t('list.receipt');
  // «Поправить остаток»: from the app's balance, or from the bank's number when the push check found one
  const [adjusting, setAdjusting] = useState<number | null>(null);
  const hiddenChecks = useSettings().reconcileHidden;
  const off = useDbQuery(() => accountMismatch(id), ['accounts', 'transactions', 'bank_notifications'], `${id}:${JSON.stringify(hiddenChecks)}`);
  const sections = useMemo(() => {
    const built = buildSections(history.txs, history.sums, cats, receiptLabel).sections;
    return built.map((d) => ({ day: d.day, data: d.data }));
  }, [history, cats, receiptLabel]);

  // deleted from its settings screen, which closes back to here: nothing to show, so this closes too
  useEffect(() => {
    if (!account && router.canGoBack()) router.back();
  }, [account]);

  if (!account) return null;
  const money = (tiyn: number, sign = false) => formatMoney(tiyn, { hidden, sign });
  // the typed balance stands between the operations after it, which moved it, and those before, which it already holds
  const opening = account.openedAt;
  // newest first, as the list: the newest operation the typed balance already holds
  const firstBefore = history.txs.find((tx) => tx.occurredAt <= opening)?.id;
  const openingText = t('accounts.opening', { sum: money(account.openingBalance), date: formatDate(fromLocalIso(opening), { day: 'numeric', month: 'long' }, loc) });

  const row = (tx: Row) => {
    if (tx.kind === 'transfer') return <TransferRow tx={tx} s={r} forAccount={id} />;
    const delta = accountDelta(tx, id);
    const before = tx.occurredAt <= opening;
    return (
      <TxRow
        s={r}
        onPress={() => openScreen(`/transaction/${tx.id}`)}
        tile={
          tx.source === 'group' ? (
            <GroupTile />
          ) : showsAsReceipt(tx) ? (
            <ReceiptTile colorKey={tx.colorKey} arrived={tx.arrival === 'ask'} />
          ) : (
            <EmojiTile emoji={tx.icon} colorKey={tx.colorKey} />
          )
        }
        title={tx.title}
        subtitle={tx.source === 'adjust' ? [t('accounts.adjustRow'), tx.subtitle].filter(Boolean).join(' · ') : tx.subtitle}
        tags={tx.tags}
        amount={money(delta, true)}
        // before the typed balance an operation is history only: it moved nothing the balance does not hold
        amountColor={before ? c.muted : delta > 0 ? c.income : c.expense}
      />
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: `${account.icon} ${account.name}`,
          headerRight: () => (
            <IconButton icon="edit" color={c.text} label={t('accounts.edit')} onPress={() => openScreen({ pathname: '/accounts/[id]', params: { id: String(id) } })} />
          ),
        }}
      />
      <SectionList
        sections={sections}
        keyExtractor={(tx) => String(tx.id)}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={s.content}
        stickySectionHeadersEnabled={false}
        initialNumToRender={20}
        ListHeaderComponent={
          <>
            <Card style={s.head}>
              <View style={s.headRow}>
                <EmojiTile emoji={account.icon} size={44} />
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>{[t(TYPE_KEY[account.type]), account.main ? t('accounts.mainBadge') : null].filter(Boolean).join(' · ')}</Text>
                  <Text style={[s.balance, balance < 0 && { color: c.expense }]} numberOfLines={1} adjustsFontSizeToFit>
                    {money(balance)}
                  </Text>
                </View>
              </View>
              <Button title={t('accounts.adjust')} icon="edit" onPress={() => setAdjusting(balance)} style={{ marginTop: 12 }} />
            </Card>
            {off && <ReconcileCard m={off} onFix={() => setAdjusting(off.expected)} onHide={() => hideMismatch(off)} style={{ marginBottom: 8 }} />}
            {account.type === 'deposit' && <DepositCard accountId={id} />}
          </>
        }
        renderSectionHeader={({ section }) => <Text style={s.day}>{formatDay(section.day, loc)}</Text>}
        renderItem={({ item, section, index }) => {
          // a day is one card, as on the main screen
          const first = index === 0;
          const last = index === section.data.length - 1;
          return (
            <>
              {item.id === firstBefore && <Opening text={openingText} />}
              <View style={[s.rowWrap, first && s.rowFirst, last && s.rowLast, !first && s.rowDivider]}>{row(item)}</View>
            </>
          );
        }}
        ListFooterComponent={
          // nothing before the typed balance: the line closes the list
          firstBefore == null ? (
            <Opening text={openingText} />
          ) : undefined
        }
        ListEmptyComponent={<Text style={s.empty}>{t('accounts.historyEmpty')}</Text>}
      />
      <AdjustSheet visible={adjusting != null} accountId={id} balance={adjusting ?? balance} onClose={() => setAdjusting(null)} />
    </>
  );
}

function Opening({ text }: { text: string }) {
  const s = useStyles();
  return (
    <View style={s.opening}>
      <View style={s.openingLine} />
      <Text style={s.openingText}>{text}</Text>
      <View style={s.openingLine} />
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, paddingBottom: 48 },
    head: { marginBottom: 8 },
    headRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    label: { ...t.subhead, color: c.muted },
    balance: { ...t.amount, color: c.text, fontVariant: ['tabular-nums'] },
    day: { ...t.subhead, fontWeight: '600', color: c.muted, marginTop: 14, marginBottom: 6 },
    rowWrap: { backgroundColor: c.surface, overflow: 'hidden', paddingVertical: 2 },
    rowFirst: { borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingTop: 4 },
    rowLast: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14, paddingBottom: 4 },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    empty: { ...t.body, color: c.muted, textAlign: 'center', marginTop: 24 },
    opening: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 12 },
    openingLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: c.border },
    openingText: { ...t.footnote, color: c.muted, fontVariant: ['tabular-nums'] },
  }),
);
