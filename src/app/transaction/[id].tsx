import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';

import { CalendarSheet } from '@/components/CalendarSheet';
import { CategoryPicker } from '@/components/CategoryPicker';
import { ConfirmSheet, SHEET_CLOSE_MS } from '@/components/ConfirmSheet';
import { TagField } from '@/components/entry/TagField';
import { Icon } from '@/components/Icon';
import { TagPills } from '@/components/TagPills';
import { Tap } from '@/components/Tap';
import { Button, Card, EmojiTile, IconButton } from '@/components/ui';
import { canEnterManually, checkReceipt, isStale, setViewing, useChecking } from '@/db/receiptChecks';
import {
  deleteItem,
  deleteTransaction,
  getItems,
  getTransaction,
  renameMerchant,
  setItemCategory,
  setTransactionCategory,
  setTransactionDate,
  setTransactionNote,
  setTransactionTags,
} from '@/db/repo';
import type { Item, Transaction } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { formatDateTime, fromLocalIso, withDay } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { formatMoney } from '@/lib/money';
import { cleanAddress } from '@/lib/ofd';
import { usePerfMount } from '@/lib/perf';
import { makeStyles, usePalette } from '@/lib/theme';
import { showUndo } from '@/lib/undo';
import { openScreen } from '@/lib/nav';
import { useLocale } from '@/i18n';

type Picking = { mode: 'item'; itemId: number; sortOut: boolean } | { mode: 'all' };

