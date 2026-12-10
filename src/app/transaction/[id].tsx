import * as Haptics from 'expo-haptics';
import { Redirect, router, Stack, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { KeyboardScrollView } from '@/components/KeyboardScrollView';
import { AccountPicker } from '@/components/AccountPicker';
import { CalendarSheet } from '@/components/CalendarSheet';
import { CategoryPicker } from '@/components/CategoryPicker';
import { ConfirmSheet, SHEET_CLOSE_MS } from '@/components/ConfirmSheet';
import { TagField } from '@/components/entry/TagField';
import { ItemLinkRow, ItemTypeRow } from '@/components/ItemTypeRow';
import { LearnSheet, type Learning } from '@/components/LearnSheet';
import { TypeChooser } from '@/components/TypePicker';
import { Icon } from '@/components/Icon';
import { RunningCorners } from '@/components/RunningCorners';
import { TagPills } from '@/components/TagPills';
import { Tap } from '@/components/Tap';
import { ItemSumSheet } from '@/components/ItemSumSheet';
import { TextDialog } from '@/components/TextDialog';
import { Button, Card, EmojiTile, IconButton } from '@/components/ui';
import { listAccounts, setTransactionAccount } from '@/db/accounts';
import { canEnterManually, checkReceipt, isStale, setViewing, useChecking } from '@/db/receiptChecks';
import {
  deleteItem,
  deleteTransaction,
  getItems,
  getTransaction,
  renameMerchant,
  retagOperation,
  setItemTags,
  countStoreReceipts,
  canRemember,
  countTypeMoves,
  itemTypeSource,
  setItemCategory,
  setItemSum,
  setItemType,
  setStoreCategory,
  setTransactionCategory,
  isWholeReceipt,
  splitReceiptByItems,
  setTypeCategory,
  typeCategoryId,
  setTransactionDate,
  setTransactionNote,
  arrivedReceipt,
  isByHandReceipt,
  keepByHand,
  replaceWithArrived,
} from '@/db/repo';
import { type Item, spendKind, type Transaction } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { productKey, productPurchases } from '@/db/analytics';
import { useCategories } from '@/hooks/useCategories';
import { adjustmentLines } from '@/lib/adjust';
import { formatDateTime, fromLocalIso, withDay } from '@/lib/dates';
import { errorText } from '@/lib/errors';
import { unionTags } from '@/lib/notes';
import { formatMoney } from '@/lib/money';
import { shortStoreName } from '@/lib/stores';
import { formatQuantity, unitLabel } from '@/lib/units';
import { cleanAddress, needsPage, parseQrUrl } from '@/lib/ofd';
import { usePerfMount } from '@/lib/perf';
import { makeStyles, usePalette } from '@/lib/theme';
import { showUndo } from '@/lib/undo';
import { openScreen } from '@/lib/nav';
import { openSlice } from '@/lib/openSlice';
import { useLocale } from '@/i18n';

type Picking = { mode: 'item'; itemId: number; sortOut: boolean } | { mode: 'all' };

export default function TransactionScreen() {
  // inGroup: opened from a group's screen, which may hold it unsaved: from here no other group can claim it
  const { id: idParam, notice, inGroup } = useLocalSearchParams<{ id: string; notice?: string; inGroup?: string }>();
  const id = Number(idParam);
  usePerfMount('transaction screen', 'tx');
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const navigation = useNavigation();
  const tx = useDbQuery(() => getTransaction(id), ['transactions'], id);
  const items = useDbQuery(() => getItems(id), ['items'], id);
  const groupId = tx?.parentId ?? null;
  const group = useDbQuery(() => (groupId != null ? getTransaction(groupId) : undefined), ['transactions'], groupId ?? 0);
  const [picking, setPicking] = useState<Picking>();
  const [pickingType, setPickingType] = useState(false);
  // after a pick that could mean more than this item or receipt: «only here, this product, or all such?»
  const [asking, setAsking] = useState<Learning>();
  const [renaming, setRenaming] = useState(false);
  // the item whose price is being corrected (its sheet has closed first)
  const [pricing, setPricing] = useState<Item>();
  const [pickingDate, setPickingDate] = useState(false);
  const [lastItemAsk, setLastItemAsk] = useState(false);
  const retrying = useChecking().has(id);
  const waiting = tx?.status === 'pending';
  const stale = !!tx && isStale(tx.occurredAt);
  // a receipt its OFD shows only on a page with a «я не робот» check: the user opens it, nothing to poll
  const onPage = waiting && !!tx?.qrUrl && pageOnly(tx.qrUrl);
  const openPage = () => openScreen({ pathname: '/receipt-page/[id]', params: { id: String(id) } });
  // scanned from an OFD the app cannot ask yet (status «error», nothing failed): which one
  const unsupportedHost =
    tx?.status === 'error' && tx.lastError?.startsWith('unsupportedHost|') ? tx.lastError.slice('unsupportedHost|'.length) : null;
  // OFD is being asked about this receipt for the first time (just scanned): placeholders, not the «not yet» card
  const firstLoad = waiting && !onPage && retrying && tx?.attempts === 0;

  // the items came while this receipt is on screen: felt, not only seen
  const lastStatus = useRef(tx?.status);
  // and they fade in in place of the placeholders
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    if (lastStatus.current === 'pending' && tx?.status === 'ok') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setArrived(true);
    }
    lastStatus.current = tx?.status;
  }, [tx?.status]);

  // just scanned: the page opens right away, closing it comes back here to the saved amount and date
  const pageOpened = useRef(false);
  useEffect(() => {
    if (notice !== 'needsPage' || !onPage || pageOpened.current) return;
    pageOpened.current = true;
    openPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notice, onPage]);

  // a receipt read while it is on screen needs no banner
  useEffect(() => {
    setViewing(id);
    return () => setViewing(null);
  }, [id]);

  // standing at the till waiting for OFD: check often while this receipt is open
  useEffect(() => {
    if (!waiting || stale || onPage) return;
    const timer = setInterval(() => checkReceipt(id, { quiet: true }).catch(() => {}), 30_000);
    return () => clearInterval(timer);
  }, [id, waiting, stale, onPage]);

  // the operation is gone while its screen is in front (deleted elsewhere, or a screen opened for a
  // receipt that was then deleted): leave instead of a blank page with a back button and a trash can
  useEffect(() => {
    if (tx || !navigation.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [tx, navigation]);

  // how often the product of the item in the sheet was bought: «История товара · 5 раз»
  const sheetItem = picking?.mode === 'item' ? items.find((i) => i.id === picking.itemId) : undefined;
  const pickedVisits = useDbQuery(() => (sheetItem ? productPurchases(productKey(sheetItem)) : 0), ['transactions', 'items'], String(sheetItem?.id ?? ''));

  if (!tx) return null;
  if (tx.source === 'group') return <Redirect href={`/group/${id}`} />;
  if (tx.kind === 'transfer') return <Redirect href={{ pathname: '/transfer', params: { id: String(id) } }} />;

  const isReceipt = tx.source === 'qr';
  // a receipt OFD did not give, laid out by hand (wave 15): shown as a receipt, its lines changed on «Разложить чек»
  const byHand = isByHandReceipt(tx);
  const openSplit = () => openScreen({ pathname: '/receipt-split/[id]', params: { id: String(id) } });
  // an operation of several items comes only from an import now (manual entry is one item, «Разделить» is gone):
  // the entry screen would fold it into one, so it is shown, not edited
  // money given back for a purchase is not an entry of its own to edit: it goes with undo or a delete
  const editable = !isReceipt && !byHand && items.length <= 1 && tx.refundOf == null;
  const tags = unionTags(items.map((it) => it.tags));
  const uncategorized = items.filter((i) => i.categoryId == null);
  const pickedItem = picking?.mode === 'item' ? items.find((i) => i.id === picking.itemId) : undefined;
  const typeSource = pickedItem ? itemTypeSource(pickedItem) : null;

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

  // the questions come after the picker has gone: iOS cannot show a sheet while another is closing
  const ask = (learning: Learning) => setTimeout(() => setAsking(learning), SHEET_CLOSE_MS);

  const onPick = (categoryId: number) => {
    if (picking?.mode === 'all') {
      // nothing changes until the question is answered: only this receipt, or this one and the store's next ones
      // (DECISIONS «Всё в одну категорию: только этот чек»); a receipt with no store has nothing to ask about
      const bin = tx.storeBin;
      if (bin) ask({ kind: 'store', bin, store: tx.storeName ?? '', categoryId, count: countStoreReceipts(bin, id) });
      else setTransactionCategory(id, categoryId);
      return setPicking(undefined);
    }
    if (!pickedItem || picking?.mode !== 'item') return;
    // only in this receipt, this product everywhere, or the whole type (when it goes elsewhere now)? Not asked in
    // sort-out mode (the next item's picker opens right away, a question would cover it): there the product is
    // remembered. When asked, nothing changes until the answer
    if (!picking.sortOut && canRemember(pickedItem)) {
      const type = pickedItem.type;
      const current = type ? typeCategoryId(type) : null;
      const count = type && current !== categoryId ? countTypeMoves(type, categoryId, pickedItem.id) : 0;
      ask({ kind: 'item', itemId: pickedItem.id, item: pickedItem.name, categoryId, type, current, count });
      return setPicking(undefined);
    }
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
          title: isReceipt || byHand ? t('tx.receipt') : tx.source === 'adjust' ? t('accounts.adjustRow') : tx.kind === 'income' ? t('tx.income') : t('tx.expense'),
          headerRight: () => <IconButton icon="trash" color={c.danger} onPress={remove} label={t('common.delete')} />,
        }}
      />
      <KeyboardScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {noticeText && <Text style={s.notice}>{noticeText}</Text>}

        {!isReceipt && !byHand ? (
          <ManualSummary tx={tx} items={items} />
        ) : (
        <Card style={{ gap: 2 }}>
          {/* a receipt OFD has not given yet has no store: only the date and the total from the QR */}
          {firstLoad && <View style={[s.skeleton, { width: '60%', height: 24, marginBottom: 4 }]} />}
          {!!tx.storeName && (
            // the name opens the place, the pencil renames the store
            <View style={s.storeRow}>
              <Tap onPress={() => openSlice({ by: 'place', value: tx.storeName! }, { kind: spendKind(tx.kind) })} style={{ flexShrink: 1 }}>
                <Text style={s.store} numberOfLines={2}>
                  {tx.storeName}
                </Text>
              </Tap>
              {tx.storeBin && <IconButton icon="edit" size={18} color={c.faint} onPress={() => setRenaming(true)} label={t('tx.renameTitle')} />}
            </View>
          )}
          {tx.storeAddress && <Text style={s.muted}>{cleanAddress(tx.storeAddress)}</Text>}
          {/* OFD's answer would overwrite a date changed while the receipt is still on its way */}
          <Tap disabled={tx.status !== 'ok'} onPress={() => setPickingDate(true)} hitSlop={6} style={s.dateRow} accessibilityLabel={t('add.date')}>
            <Text style={s.muted}>{formatDateTime(tx.occurredAt, loc)}</Text>
            {tx.status === 'ok' && <Icon name="edit" size={14} color={c.faint} />}
          </Tap>
          <NoteField id={id} initial={tx.note ?? ''} />
          {items.length > 0 && (
            <TagField
              tags={tags}
              placeholder={t('tx.tagAll')}
              onChange={(next) => retagOperation(id, next.filter((tag) => !tags.includes(tag)), tags.filter((tag) => !next.includes(tag)))}
            />
          )}
          <Text style={[s.total, { color: tx.kind === 'income' ? c.income : c.expense }]}>{formatMoney(tx.total)}</Text>
        </Card>
        )}
        <AccountRow tx={tx} />

        {onPage && (
          <Card style={{ gap: 8 }}>
            <View style={s.statusRow}>
              <Icon name="pending" size={20} color={c.warning} />
              <Text style={s.statusTitle}>{t('tx.pageTitle')}</Text>
            </View>
            <Text style={s.muted}>{t('tx.pageBody')}</Text>
            <Button title={t('tx.openPage')} icon="qr" variant="primary" onPress={openPage} style={{ marginTop: 6 }} />
            <Button title={t('tx.manual')} icon="edit" onPress={() => openScreen({ pathname: '/receipt-split/[id]', params: { id: String(id) } })} />
          </Card>
        )}
        {firstLoad && (
          <Animated.View exiting={FadeOut.duration(200)}>
            <Card style={{ gap: 12 }}>
              <View style={s.statusRow}>
                <RunningCorners size={20} color={c.muted} running />
                <Text style={[s.statusTitle, { color: c.muted }]}>{t('tx.loadingTitle')}</Text>
              </View>
              {[0.7, 0.5, 0.62].map((w) => (
                <View key={w} style={s.skeletonRow}>
                  <View style={[s.skeleton, { width: `${w * 100}%`, height: 16 }]} />
                  <View style={[s.skeleton, { width: 56, height: 16 }]} />
                </View>
              ))}
            </Card>
          </Animated.View>
        )}
        {/* an OFD the app cannot ask yet: the receipt is on its site, the link is what adding that OFD needs */}
        {unsupportedHost && tx.qrUrl && (
          <Card style={{ gap: 8 }}>
            <View style={s.statusRow}>
              <Icon name="warning" size={20} color={c.warning} />
              <Text style={s.statusTitle}>{t('tx.unsupportedTitle')}</Text>
            </View>
            <Text style={s.muted}>{t('tx.unsupportedBody', { host: unsupportedHost })}</Text>
            <Button
              title={t('tx.openInBrowser')}
              icon="qr"
              onPress={() => Linking.openURL(tx.qrUrl!).catch(() => {})}
              style={{ marginTop: 6 }}
            />
            <Button title={t('tx.shareLink')} icon="share" onPress={() => Share.share({ message: tx.qrUrl! }).catch(() => {})} />
            <Button
              title={t('tx.manual')}
              icon="edit"
              variant="primary"
              onPress={() => openScreen({ pathname: '/receipt-split/[id]', params: { id: String(id) } })}
            />
          </Card>
        )}
        {tx.status !== 'ok' && !onPage && !firstLoad && !unsupportedHost && (
          <Card style={{ gap: 8 }}>
            <View style={s.statusRow}>
              {retrying ? (
                <RunningCorners size={20} color={c.warning} running />
              ) : (
                <Icon name={tx.status === 'error' ? 'warning' : 'pending'} size={20} color={c.warning} />
              )}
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
                onPress={() => openScreen({ pathname: '/receipt-split/[id]', params: { id: String(id) } })}
              />
            )}
          </Card>
        )}
        {/* «items ≠ total» is not a warning any more: the difference is a line under the items */}
        {tx.status === 'ok' && tx.lastError && tx.lastError !== 'mismatch' && <Text style={s.warn}>{errorText(t, tx.lastError)}</Text>}

        {isReceipt && items.length > 0 && (
          <Animated.View entering={arrived ? FadeIn.duration(300) : undefined} style={{ gap: s.content.gap }}>
            <View style={s.itemsHeader}>
              <Text style={s.section}>{t('tx.items', { count: items.length })}</Text>
              {/* put into one category by this button: the way back, for as long as nothing else was picked */}
              {isWholeReceipt(items) ? (
                <Tap highlight onPress={() => splitReceiptByItems(id)} hitSlop={8} accessibilityRole="button" style={s.allOne}>
                  <Text style={s.allOneText}>{t('tx.byItems')}</Text>
                </Tap>
              ) : (
                <Tap highlight onPress={() => setPicking({ mode: 'all' })} hitSlop={8} accessibilityRole="button" style={s.allOne}>
                  <Text style={s.allOneText}>{t('tx.allOne')}</Text>
                </Tap>
              )}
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
          </Animated.View>
        )}

        {byHand && <ArrivalCard tx={tx} />}
        {byHand && <Text style={s.section}>{t('tx.byHand')}</Text>}
        {!isReceipt && !byHand && items.length > 1 && <Text style={s.section}>{t('tx.items', { count: items.length })}</Text>}
        {(isReceipt || byHand || items.length > 1) && (
        <Animated.View
          key={arrived ? 'arrived' : 'shown'}
          entering={arrived ? FadeIn.duration(300) : undefined}
          layout={LinearTransition.duration(220)}
          style={s.items}>
          {items.map((it, i) => (
            <ItemRow
              key={it.id}
              item={it}
              first={i === 0}
              isReceipt={isReceipt}
              onRemove={isReceipt ? () => removeItem(it.id) : undefined}
              onPress={
                isReceipt
                  ? () => setPicking({ mode: 'item', itemId: it.id, sortOut: false })
                  : byHand
                    ? openSplit
                    : editable
                      ? () => openScreen({ pathname: '/add', params: { id } })
                      : undefined
              }
            />
          ))}
          {isReceipt && <AdjustmentRows items={items} total={tx.total} />}
        </Animated.View>
        )}
        {byHand && <Button title={t('tx.changeLayout')} icon="edit" onPress={openSplit} />}
        {editable && <Button title={t('common.edit')} icon="edit" onPress={() => openScreen({ pathname: '/add', params: { id } })} />}
        {!isReceipt && !byHand && !editable && <Text style={s.muted}>{t('tx.severalItems')}</Text>}
        {inGroup ? null : group ? (
          <Button title={t('group.partOf', { name: group.title ?? '' })} icon="group" onPress={() => openScreen(`/group/${group.id}`)} />
        ) : (
          tx.kind === 'expense' &&
          tx.status === 'ok' && (
            <Button title={t('group.create')} icon="group" onPress={() => openScreen({ pathname: '/group/[id]', params: { id: 'new', from: String(id) } })} />
          )
        )}
      </KeyboardScrollView>

      <CategoryPicker
        visible={!!picking}
        kind={spendKind(tx.kind)}
        title={pickedItem ? pickedItem.name : t('tx.allOneTitle')}
        // the line as the receipt has it, under the cleaned name (DECISIONS «Названия позиций из чека»)
        subtitle={
          pickedItem
            ? [pickedItem.nameRaw && pickedItem.nameRaw !== pickedItem.name ? pickedItem.nameRaw : null, [pickedItem.brand, formatMoney(pickedItem.sum)].filter(Boolean).join(' · ')]
                .filter(Boolean)
                .join('\n')
            : undefined
        }
        selectedId={pickedItem?.categoryId}
        // pulled down, tapped beside or back: the whole sheet is gone, the type step with it
        onClose={() => {
          setPickingType(false);
          setPicking(undefined);
        }}
        onPick={onPick}
        resetKey={pickedItem?.id ?? 'all'}
        showStep={pickingType}
        step={
          pickedItem ? (
            <TypeChooser
              value={pickedItem.type ?? null}
              fromCatalog={typeSource === 'catalog'}
              onBack={() => setPickingType(false)}
              onPick={(type) => {
                setItemType(pickedItem.id, type);
                setPickingType(false);
              }}
            />
          ) : undefined
        }
        header={
          pickedItem ? (
            <View>
              <ItemTypeRow
                type={pickedItem.type}
                source={typeSource}
                onPress={() => setPickingType(true)}
              />
              <ItemLinkRow
                icon="price"
                text={
                  pickedItem.quantity !== 1
                    ? t('tx.itemPriceQty', { sum: formatMoney(pickedItem.sum), qty: `${formatQuantity(pickedItem.quantity, loc)} ${unitLabel(pickedItem.unit, t)}` })
                    : t('tx.itemPrice', { sum: formatMoney(pickedItem.sum) })
                }
                onPress={() => {
                  const item = pickedItem;
                  setPicking(undefined);
                  setTimeout(() => setPricing(item), SHEET_CLOSE_MS);
                }}
              />
              <ItemLinkRow
                icon="history"
                text={t('tx.productHistory', { times: t('stats.visits', { count: pickedVisits }) })}
                onPress={() => {
                  const item = pickedItem;
                  setPicking(undefined);
                  setTimeout(() => openSlice({ by: 'product', value: productKey(item) }, { title: item.name, kind: spendKind(tx.kind) }), SHEET_CLOSE_MS);
                }}
              />
              <TagField tags={pickedItem.tags ?? []} onChange={(next) => setItemTags(pickedItem.id, next)} />
            </View>
          ) : undefined
        }
      />

      <LearnSheet
        learning={asking}
        onHere={() => {
          if (asking?.kind === 'item') setItemCategory(asking.itemId, asking.categoryId, false);
          setAsking(undefined);
        }}
        onOne={() => {
          if (asking?.kind === 'store') setTransactionCategory(id, asking.categoryId);
          else if (asking) setItemCategory(asking.itemId, asking.categoryId);
          setAsking(undefined);
        }}
        onAll={() => {
          if (asking?.kind === 'item') {
            setItemCategory(asking.itemId, asking.categoryId);
            if (asking.type) setTypeCategory(asking.type, asking.categoryId);
          } else if (asking) {
            setTransactionCategory(id, asking.categoryId);
            setStoreCategory(asking.bin, asking.categoryId);
          }
          setAsking(undefined);
        }}
        onClose={() => setAsking(undefined)}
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

      <ItemSumSheet
        item={pricing}
        onClose={() => setPricing(undefined)}
        onSave={(sum, quantity) => {
          if (pricing) setItemSum(pricing.id, sum, quantity);
        }}
      />

      {renaming && tx.storeBin && (
        <TextDialog
          title={t('tx.renameTitle')}
          hint={t('tx.renameHint')}
          initial={tx.storeName ?? ''}
          onClose={() => setRenaming(false)}
          onSave={(name) => renameMerchant(tx.storeBin!, name)}
        />
      )}
    </>
  );
}

