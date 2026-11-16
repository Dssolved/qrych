import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';

import { BottomSheet } from '@/components/BottomSheet';
import { CategoryPicker } from '@/components/CategoryPicker';
import { OperationRow } from '@/components/OperationRow';
import { Tap } from '@/components/Tap';
import { TextDialog } from '@/components/TextDialog';
import { Button, Card } from '@/components/ui';
import {
  cancelledPurchase,
  type InboxEntry,
  inboxEntries,
  recordPush,
  refundCandidates,
  refundPush,
  skipPush,
  undoPush,
  waitingPurchase,
} from '@/db/inbox';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useLocale } from '@/i18n';
import { formatDateTime, formatDay } from '@/lib/dates';
import { formatMoney, toTiyn } from '@/lib/money';
import { makeStyles, usePalette } from '@/lib/theme';
import { showUndo } from '@/lib/undo';

const ease = LinearTransition.duration(220);

/**
 * Kaspi pushes waiting for the user's word (DECISIONS «Пуши Kaspi: Входящие, всё с подтверждением»):
 * nothing is written without a press, every press can be undone from the banner.
 */
export default function InboxScreen() {
  const { t } = useTranslation();
  const s = useStyles();
  const entries = useDbQuery(inboxEntries, ['bank_notifications', 'category_rules', 'transactions']);
  // what is being picked: a category for an entry (and then what to do with it), or the purchase money came back for
  const [picking, setPicking] = useState<{ entry: InboxEntry; kind: Kind; then: (categoryId: number) => void } | null>(null);
  const [refunding, setRefunding] = useState<InboxEntry | null>(null);

  return (
    <>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        {entries.length === 0 && <Text style={s.empty}>{t('inbox.empty')}</Text>}
        {entries.map((entry) => (
          <Animated.View key={entry.id} layout={ease} exiting={FadeOut.duration(180)}>
            <EntryCard
              entry={entry}
              onPick={(kind, then) => setPicking({ entry, kind, then })}
              onRefund={() => setRefunding(entry)}
            />
          </Animated.View>
        ))}
      </ScrollView>
      <CategoryPicker
        visible={!!picking}
        kind={picking?.kind ?? 'expense'}
        selectedId={picking?.entry.suggested ?? null}
        onClose={() => setPicking(null)}
        onPick={(categoryId) => {
          const then = picking?.then;
          setPicking(null);
          then?.(categoryId);
        }}
      />
      <RefundSheet entry={refunding} onClose={() => setRefunding(null)} />
    </>
  );
}

const done = (text: string, ...ids: number[]) => showUndo(text, () => ids.forEach(undoPush));