export default function TransactionScreen() {
  const { id: idParam, notice } = useLocalSearchParams<{ id: string; notice?: string }>();
  const id = Number(idParam);
  usePerfMount('transaction screen', 'tx');
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const tx = useDbQuery(() => getTransaction(id), ['transactions'], id);
  const items = useDbQuery(() => getItems(id), ['items'], id);
  const splitId = tx?.parentId ?? null;
  const split = useDbQuery(() => (splitId != null ? getTransaction(splitId) : undefined), ['transactions'], splitId ?? 0);
  const [picking, setPicking] = useState<Picking>();
  const [renaming, setRenaming] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);
  const [lastItemAsk, setLastItemAsk] = useState(false);
  const retrying = useChecking().has(id);
  const waiting = tx?.status === 'pending';
  const stale = !!tx && isStale(tx.occurredAt);

  // a receipt read while it is on screen needs no banner
  useEffect(() => {
    setViewing(id);
    return () => setViewing(null);
  }, [id]);

  // standing at the till waiting for OFD: check often while this receipt is open
  useEffect(() => {
    if (!waiting || stale) return;
    const timer = setInterval(() => checkReceipt(id, { quiet: true }).catch(() => {}), 30_000);
    return () => clearInterval(timer);
  }, [id, waiting, stale]);

  if (!tx) return null;
  if (tx.source === 'split') return <Redirect href={`/split/${id}`} />;

  const isReceipt = tx.source === 'qr';
  const uncategorized = items.filter((i) => i.categoryId == null);
  const pickedItem = picking?.mode === 'item' ? items.find((i) => i.id === picking.itemId) : undefined;

  const retry = () => checkReceipt(id, { quiet: true }).catch(() => {});

  const remove = () => {
    router.back();
    showUndo(t('tx.deleted'), deleteTransaction(id));
  };

  // a receipt with no items is no purchase: the last one takes the whole receipt, after asking
  const removeItem = (itemId: number) => {
    if (items.length === 1) return setLastItemAsk(true);
    showUndo(t('tx.itemDeleted'), deleteItem(itemId));
  };

  const onPick = (categoryId: number) => {
    if (picking?.mode === 'all') {
      setTransactionCategory(id, categoryId);
      return setPicking(undefined);
    }
    if (!pickedItem || picking?.mode !== 'item') return;
    setItemCategory(pickedItem.id, categoryId);
    // sort-out mode walks through the remaining uncategorized items one by one;
    // re-read them: learning from this pick may have filled the same product elsewhere in the receipt
    const next = picking.sortOut ? getItems(id).find((i) => i.categoryId == null) : undefined;
    setPicking(next ? { mode: 'item', itemId: next.id, sortOut: true } : undefined);
  };

  const noticeText = notice === 'duplicate' ? t('tx.duplicate') : null;

  return (
    <>
      <Stack.Screen
        options={{
          title: isReceipt ? t('tx.receipt') : tx.kind === 'income' ? t('tx.income') : t('tx.expense'),
          headerRight: () => <IconButton icon="trash" color={c.danger} onPress={remove} label={t('common.delete')} />,
        }}
      />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        {noticeText && <Text style={s.notice}>{noticeText}</Text>}

        {!isReceipt ? (
          <ManualSummary
            tx={tx}
            items={items}
            onCategory={() => setPicking({ mode: 'all' })}
          />
        ) : (
        <Card>
          {/* a receipt OFD has not given yet has no store: only the date and the total from the QR */}
          {(!isReceipt || !!tx.storeName) && (
            <Pressable disabled={!tx.storeBin} onPress={() => setRenaming(true)} style={s.storeRow}>
              <Text style={s.store} numberOfLines={2}>
                {tx.storeName ?? cats.fullName(items[0]?.categoryId)}
              </Text>
              {tx.storeBin && <Icon name="edit" size={18} color={c.faint} />}
            </Pressable>
          )}
          {tx.storeAddress && <Text style={s.muted}>{cleanAddress(tx.storeAddress)}</Text>}
          {/* OFD's answer would overwrite a date changed while the receipt is still on its way */}
          <Pressable disabled={tx.status !== 'ok'} onPress={() => setPickingDate(true)} hitSlop={6} style={s.dateRow} accessibilityLabel={t('add.date')}>
            <Text style={s.muted}>{formatDateTime(tx.occurredAt, loc)}</Text>
            {tx.status === 'ok' && <Icon name="edit" size={14} color={c.faint} />}
          </Pressable>
          <NoteField id={id} initial={tx.note ?? ''} />
          <TagField tags={tx.tags ?? []} onChange={(tags) => setTransactionTags(id, tags)} />
          <Text style={[s.total, { color: tx.kind === 'income' ? c.income : c.expense }]}>{formatMoney(tx.total)}</Text>
        </Card>
        )}

        {tx.status !== 'ok' && (
          <Card style={{ gap: 8 }}>
            <View style={s.statusRow}>
              <Icon name={tx.status === 'error' ? 'warning' : 'pending'} size={20} color={c.warning} />
              <Text style={s.statusTitle}>
                {tx.status === 'error' ? t('tx.errorTitle') : stale ? t('tx.staleTitle') : t('tx.pendingTitle')}
              </Text>
            </View>
            <Text style={s.muted}>
              {tx.status === 'error' ? errorText(t, tx.lastError) : stale ? t('tx.staleBody') : canEnterManually(tx.occurredAt) ? t('tx.lateBody') : t('tx.pendingBody')}
            </Text>
            {/* what OFD answered last time: tells a receipt still on its way from a store whose receipts never come */}
            {!!tx.lastAttemptAt && (
              <Text style={s.small}>
                {[t('tx.lastCheck', { time: formatDateTime(tx.lastAttemptAt, loc) }), tx.status === 'pending' && errorText(t, tx.lastError)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            )}
            <Button
              title={retrying ? t('tx.retrying') : t('tx.retry')}
              icon="refresh"
              onPress={retry}
              disabled={retrying}
              style={{ marginTop: 6 }}
            />
            {(tx.status === 'error' || canEnterManually(tx.occurredAt)) && (
              <Button
                title={t('tx.manual')}
                icon="edit"
                variant="primary"
                onPress={() => openScreen({ pathname: '/add', params: { id: String(id) } })}
              />
            )}
          </Card>
        )}
        {tx.status === 'ok' && tx.lastError && <Text style={s.warn}>{errorText(t, tx.lastError)}</Text>}

        {isReceipt && items.length > 0 && (
          <>
            <View style={s.itemsHeader}>
              <Text style={s.section}>{t('tx.items', { count: items.length })}</Text>
              <Pressable onPress={() => setPicking({ mode: 'all' })} hitSlop={8}>
                <Text style={s.link}>{t('tx.allOne')}</Text>
              </Pressable>
            </View>
            {uncategorized.length > 0 && (
              <Animated.View exiting={FadeOut.duration(200)}>
                <Tap
                  onPress={() => setPicking({ mode: 'item', itemId: uncategorized[0].id, sortOut: true })}
                  scaleTo={0.98}
                  style={s.sortOut}>
                  <Text style={s.sortOutText}>{t('tx.uncategorized', { count: uncategorized.length })}</Text>
                  <Text style={s.sortOutAction}>{t('tx.sortOut')}</Text>
                </Tap>
              </Animated.View>
            )}
          </>
        )}

        {!isReceipt && items.length > 1 && <Text style={s.section}>{t('tx.items', { count: items.length })}</Text>}
        {(isReceipt || items.length > 1) && (
        <Animated.View layout={LinearTransition.duration(220)} style={s.items}>
          {items.map((it, i) => (
            <ItemRow
              key={it.id}
              item={it}
              first={i === 0}
              isReceipt={isReceipt}
              onRemove={isReceipt ? () => removeItem(it.id) : undefined}
              onPress={() =>
                isReceipt
                  ? setPicking({ mode: 'item', itemId: it.id, sortOut: false })
                  : openScreen({ pathname: '/add', params: { id } })
              }
            />
          ))}
        </Animated.View>
        )}
        {/* after the parts of a split purchase, under the category of a single one */}
        {!isReceipt && (
          <Button title={t('common.edit')} icon="edit" onPress={() => openScreen({ pathname: '/add', params: { id } })} />
        )}
        {split ? (
          <Button title={t('split.partOf', { name: split.title ?? '' })} icon="split" onPress={() => openScreen(`/split/${split.id}`)} />
        ) : (
          tx.kind === 'expense' &&
          tx.status === 'ok' && (
            <Button title={t('split.create')} icon="split" onPress={() => openScreen({ pathname: '/split/[id]', params: { id: 'new', from: String(id) } })} />
          )
        )}
      </ScrollView>

      <CategoryPicker
        visible={!!picking}
        kind={tx.kind}
        title={pickedItem ? pickedItem.name : t('tx.allOneTitle')}
        subtitle={pickedItem ? [pickedItem.brand, formatMoney(pickedItem.sum)].filter(Boolean).join(' · ') : undefined}
        selectedId={pickedItem?.categoryId}
        onClose={() => setPicking(undefined)}
        onPick={onPick}
        key={pickedItem?.id ?? 'all'}
      />

      <CalendarSheet
        visible={pickingDate}
        value={fromLocalIso(tx.occurredAt)}
        onClose={() => setPickingDate(false)}
        onPick={(day) => {
          setTransactionDate(id, withDay(tx.occurredAt, day));
          setPickingDate(false);
        }}
      />
      <ConfirmSheet
        visible={lastItemAsk}
        title={t('tx.lastItemTitle')}
        lines={[t('tx.lastItemText')]}
        confirm={t('common.delete')}
        danger
        onClose={() => setLastItemAsk(false)}
        onConfirm={() => {
          setLastItemAsk(false);
          setTimeout(remove, SHEET_CLOSE_MS);
        }}
      />

      {renaming && tx.storeBin && (
        <RenameDialog
          initial={tx.storeName ?? ''}
          onClose={() => setRenaming(false)}
          onSave={(name) => renameMerchant(tx.storeBin!, name)}
        />
      )}
    </>
  );
}

function ItemRow({ item, first, isReceipt, onPress, onRemove }: { item: Item; first: boolean; isReceipt: boolean; onPress: () => void; onRemove?: () => void }) {
  const { t } = useTranslation();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const auto = item.categorySource === 'dict' || item.categorySource === 'store';
  const qty = isReceipt && item.quantity !== 1 ? `${item.quantity} ${item.unit ?? ''} × ${formatMoney(item.price)}` : null;
  return (
    <Tap onPress={onPress} highlight scaleTo={1} style={[s.item, !first && s.itemBorder]}>
      <EmojiTile emoji={cats.icon(item.categoryId)} colorKey={cats.colorKey(item.categoryId)} size={36} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.itemName} numberOfLines={2}>
          {isReceipt ? item.name : cats.fullName(item.categoryId)}
        </Text>
        {isReceipt && (
        <View style={s.metaRow}>
          <Text style={[s.meta, item.categoryId == null && { color: c.warning }]} numberOfLines={1}>
            {cats.fullName(item.categoryId)}
            {qty ? ` · ${qty}` : ''}
          </Text>
          {auto && (
            <View style={s.autoTag}>
              <Icon name="auto" size={12} color={c.muted} />
              <Text style={s.autoText}>{t('tx.auto')}</Text>
            </View>
          )}
        </View>
        )}
      </View>
      <Text style={s.itemSum}>{formatMoney(item.sum)}</Text>
      {onRemove && <IconButton icon="close" size={18} color={c.faint} onPress={onRemove} label={t('common.delete')} />}
    </Tap>
  );
}