function ItemRow({ item, first, isReceipt, onPress, onRemove }: { item: Item; first: boolean; isReceipt: boolean; onPress?: () => void; onRemove?: () => void }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  // guessed, not picked: by the dictionary, the national catalog, a store rule or a similar taught product
  const auto = item.categorySource === 'dict' || item.categorySource === 'catalog' || item.categorySource === 'store' || item.categorySource === 'similar';
  const qty = isReceipt && item.quantity !== 1 ? `${formatQuantity(item.quantity, loc)} ${unitLabel(item.unit, t)} × ${formatMoney(item.price)}` : null;
  return (
    <Tap onPress={onPress} disabled={!onPress} highlight scaleTo={1} style={[s.item, !first && s.itemBorder]}>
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
        {isReceipt && !!item.tags?.length && <TagPills tags={item.tags} small />}
      </View>
      <Text style={s.itemSum}>{formatMoney(item.sum)}</Text>
      {onRemove && <IconButton icon="close" size={18} color={c.faint} onPress={onRemove} label={t('common.delete')} />}
    </Tap>
  );
}

/**
 * Under a receipt's items: its discounts and markups, as the receipt names them (an unnamed one is
 * «Скидка» / «Обслуживание»), then the total — only when there are any. Items show shelf prices;
 * these lines are what makes them the total (DECISIONS «Скидки и наценки чека — доли позиций»).
 */
