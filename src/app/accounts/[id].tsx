import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Platform, StyleSheet, Text, TextInput, View } from 'react-native';

import { AdjustSheet } from '@/components/AdjustSheet';
import { BottomSheet } from '@/components/BottomSheet';
import { Choice } from '@/components/CategoryLeave';
import { ConfirmSheet, SHEET_CLOSE_MS } from '@/components/ConfirmSheet';
import { EmojiChooser } from '@/components/EmojiChooser';
import { Icon } from '@/components/Icon';
import { KeyboardHideButton } from '@/components/KeyboardHideButton';
import { KeyboardScrollView } from '@/components/KeyboardScrollView';
import { NumberSheet } from '@/components/NumberSheet';
import { Tap } from '@/components/Tap';
import { Button, Card, EmojiTile, Segmented, Toggle } from '@/components/ui';
import {
  accountBalances,
  accountMovements,
  accountOperations,
  createAccount,
  deleteAccount,
  listAccounts,
  setAccountArchived,
  setMainAccount,
  setOpeningBalance,
  updateAccount,
} from '@/db/accounts';
import type { Account, AccountType } from '@/db/schema';
import { setKaspiGold } from '@/db/reconcile';
import { useDbQuery } from '@/db/useDbQuery';
import { toExpression } from '@/lib/calc';
import { ACCOUNT_EMOJI, ACCOUNT_TYPE_EMOJI } from '@/lib/categoryLooks';
import { formatMoney } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';

export default function AccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const list = useDbQuery(listAccounts, ['accounts']);
  const account = id === 'new' ? undefined : list.find((a) => a.id === Number(id));
  // an account deleted from this screen disappears from the list before the screen closes
  if (id !== 'new' && !account) return null;
  return <Editor key={id} account={account} others={list.filter((a) => a.id !== account?.id)} />;
}