/**
 * A manual entry: amount first, then where and when, the comment, and its category as a tappable row
 * (a split purchase lists its parts below instead).
 */
function ManualSummary({
  tx,
  items,
  onCategory,
}: {
  tx: Transaction;
  items: Item[];
  onCategory: () => void;
}) {
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const only = items.length === 1 ? items[0] : undefined;
  return (
    <>
      <Card style={{ gap: 2 }}>
        <Text style={[s.total, { marginTop: 0, color: tx.kind === 'income' ? c.income : c.expense }]}>
          {formatMoney(tx.total)}
        </Text>
        {tx.storeName && <Text style={s.store}>{tx.storeName}</Text>}
        {tx.counterparty && <Text style={s.store}>{t('tx.from', { name: tx.counterparty })}</Text>}
        <Text style={s.muted}>{formatDateTime(tx.occurredAt, loc)}</Text>
        {!!tx.note && <Text style={s.noteText}>{tx.note}</Text>}
        {!!tx.tags?.length && (
          <View style={{ marginTop: 8 }}>
            <TagPills tags={tx.tags} />
          </View>
        )}
        {/* entered by hand while OFD was late: the receipt may still come */}
        {!!tx.qrUrl && !isStale(tx.occurredAt) && <Text style={s.small}>{t('tx.receiptMayCome')}</Text>}
      </Card>
      {only && (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <Tap highlight onPress={onCategory} style={s.categoryRow}>
            <EmojiTile emoji={cats.icon(only.categoryId)} colorKey={cats.colorKey(only.categoryId)} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={s.meta}>{t('add.category')}</Text>
              <Text style={s.itemName}>{cats.fullName(only.categoryId)}</Text>
            </View>
            <Icon name="chevronRight" size={22} color={c.faint} />
          </Tap>
        </Card>
      )}
    </>
  );
}