function AdjustmentRows({ items, total }: { items: Item[]; total: number }) {
  const { t } = useTranslation();
  const s = useStyles();
  const lines = adjustmentLines(items);
  if (!lines.length) return null;
  return (
    <>
      {lines.map((a, i) => (
        <View key={`${a.kind}|${a.name ?? ''}`} style={[s.adjRow, i === 0 && s.itemBorder]}>
          <Text style={s.adjName} numberOfLines={2}>
            {a.name ?? t(a.kind === 'discount' ? 'tx.adjDiscount' : 'tx.adjService')}
          </Text>
          <Text style={s.adjSum}>{formatMoney(a.sum, { sign: true })}</Text>
        </View>
      ))}
      <View style={[s.adjRow, s.itemBorder]}>
        <Text style={[s.adjName, s.adjTotal]}>{t('tx.adjTotal')}</Text>
        <Text style={[s.adjSum, s.adjTotal]}>{formatMoney(total)}</Text>
      </View>
    </>
  );
}

/**
 * A manual entry: amount first, then where and when, the comment, and its category; all edited with Edit
 * (a split purchase lists its parts below instead).
 */
function ManualSummary({ tx, items }: { tx: Transaction; items: Item[] }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const cats = useCategories();
  const c = usePalette();
  const s = useStyles();
  const only = items.length === 1 ? items[0] : undefined;
  const tags = unionTags(items.map((it) => it.tags));
  return (
    <>
      <Card style={{ gap: 2 }}>
        <Text style={[s.total, { marginTop: 0, color: tx.kind === 'income' || tx.total < 0 ? c.income : c.expense }]}>
          {formatMoney(Math.abs(tx.total), { sign: tx.total < 0 })}
        </Text>
        {tx.storeName && (
          <Tap onPress={() => openSlice({ by: 'place', value: tx.storeName! }, { kind: spendKind(tx.kind) })} style={{ alignSelf: 'flex-start' }}>
            <Text style={s.store}>{tx.storeName}</Text>
          </Tap>
        )}
        {tx.counterparty && <Text style={s.store}>{t('tx.from', { name: tx.counterparty })}</Text>}
        <Text style={s.muted}>{formatDateTime(tx.occurredAt, loc)}</Text>
        {!!tx.note && <Text style={s.noteText}>{tx.note}</Text>}
        {tags.length > 0 && (
          <View style={{ marginTop: 8 }}>
            <TagPills tags={tags} />
          </View>
        )}
        {/* entered by hand while OFD was late: the receipt may still come */}
        {!!tx.qrUrl && !isStale(tx.occurredAt) && <Text style={s.small}>{t('tx.receiptMayCome')}</Text>}
      </Card>
      {only && (
        <Card style={s.categoryRow}>
          <EmojiTile emoji={cats.icon(only.categoryId)} colorKey={cats.colorKey(only.categoryId)} size={40} />
          <View style={{ flex: 1 }}>
            <Text style={s.meta}>{t('add.category')}</Text>
            <Text style={s.itemName}>{cats.fullName(only.categoryId)}</Text>
          </View>
        </Card>
      )}
    </>
  );
}

