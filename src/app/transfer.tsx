import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';

import { AccountPicker } from '@/components/AccountPicker';
import { CalendarSheet } from '@/components/CalendarSheet';
import { Icon } from '@/components/Icon';
import { KeyboardHideButton } from '@/components/KeyboardHideButton';
import { KeyboardScrollView } from '@/components/KeyboardScrollView';
import { NumberSheet } from '@/components/NumberSheet';
import { Tap } from '@/components/Tap';
import { Button, Card, EmojiTile, IconButton } from '@/components/ui';
import { defaultAccountId, listAccounts, saveTransfer, type TransferInput, transferReady } from '@/db/accounts';
import { deleteTransaction, getTransaction } from '@/db/repo';
import { useDbQuery } from '@/db/useDbQuery';
import { useLocale } from '@/i18n';
import { formatDay, fromLocalIso, toLocalIso, withDay } from '@/lib/dates';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';
import { showUndo } from '@/lib/undo';

type Params = {
  /** an existing transfer to edit */
  id?: string;
  /** «Свой перевод» in the Inbox: the push it comes from, its amount (tiyn) and time */
  push?: string;
  amount?: string;
  at?: string;
};

/**
 * A transfer between one's own accounts (wave 11, docs/ACCOUNTS.md): from where, to where, how much, when. Neither
 * spent nor earned — only balances move. One side may be «не из счетов» (a bank or a wallet the app does not keep).
 */