function EntryCard({ entry, onPick, onRefund }: { entry: InboxEntry; onPick: (kind: Kind, then: (categoryId: number) => void) => void; onRefund: () => void }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const c = usePalette();
  const s = useStyles();
  const cats = useCategories();
  const { push } = entry;
  // the category the purchase will go to: last time's for this shop until the user picks another
  const [categoryId, setCategoryId] = useState<number | null>(entry.suggested);
  const [amount, setAmount] = useState(push.amount);
  const [editingAmount, setEditingAmount] = useState(false);

  const income = push.kind === 'transfer' || push.kind === 'bank';
  // an unknown push: which way the money went is the user's answer, so the amount has no sign or color yet
  const neutral = push.kind === 'unknown';
  const label = {
    purchase: t('inbox.purchase'),
    cancel: t('inbox.cancel'),
    transfer: t('inbox.transfer'),
    bank: t('inbox.bank'),
    transit: t('inbox.transit'),
    unknown: t('inbox.unknown'),
  }[push.kind];
  const title =
    push.kind === 'purchase' || push.kind === 'cancel'
      ? push.merchant || label
      : push.kind === 'transfer'
        ? push.from
        : push.kind === 'bank'
          ? t('inbox.fromBank')
          : push.kind === 'transit'
            ? t('inbox.onay')
            : (entry.title ?? label);

  const record = (category: number, kind?: Kind) => {
    if (recordPush(entry.id, category, { amount, kind }) != null) done(t('inbox.recorded'), entry.id);
  };
  const skip = (...more: number[]) => {
    skipPush(entry.id, ...more);
    done(t('inbox.skipped'), entry.id, ...more);
  };

  // a cancel: the purchase it takes back, or the purchase still waiting here
  const found = push.kind === 'cancel' ? cancelledPurchase(push.merchant, push.amount, entry.postedAt) : null;
  const waiting = push.kind === 'cancel' && !found ? waitingPurchase(entry.id, push.merchant, push.amount) : null;

  const detail =
    push.kind === 'purchase' || push.kind === 'cancel'
      ? push.foreign
      : push.kind === 'transit'
        ? t('inbox.transitHint')
        : push.kind === 'unknown'
          ? push.text
          : null;

  return (
    <Card style={s.card}>
      <Text style={s.meta}>{`${label} · ${formatDateTime(entry.postedAt, loc)}`}</Text>
      <View style={s.top}>
        <Text style={s.title} numberOfLines={2}>
          {title}
        </Text>
        <Tap disabled={push.kind !== 'transit'} onPress={() => setEditingAmount(true)} hitSlop={8}>
          <Text style={[s.amount, { color: neutral ? c.text : income || push.kind === 'cancel' ? c.income : c.expense }, push.kind === 'transit' && s.editable]}>
            {formatMoney(neutral || income || push.kind === 'cancel' ? amount : -amount, { sign: !neutral && (income || push.kind === 'cancel') })}
          </Text>
        </Tap>
      </View>
      {!!detail && <Text style={s.detail}>{detail}</Text>}

      {push.kind === 'cancel' && (
        <Text style={s.detail}>
          {found ? t('inbox.foundPurchase', { date: formatDay(found.occurredAt, loc), sum: formatMoney(found.total) }) : waiting ? t('inbox.waitingPurchase') : t('inbox.noPurchase')}
        </Text>
      )}

      {(push.kind === 'purchase' || push.kind === 'transit') && (
        <Tap highlight onPress={() => onPick('expense', setCategoryId)} style={s.category}>
          <Text style={[s.categoryText, categoryId == null && { color: c.accent }]} numberOfLines={1}>
            {categoryId != null ? `${cats.icon(categoryId)} ${cats.fullName(categoryId)}` : t('inbox.pickCategory')}
          </Text>
        </Tap>
      )}

      <View style={s.buttons}>
        {push.kind === 'purchase' || push.kind === 'transit' ? (
          <>
            <Button title={t('inbox.skip')} onPress={() => skip()} style={s.button} />
            <Button title={t('inbox.record')} variant="primary" disabled={categoryId == null} onPress={() => categoryId != null && record(categoryId)} style={s.button} />
          </>
        ) : push.kind === 'cancel' ? (
          <>
            <Button title={waiting ? t('inbox.skipBoth') : t('inbox.skip')} onPress={() => (waiting ? skip(waiting) : skip())} style={s.button} />
            {found && (
              <Button
                title={t('inbox.removePurchase')}
                variant="primary"
                onPress={() => {
                  if (refundPush(entry.id, found.id) != null) done(t('inbox.refunded'), entry.id);
                }}
                style={s.button}
              />
            )}
          </>
        ) : push.kind === 'transfer' ? (
          <View style={s.column}>
            <Button title={t('inbox.gaveBack')} variant="primary" onPress={onRefund} />
            <View style={s.buttons}>
              <Button title={t('inbox.skip')} onPress={() => skip()} style={s.button} />
              <Button title={t('inbox.income')} onPress={() => onPick('income', (id) => record(id))} style={s.button} />
            </View>
          </View>
        ) : push.kind === 'bank' ? (
          <>
            <Button title={t('inbox.ownTransfer')} onPress={() => skip()} style={s.button} />
            <Button title={t('inbox.income')} variant="primary" onPress={() => onPick('income', (id) => record(id))} style={s.button} />
          </>
        ) : (
          <View style={s.column}>
            <View style={s.buttons}>
              <Button title={t('inbox.expense')} onPress={() => onPick('expense', (id) => record(id, 'expense'))} style={s.button} />
              <Button title={t('inbox.income')} onPress={() => onPick('income', (id) => record(id, 'income'))} style={s.button} />
            </View>
            <Button title={t('inbox.skip')} onPress={() => skip()} />
          </View>
        )}
      </View>

      {editingAmount && (
        <TextDialog
          title={t('inbox.amountTitle')}
          initial={String(amount / 100)}
          keyboardType="decimal-pad"
          onClose={() => setEditingAmount(false)}
          onSave={(value) => {
            try {
              const v = toTiyn(value);
              if (v > 0) setAmount(v);
            } catch {
              // not an amount: the fare stays
            }
          }}
        />
      )}
    </Card>
  );
}

/** «За какую покупку вернули?»: purchases of at least the amount in the two weeks before, the closest sums first. */
function RefundSheet({ entry, onClose }: { entry: InboxEntry | null; onClose: () => void }) {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const push = entry?.push;
  const amount = push && push.kind === 'transfer' ? push.amount : 0;
  const candidates = useDbQuery(() => (entry ? refundCandidates(amount, entry.postedAt) : []), ['transactions'], entry?.id ?? 0);
  return (
    <BottomSheet visible={!!entry} onClose={onClose}>
      <Text style={s.sheetTitle}>{t('inbox.pickPurchase')}</Text>
      {push?.kind === 'transfer' && <Text style={s.sheetHint}>{t('inbox.pickPurchaseHint', { sum: formatMoney(push.amount), from: push.from })}</Text>}
      {candidates.length === 0 && <Text style={s.detail}>{t('inbox.noCandidates')}</Text>}
      {candidates.map((p, i) => (
        <OperationRow
          key={p.id}
          source="manual"
          categoryId={p.categoryId}
          name={p.name ?? ''}
          meta={formatDay(p.occurredAt, loc)}
          amount={formatMoney(-p.total)}
          divider={i > 0}
          onPress={() => {
            if (!entry) return;
            const id = entry.id;
            onClose();
            if (refundPush(id, p.id) != null) done(t('inbox.refunded'), id);
          }}
        />
      ))}
    </BottomSheet>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 48 },
    empty: { ...t.subhead, color: c.muted, textAlign: 'center', marginTop: 48, paddingHorizontal: 24 },
    card: { gap: 8 },
    meta: { ...t.footnote, color: c.muted },
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    title: { ...t.headline, color: c.text, flex: 1 },
    amount: { ...t.headline, fontVariant: ['tabular-nums'] },
    editable: { textDecorationLine: 'underline' },
    detail: { ...t.subhead, color: c.muted },
    category: { alignSelf: 'flex-start', borderRadius: 999, borderWidth: 1, borderColor: c.border, paddingHorizontal: 12, paddingVertical: 7, overflow: 'hidden' },
    categoryText: { ...t.subhead, color: c.text },
    buttons: { flexDirection: 'row', gap: 10, marginTop: 4 },
    button: { flex: 1 },
    column: { flex: 1, gap: 10 },
    sheetTitle: { ...t.headline, color: c.text },
    sheetHint: { ...t.footnote, color: c.muted, marginBottom: 8 },
  }),
);