/** How many of OFD's items the arrival card lists before «и ещё N». */
const ARRIVED_SHOWN = 5;

/**
 * A receipt laid out by hand and OFD's receipt for it (wave 15). Came and not decided: its items beside the lines
 * below, «Заменить на чек» or «Оставить моё». Kept: one line and «Заменить на чек», for a change of mind. Not
 * come yet: a word that it may still come.
 */
function ArrivalCard({ tx }: { tx: Transaction }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const arrived = useMemo(() => arrivedReceipt(tx), [tx]);
  if (!arrived) return !tx.arrival && !isStale(tx.occurredAt) ? <Text style={s.small}>{t('tx.byHandWaits')}</Text> : null;
  const count = t('resolved.items', { count: arrived.items.length });
  const replace = () => replaceWithArrived(tx.id);
  if (tx.arrival === 'kept') {
    return (
      <Card style={{ gap: 8 }}>
        <Text style={s.muted}>{t('tx.arrivedKept', { items: count })}</Text>
        <Button title={t('tx.replaceWithReceipt')} icon="qr" onPress={replace} />
      </Card>
    );
  }
  const more = arrived.items.length - ARRIVED_SHOWN;
  return (
    <Card style={{ gap: 8 }}>
      <View style={s.statusRow}>
        <Icon name="qr" size={20} color={c.warning} />
        <Text style={s.statusTitle}>{t('tx.arrivedTitle')}</Text>
      </View>
      <Text style={s.muted}>
        {[arrived.storeName && shortStoreName(arrived.storeName), count, formatMoney(arrived.total)].filter(Boolean).join(' · ')}
      </Text>
      <View style={{ gap: 4, marginTop: 4 }}>
        {arrived.items.slice(0, ARRIVED_SHOWN).map((it, i) => (
          <View key={i} style={s.arrivedRow}>
            <Text style={s.arrivedName} numberOfLines={1}>
              {it.name}
            </Text>
            <Text style={s.arrivedSum}>{formatMoney(it.sum)}</Text>
          </View>
        ))}
        {more > 0 && <Text style={s.small}>{t('tx.arrivedMore', { count: more })}</Text>}
      </View>
      <Text style={s.muted}>{t('tx.arrivedAsk')}</Text>
      <Button title={t('tx.replaceWithReceipt')} icon="qr" variant="primary" onPress={replace} style={{ marginTop: 6 }} />
      <Button title={t('tx.keepMine')} icon="check" onPress={() => keepByHand(tx.id)} />
    </Card>
  );
}