/** A new account (nothing saved until «Создать») or an existing one (each change saved at once, as categories). */
function Editor({ account, others }: { account: Account | undefined; others: Account[] }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const id = account?.id ?? null;

  const [name, setName] = useState(account?.name ?? '');
  const [icon, setIcon] = useState(account?.icon ?? ACCOUNT_TYPE_EMOJI.card);
  const [type, setType] = useState<AccountType>(account?.type ?? 'card');
  const [balanceDraft, setBalanceDraft] = useState(0);
  const [rate, setRate] = useState<number | null>(account?.rate ?? null);
  const [spendable, setSpendable] = useState(account?.spendable ?? true);
  const [kaspiNumber, setKaspiNumber] = useState(account?.kaspiNumber ?? '');
  const [kaspiGold, setGold] = useState(account?.kaspiGold ?? false);
  // the first account is main by itself; a later one only if asked
  const firstOne = !others.some((a) => !a.archived);
  const [mainDraft, setMainDraft] = useState(firstOne);
  const [problem, setProblem] = useState<string>();
  const [asking, setAskingState] = useState<'balance' | 'rate' | null>(null);
  // a field left focused takes the keyboard back when the sheet closes
  const setAsking = (value: 'balance' | 'rate' | null) => {
    if (value) Keyboard.dismiss();
    setAskingState(value);
  };
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [moveTo, setMoveTo] = useState<number | null>(null);
  const [pickingTarget, setPickingTarget] = useState(false);
  const [adjusting, setAdjustingState] = useState(false);
  const setAdjusting = (value: boolean) => {
    if (value) Keyboard.dismiss();
    setAdjustingState(value);
  };

  const balance = useDbQuery(() => (id != null ? (accountBalances().get(id) ?? 0) : 0), ['accounts', 'transactions'], id ?? 'new');
  const movements = useDbQuery(() => (id != null ? accountMovements(id) : 0), ['accounts', 'transactions'], id ?? 'new');
  const operations = useDbQuery(() => (id != null ? accountOperations(id) : 0), ['transactions'], id ?? 'new');

  // the name is saved a moment after typing stops, and right away on leaving the screen
  const unsaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const saveName = (value: string) => {
    clearTimeout(timer.current);
    unsaved.current = null;
    if (id != null && value.trim()) updateAccount(id, { name: value });
  };
  const saveNameRef = useRef(saveName);
  useEffect(() => {
    saveNameRef.current = saveName;
  });
  useEffect(
    () => () => {
      if (unsaved.current != null) saveNameRef.current(unsaved.current);
    },
    [],
  );

  const save = (patch: Parameters<typeof updateAccount>[1]) => {
    if (id != null) updateAccount(id, patch);
  };
  const pickType = (next: AccountType) => {
    setType(next);
    // the icon follows the type until someone picks one
    const nextIcon = icon === ACCOUNT_TYPE_EMOJI[type] ? ACCOUNT_TYPE_EMOJI[next] : icon;
    setIcon(nextIcon);
    save({ type: next, icon: nextIcon });
  };

  // a double tap on Create must not add the account twice
  const created = useRef(false);
  const create = () => {
    if (created.current) return;
    if (!name.trim()) return setProblem(t('accounts.needName'));
    created.current = true;
    const deposit = type === 'deposit';
    const newId = createAccount({
      name,
      icon,
      type,
      openingBalance: balanceDraft,
      rate: deposit ? rate : null,
      spendable: deposit ? spendable : true,
      kaspiNumber: deposit ? kaspiNumber : null,
    });
    if (mainDraft && !firstOne) setMainAccount(newId);
    if (type === 'card' && kaspiGold) setKaspiGold(newId, true);
    router.back();
  };

  const remove = () => {
    setDeleteAsk(false);
    setTimeout(() => {
      router.back();
      deleteAccount(id!, moveTo);
    }, SHEET_CLOSE_MS);
  };

  const shownBalance = id != null ? balance : balanceDraft;
  // while nothing moved the balance it is just typed again; after that it is corrected (step 6, «Поправить остаток»)
  const balanceTypable = id == null || movements === 0;
  const isMain = account ? account.main : mainDraft;
  const target = others.find((a) => a.id === moveTo);
  const title = account ? `${icon} ${account.name}` : t('accounts.new');

  return (
    <>
      <Stack.Screen options={{ title }} />
      <KeyboardScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Card style={s.nameCard}>
          <EmojiTile emoji={icon} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={s.label}>{t('accounts.name')}</Text>
            <TextInput
              value={name}
              onChangeText={(v) => {
                setName(v);
                setProblem(undefined);
                unsaved.current = v;
                clearTimeout(timer.current);
                timer.current = setTimeout(() => saveName(v), 500);
              }}
              onEndEditing={(e) => saveName(e.nativeEvent.text)}
              placeholder={t('accounts.namePlaceholder')}
              placeholderTextColor={c.faint}
              style={s.input}
              returnKeyType="done"
            />
          </View>
        </Card>
        {problem && <Text style={s.problem}>{problem}</Text>}

        <Segmented<AccountType>
          value={type}
          onChange={pickType}
          options={[
            { value: 'card', label: t('accounts.typeCard') },
            { value: 'cash', label: t('accounts.typeCash') },
            { value: 'deposit', label: t('accounts.typeDeposit') },
          ]}
        />
        {type === 'cash' && <Text style={s.hint}>{t('accounts.cashHint')}</Text>}

        <Card style={s.list}>
          {/* while nothing went through the account the number is just typed again; after that it is corrected:
              the difference is written to «Не записано» (step 6) */}
          <Tap highlight onPress={() => (balanceTypable ? setAsking('balance') : setAdjusting(true))} style={s.row}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.rowTitle}>{t('accounts.balance')}</Text>
              {!balanceTypable && account && (
                <Text style={s.hint}>{t('accounts.balanceAdjust')}</Text>
              )}
            </View>
            <Text style={s.value}>{formatMoney(shownBalance, { sign: shownBalance < 0 })}</Text>
            <Icon name="chevronRight" size={22} color={c.faint} />
          </Tap>
          {!account?.archived && (
            // one account is main while there are any: it is switched on another one's screen, not off here
            <Tap
              highlight
              disabled={isMain && (!!account || firstOne)}
              onPress={() => (account ? setMainAccount(account.id) : setMainDraft(!mainDraft))}
              style={[s.row, s.divider]}
              accessibilityRole="switch"
              accessibilityState={{ checked: isMain }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.rowTitle}>{t('accounts.main')}</Text>
                <Text style={s.hint}>{t(account?.main && !firstOne ? 'accounts.mainHintOther' : 'accounts.mainHint')}</Text>
              </View>
              <Toggle value={isMain} />
            </Tap>
          )}
        </Card>

        {/* Kaspi Gold's pushes come to this account and check its balance: only Android reads them */}
        {type === 'card' && Platform.OS === 'android' && (
          <Card style={s.list}>
            <Tap
              highlight
              onPress={() => {
                setGold(!kaspiGold);
                if (id != null) setKaspiGold(id, !kaspiGold);
              }}
              style={s.row}
              accessibilityRole="switch"
              accessibilityState={{ checked: kaspiGold }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.rowTitle}>{t('accounts.kaspiGold')}</Text>
                <Text style={s.hint}>{t('accounts.kaspiGoldHint')}</Text>
              </View>
              <Toggle value={kaspiGold} />
            </Tap>
          </Card>
        )}

        {type === 'deposit' && (
          <Card style={s.list}>
            <Tap highlight onPress={() => setAsking('rate')} style={s.row}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.rowTitle}>{t('accounts.rate')}</Text>
                <Text style={s.hint}>{t('accounts.rateHint')}</Text>
              </View>
              <Text style={s.value}>{rate != null ? t('accounts.rateValue', { rate: toExpression(rate / 100) }) : t('accounts.rateNone')}</Text>
              <Icon name="chevronRight" size={22} color={c.faint} />
            </Tap>
            <Tap
              highlight
              onPress={() => {
                setSpendable(!spendable);
                save({ spendable: !spendable });
              }}
              style={[s.row, s.divider]}
              accessibilityRole="switch"
              accessibilityState={{ checked: spendable }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={s.rowTitle}>{t('accounts.spendable')}</Text>
                <Text style={s.hint}>{t('accounts.spendableHint')}</Text>
              </View>
              <Toggle value={spendable} />
            </Tap>
            {/* matched against Kaspi's pushes, which only Android can read */}
            {Platform.OS === 'android' && (
              <View style={[s.row, s.divider]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={s.rowTitle}>{t('accounts.kaspiNumber')}</Text>
                  <Text style={s.hint}>{t('accounts.kaspiNumberHint')}</Text>
                </View>
                <TextInput
                  value={kaspiNumber}
                  onChangeText={setKaspiNumber}
                  onEndEditing={(e) => save({ kaspiNumber: e.nativeEvent.text })}
                  placeholder="D-003"
                  placeholderTextColor={c.faint}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  style={s.numberInput}
                  returnKeyType="done"
                />
              </View>
            )}
          </Card>
        )}

        <Text style={s.section}>{t('accounts.icon')}</Text>
        <Card style={s.emojiCard}>
          <EmojiChooser
            kind="expense"
            items={ACCOUNT_EMOJI}
            value={icon}
            onPick={(value) => {
              setIcon(value);
              save({ icon: value });
            }}
          />
        </Card>

        {!account ? (
          <Button title={t('accounts.create')} variant="primary" onPress={create} style={{ marginTop: 8 }} />
        ) : (
          <View style={s.actions}>
            {account.archived ? (
              <Button title={t('accounts.restore')} icon="unarchive" onPress={() => setAccountArchived(account.id, false)} />
            ) : (
              <>
                <Button
                  title={t('accounts.archive')}
                  icon="archive"
                  onPress={() => {
                    setAccountArchived(account.id, true);
                    router.back();
                  }}
                />
                <Text style={s.hint}>{t('accounts.archiveHint')}</Text>
              </>
            )}
            <Button
              title={t('accounts.delete')}
              variant="danger"
              onPress={() => {
                setMoveTo(null);
                setDeleteAsk(true);
              }}
            />
          </View>
        )}
      </KeyboardScrollView>

      <NumberSheet
        visible={asking === 'balance'}
        title={t('accounts.balanceAsk')}
        value={shownBalance / 100}
        unit="₸"
        onClose={() => setAsking(null)}
        onSave={(tenge) => {
          const tiyn = Math.round(tenge * 100);
          if (id != null) setOpeningBalance(id, tiyn);
          else setBalanceDraft(tiyn);
        }}
      />
      <NumberSheet
        visible={asking === 'rate'}
        title={t('accounts.rateAsk')}
        value={rate != null ? rate / 100 : null}
        unit="%"
        onClose={() => setAsking(null)}
        onSave={(percent) => {
          const next = Math.round(percent * 100);
          setRate(next);
          save({ rate: next });
        }}
      />

      <ConfirmSheet
        visible={deleteAsk}
        title={t('accounts.deleteConfirm', { name: account?.name ?? '' })}
        lines={operations > 0 ? [t('accounts.deleteOperations', { count: operations })] : []}
        confirm={t('common.delete')}
        danger
        onClose={() => setDeleteAsk(false)}
        onConfirm={remove}>
        {operations > 0 && others.some((a) => !a.archived) && (
          <View style={{ gap: 8 }}>
            <Choice
              on={moveTo != null}
              onPress={() => {
                setDeleteAsk(false);
                setTimeout(() => setPickingTarget(true), SHEET_CLOSE_MS);
              }}
              title={t('accounts.deleteMove')}>
              <Text style={target ? s.rowTitle : s.hint}>{target ? `${target.icon} ${target.name}` : t('accounts.deleteMovePick')}</Text>
            </Choice>
            <Choice on={moveTo == null} onPress={() => setMoveTo(null)} title={t('accounts.deleteKeep')}>
              <Text style={s.hint}>{t('accounts.deleteKeepHint')}</Text>
            </Choice>
          </View>
        )}
      </ConfirmSheet>
      <BottomSheet
        visible={pickingTarget}
        onClose={() => {
          setPickingTarget(false);
          setTimeout(() => setDeleteAsk(true), SHEET_CLOSE_MS);
        }}
        title={<Text style={s.section}>{t('accounts.movePick')}</Text>}>
        <Card style={s.list}>
          {others
            .filter((a) => !a.archived)
            .map((a) => (
              <Tap
                key={a.id}
                highlight
                onPress={() => {
                  setMoveTo(a.id);
                  setPickingTarget(false);
                  setTimeout(() => setDeleteAsk(true), SHEET_CLOSE_MS);
                }}
                style={s.pickRow}>
                <EmojiTile emoji={a.icon} size={38} />
                <Text style={s.rowTitle} numberOfLines={1}>
                  {a.name}
                </Text>
                {a.id === moveTo && <Icon name="check" size={22} color={c.text} />}
              </Tap>
            ))}
        </Card>
      </BottomSheet>
      {id != null && <AdjustSheet visible={adjusting} accountId={id} balance={balance} onClose={() => setAdjusting(false)} />}
      <KeyboardHideButton />
    </>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 48 },
    nameCard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    label: { ...t.footnote, color: c.muted },
    input: { ...t.title, color: c.text, padding: 0 },
    problem: { ...t.subhead, color: c.danger },
    section: { ...t.headline, color: c.text, marginTop: 8 },
    emojiCard: { padding: 10, gap: 8 },
    list: { padding: 0, overflow: 'hidden' },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
    divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    rowTitle: { ...t.body, fontWeight: '500', color: c.text, flexShrink: 1 },
    value: { ...t.body, color: c.muted, fontVariant: ['tabular-nums'] },
    numberInput: { ...t.body, color: c.text, minWidth: 80, textAlign: 'right', padding: 0 },
    hint: { ...t.footnote, color: c.muted },
    actions: { gap: 10, marginTop: 16 },
    pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 12, paddingRight: 8, paddingVertical: 8 },
  }),
);