export default function TransferScreen() {
  const params = useLocalSearchParams<Params>();
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const id = params.id ? Number(params.id) : undefined;
  const pushId = params.push ? Number(params.push) : undefined;

  const [initial] = useState<TransferInput>(() => {
    const tx = id ? getTransaction(id) : undefined;
    if (tx) return { from: tx.accountId, to: tx.toAccountId, amount: tx.total, occurredAt: tx.occurredAt, note: tx.note };
    // from a push: money that came to Kaspi from outside the accounts; else from the main account
    if (pushId != null) return { from: null, to: defaultAccountId('income'), amount: Number(params.amount ?? 0), occurredAt: params.at ?? toLocalIso(new Date()), note: null };
    // from the main account to the next one there is (people move between their own two or three)
    const from = defaultAccountId('expense');
    const to = listAccounts().find((a) => !a.archived && a.id !== from)?.id ?? null;
    return { from, to, amount: 0, occurredAt: toLocalIso(new Date()), note: null };
  });
  const [input, setInput] = useState(initial);
  const set = (patch: Partial<TransferInput>) => setInput((v) => ({ ...v, ...patch }));
  const [asking, setAsking] = useState<'from' | 'to' | 'amount' | 'date' | null>(null);
  const ask = (what: typeof asking) => {
    Keyboard.dismiss();
    setAsking(what);
  };
  const accounts = useDbQuery(listAccounts, ['accounts']);
  const nameOf = (accountId: number | null) => {
    const a = accounts.find((x) => x.id === accountId);
    return a ? { icon: a.icon, name: a.name } : null;
  };

  const ready = transferReady(input);
  const saved = useRef(false);
  const save = () => {
    if (!ready || saved.current) return;
    saved.current = true;
    saveTransfer(input, id, pushId);
    router.back();
  };
  const remove = () => {
    router.back();
    showUndo(t('transfer.deleted'), deleteTransaction(id!));
  };

  const side = (which: 'from' | 'to') => {
    const value = input[which];
    const a = nameOf(value);
    return (
      <Tap highlight onPress={() => ask(which)} style={[s.row, which === 'to' && s.divider]}>
        {a ? <EmojiTile emoji={a.icon} size={40} /> : <View style={s.noneTile}><Icon name="close" size={20} color={c.muted} /></View>}
        <View style={{ flex: 1 }}>
          <Text style={s.label}>{t(which === 'from' ? 'transfer.from' : 'transfer.to')}</Text>
          <Text style={[s.value, !a && { color: c.muted }]} numberOfLines={1}>
            {a?.name ?? t('transfer.outside')}
          </Text>
        </View>
        <Icon name="chevronRight" size={22} color={c.faint} />
      </Tap>
    );
  };

  return (
    <>
      <Stack.Screen
        options={{
          title: t(pushId != null ? 'transfer.own' : 'transfer.title'),
          headerRight: id ? () => <IconButton icon="trash" color={c.danger} onPress={remove} label={t('common.delete')} /> : undefined,
        }}
      />
      <KeyboardScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Tap highlight onPress={() => ask('amount')} style={s.amountBox}>
          <Text style={[s.amount, input.amount === 0 && { color: c.faint }]} numberOfLines={1} adjustsFontSizeToFit>
            {formatMoney(input.amount)}
          </Text>
        </Tap>

        <Card style={s.list}>
          {side('from')}
          {/* the other way round: a tap swaps where from and where to */}
          <Tap onPress={() => set({ from: input.to, to: input.from })} hitSlop={8} style={s.arrow} accessibilityLabel={t('transfer.swap')}>
            <Icon name="sort" size={18} color={c.text} />
          </Tap>
          {side('to')}
        </Card>

        <Card style={s.list}>
          <Tap highlight onPress={() => ask('date')} style={s.row}>
            <Icon name="calendar" size={20} color={c.muted} />
            <Text style={[s.value, { flex: 1 }]}>{formatDay(input.occurredAt, loc)}</Text>
            <Icon name="chevronRight" size={22} color={c.faint} />
          </Tap>
          <View style={[s.row, s.divider]}>
            <Icon name="note" size={20} color={c.muted} />
            <TextInput
              value={input.note ?? ''}
              onChangeText={(note) => set({ note })}
              placeholder={t('add.notePlaceholder')}
              placeholderTextColor={c.faint}
              style={s.input}
              returnKeyType="done"
            />
          </View>
        </Card>

        <Text style={s.hint}>{t('transfer.hint')}</Text>
        <Button title={t('common.save')} variant="primary" disabled={!ready} onPress={save} />
      </KeyboardScrollView>

      <AccountPicker
        visible={asking === 'from'}
        kind="expense"
        value={input.from}
        title={t('transfer.from')}
        noneLabel={t('transfer.outside')}
        onPick={(from) => set({ from })}
        onClose={() => setAsking(null)}
      />
      <AccountPicker
        visible={asking === 'to'}
        kind="income"
        value={input.to}
        title={t('transfer.to')}
        noneLabel={t('transfer.outside')}
        onPick={(to) => set({ to })}
        onClose={() => setAsking(null)}
      />
      <NumberSheet
        visible={asking === 'amount'}
        title={t('transfer.amount')}
        value={input.amount ? input.amount / 100 : null}
        unit="₸"
        onSave={(tenge) => set({ amount: Math.round(tenge * 100) })}
        onClose={() => setAsking(null)}
      />
      <CalendarSheet
        visible={asking === 'date'}
        value={fromLocalIso(input.occurredAt)}
        onPick={(day) => {
          set({ occurredAt: withDay(input.occurredAt, day) });
          setAsking(null);
        }}
        onClose={() => setAsking(null)}
      />
      <KeyboardHideButton />
    </>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 48 },
    amountBox: { alignItems: 'center', paddingVertical: 18, borderRadius: 16 },
    amount: { ...t.amount, color: c.text, fontVariant: ['tabular-nums'] },
    list: { padding: 0, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 56, paddingVertical: 8 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    arrow: { position: 'absolute', right: 52, top: '50%', marginTop: -18, width: 36, height: 36, borderRadius: 18, backgroundColor: c.surfaceAlt, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', zIndex: 1 },
    noneTile: { width: 40, height: 40, borderRadius: 12, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
    label: { ...t.footnote, color: c.muted },
    value: { ...t.body, color: c.text },
    input: { ...t.body, color: c.text, flex: 1, paddingVertical: 12 },
    hint: { ...t.footnote, color: c.muted, textAlign: 'center' },
  }),
);