/**
 * Where the money went from or came to (wave 11); changed right here, the balances follow. Only once there are
 * accounts, or when the operation has one.
 */
function AccountRow({ tx }: { tx: Transaction }) {
  const { t } = useTranslation();
  const c = usePalette();
  const s = useStyles();
  const [picking, setPicking] = useState(false);
  const accounts = useDbQuery(listAccounts, ['accounts']);
  const account = accounts.find((a) => a.id === tx.accountId);
  if (!account && !accounts.some((a) => !a.archived)) return null;
  return (
    <>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <Tap highlight onPress={() => setPicking(true)} style={s.categoryRow}>
          {account ? <EmojiTile emoji={account.icon} size={40} /> : <Icon name="wallet" size={24} color={c.muted} />}
          <View style={{ flex: 1 }}>
            <Text style={s.meta}>{t('accounts.pick')}</Text>
            <Text style={[s.itemName, !account && { color: c.muted }]}>{account?.name ?? t('accounts.none')}</Text>
          </View>
          <Icon name="chevronRight" size={22} color={c.faint} />
        </Tap>
      </Card>
      <AccountPicker
        visible={picking}
        kind={spendKind(tx.kind)}
        value={tx.accountId}
        onPick={(accountId) => setTransactionAccount(tx.id, accountId)}
        onClose={() => setPicking(false)}
      />
    </>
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

function pageOnly(qrUrl: string): boolean {
  try {
    return needsPage(parseQrUrl(qrUrl));
  } catch {
    return false;
  }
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
    arrivedRow: { flexDirection: 'row', gap: 12 },
    arrivedName: { ...t.subhead, color: c.text, flex: 1 },
    arrivedSum: { ...t.subhead, color: c.text, fontVariant: ['tabular-nums'] },
    noteText: { ...t.body, color: c.text, marginTop: 8 },
    categoryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
    noteInput: { ...t.subhead, color: c.text, backgroundColor: c.surfaceAlt, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, marginTop: 8 },
    total: { ...t.display, color: c.text, marginTop: 8, fontVariant: ['tabular-nums'] },
    statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    skeleton: { backgroundColor: c.surfaceAlt, borderRadius: 6 },
    skeletonRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 16 },
    statusTitle: { ...t.callout, fontWeight: '600', color: c.warning },
    warn: { ...t.footnote, color: c.warning },
    itemsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
    section: { ...t.subhead, fontWeight: '600', color: c.muted },
    link: { ...t.subhead, fontWeight: '600', color: c.accent },
    // a quiet secondary action: text only (a category icon here looked like the item type rows)
    allOne: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: c.surface },
    allOneText: { ...t.footnote, fontWeight: '600', color: c.text },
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
    // sums in the items' column: the remove button (18 + 2 × 8) and its gap stand to the right of it
    adjRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 60, paddingRight: 58, paddingVertical: 10 },
    adjName: { ...t.subhead, color: c.muted, flex: 1 },
    adjSum: { ...t.subhead, color: c.muted, fontVariant: ['tabular-nums'] },
    adjTotal: { color: c.text, fontWeight: '600' },
  }),
);