// Alert.prompt is iOS-only, so a tiny modal instead
function RenameDialog({ initial, onSave, onClose }: { initial: string; onSave: (v: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const [value, setValue] = useState(initial);
  return (
    <Modal transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <View style={s.dialogBackdrop}>
        <Card style={{ width: '86%', gap: 12 }}>
          <Text style={s.store}>{t('tx.renameTitle')}</Text>
          <Text style={s.muted}>{t('tx.renameHint')}</Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            autoFocus
            selectTextOnFocus
            style={s.input}
            placeholderTextColor={c.faint}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
            <Button
              title={t('common.save')}
              variant="primary"
              onPress={() => {
                onSave(value);
                onClose();
              }}
              style={{ flex: 1 }}
            />
          </View>
        </Card>
      </View>
    </Modal>
  );
}

/** A receipt's comment, saved a moment after typing stops and on leaving the screen. */
function NoteField({ id, initial }: { id: number; initial: string }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const [note, setNote] = useState(initial);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const unsaved = useRef<string | null>(null);
  const save = (value: string) => {
    clearTimeout(timer.current);
    unsaved.current = null;
    setTransactionNote(id, value);
  };
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (unsaved.current != null) setTransactionNote(id, unsaved.current);
    },
    [id],
  );
  return (
    <TextInput
      value={note}
      onChangeText={(v) => {
        setNote(v);
        unsaved.current = v;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => save(v), 600);
      }}
      onEndEditing={(e) => save(e.nativeEvent.text)}
      placeholder={t('tx.notePlaceholder')}
      placeholderTextColor={c.faint}
      style={s.noteInput}
    />
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 48 },
    notice: { ...t.subhead, color: c.warning, textAlign: 'center' },
    storeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
    store: { ...t.title, color: c.text, flexShrink: 1 },
    muted: { ...t.footnote, color: c.muted, marginTop: 4 },
    small: { ...t.caption, color: c.faint },
    noteText: { ...t.body, color: c.text, marginTop: 8 },
    categoryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
    noteInput: { ...t.subhead, color: c.text, backgroundColor: c.surfaceAlt, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, marginTop: 8 },
    total: { ...t.display, color: c.text, marginTop: 12, fontVariant: ['tabular-nums'] },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    statusTitle: { ...t.callout, fontWeight: '600', color: c.warning },
    warn: { ...t.footnote, color: c.warning },
    itemsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
    section: { ...t.subhead, fontWeight: '600', color: c.muted },
    link: { ...t.subhead, fontWeight: '600', color: c.accent },
    sortOut: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: c.surface,
      borderRadius: 14,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderWidth: 1,
      borderColor: c.warning,
    },
    sortOutText: { ...t.subhead, color: c.text },
    sortOutAction: { ...t.subhead, fontWeight: '700', color: c.warning },
    items: { backgroundColor: c.surface, borderRadius: 16, overflow: 'hidden' },
    item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 10 },
    itemBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
    itemName: { ...t.callout, color: c.text },
    metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    meta: { ...t.caption, color: c.muted, flexShrink: 1 },
    autoTag: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: c.surfaceAlt, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
    autoText: { ...t.tag, color: c.muted },
    itemSum: { ...t.callout, fontWeight: '600', color: c.text, fontVariant: ['tabular-nums'] },
    dialogBackdrop: { flex: 1, backgroundColor: c.overlay, justifyContent: 'center', alignItems: 'center' },
    input: {
      backgroundColor: c.bg,
      color: c.text,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 10,
      ...t.body,
    },
  }),
);
