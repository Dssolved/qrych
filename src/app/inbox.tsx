import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';

import { BottomSheet } from '@/components/BottomSheet';
import { CategoryPicker } from '@/components/CategoryPicker';
import { Icon, type IconName } from '@/components/Icon';
import { OperationRow } from '@/components/OperationRow';
import { Tap } from '@/components/Tap';
import { TextDialog } from '@/components/TextDialog';
import { Card } from '@/components/ui';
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
import { listAccounts } from '@/db/accounts';
import type { Kind } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useCategories } from '@/hooks/useCategories';
import { useLocale } from '@/i18n';
import { formatDate, formatDay, fromLocalIso } from '@/lib/dates';
import { formatMoney, toTiyn } from '@/lib/money';
import { categoryColor, makeStyles, usePalette } from '@/lib/theme';
import { openScreen } from '@/lib/nav';
import { showUndo } from '@/lib/undo';

const ease = LinearTransition.duration(220);

/**
 * Kaspi pushes waiting for the user's word (DECISIONS «Пуши Kaspi: Входящие, всё с подтверждением»):
 * nothing is written without a press, every press can be undone from the banner. Grouped by day like
 * the operations list; each kind of push has its own sign, so a purchase, a cancel and a transfer
 * read apart at a glance.
 */
export default function InboxScreen() {
  const { t } = useTranslation();
  const loc = useLocale();
  const s = useStyles();
  const entries = useDbQuery(inboxEntries, ['bank_notifications', 'category_rules', 'transactions']);
  // what is being picked: a category for an entry (and then what to do with it), or the purchase money came back for
  const [picking, setPicking] = useState<{ entry: InboxEntry; kind: Kind; then: (categoryId: number) => void } | null>(null);
  const [refunding, setRefunding] = useState<InboxEntry | null>(null);

  const days: { day: string; list: InboxEntry[] }[] = [];
  for (const entry of entries) {
    const day = entry.postedAt.slice(0, 10);
    if (days.at(-1)?.day !== day) days.push({ day, list: [] });
    days.at(-1)!.list.push(entry);
  }
  const dayTitle = (day: string) => {
    const d = new Date();
    const iso = () => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (day === iso()) return t('add.today');
    d.setDate(d.getDate() - 1);
    if (day === iso()) return t('add.yesterday');
    return formatDay(day, loc);
  };

  return (
    <>
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
        {entries.length === 0 && <Text style={s.empty}>{t('inbox.empty')}</Text>}
        {days.map(({ day, list }) => (
          <Animated.View key={day} layout={ease} style={s.day}>
            <Text style={s.dayTitle}>{dayTitle(day)}</Text>
            {list.map((entry) => (
              <Animated.View key={entry.id} layout={ease} exiting={FadeOut.duration(180)}>
                <EntryCard entry={entry} onPick={(kind, then) => setPicking({ entry, kind, then })} onRefund={() => setRefunding(entry)} />
              </Animated.View>
            ))}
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

/** How each kind of push looks: its sign, the tint behind it (from the category palette), its word. */
function useLook(entry: InboxEntry, categoryId: number | null): { icon: IconName; color: { color: string; tint: string }; label: string } {
  const { t } = useTranslation();
  const c = usePalette();
  const cats = useCategories();
  const tint = (key: string) => categoryColor(c, key);
  const { push } = entry;
  switch (push.kind) {
    case 'purchase':
      return { icon: 'pushPurchase', color: tint(cats.colorKey(categoryId) ?? 'other'), label: t('inbox.purchase') };
    case 'transit':
      return { icon: 'pushTransit', color: tint(cats.colorKey(categoryId) ?? 'transport'), label: t('inbox.transit') };
    case 'cancel':
      return { icon: 'pushCancel', color: tint('income.salary'), label: t('inbox.cancel') };
    case 'transfer':
      // money in is green, whatever brought it: the sign tells them apart
      return { icon: 'person', color: tint('income.salary'), label: t('inbox.transfer') };
    case 'bank':
      return { icon: 'pushBank', color: tint('income.salary'), label: t('inbox.bank') };
    case 'interest':
      return { icon: 'pushDeposit', color: tint('income.deposit'), label: t('inbox.interest') };
    default:
      // the notification's own title is the card's title; the word under it says no template read it
      return /депозит/i.test(entry.title ?? '')
        ? { icon: 'pushDeposit', color: tint('income.deposit'), label: t('inbox.unknown') }
        : { icon: 'pushOther', color: tint('other'), label: t('inbox.unknown') };
  }
}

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
  const look = useLook(entry, categoryId);

  // money in: a transfer, a top-up, a cancel (the purchase's money back); an unknown push is the user's answer
  const moneyIn = push.kind === 'transfer' || push.kind === 'bank' || push.kind === 'cancel' || push.kind === 'interest';
  // a deposit's money only comes in or moves between one's own accounts: no «Расход» for it
  const deposit = /депозит/i.test(entry.title ?? '');
  const neutral = push.kind === 'unknown';
  const title =
    push.kind === 'purchase' || push.kind === 'cancel'
      ? push.merchant || look.label
      : push.kind === 'transfer'
        ? push.from
        : push.kind === 'bank'
          ? t('inbox.fromBank')
          : push.kind === 'transit'
            ? t('inbox.onay')
            : (entry.title ?? look.label);
  const time = entry.postedAt.slice(11, 16);
  const meta = push.kind === 'transit' ? `${look.label} · ${time} · ${t('inbox.fare')}` : `${look.label} · ${time}`;

  const record = (category: number, kind?: Kind) => {
    if (recordPush(entry.id, category, { amount, kind }) != null) done(t('inbox.recorded'), entry.id);
  };
  // «Свой перевод»: with accounts it is written as a transfer (wave 11) — the screen opens with the push's amount and
  // time; without accounts there is nowhere for it to go, and the push just leaves the Inbox as before
  const hasAccounts = useDbQuery(() => listAccounts().some((a) => !a.archived), ['accounts']);
  const ownTransfer = () =>
    hasAccounts
      ? openScreen({ pathname: '/transfer', params: { push: String(entry.id), amount: String(amount), at: entry.postedAt } })
      : skip();
  const skip = (...more: number[]) => {
    skipPush(entry.id, ...more);
    done(t('inbox.skipped'), entry.id, ...more);
  };

  // a cancel: the purchase it takes back, or the purchase still waiting here. Read through useDbQuery: the
  // React Compiler keeps a plain call's answer while its arguments stay the same, and a purchase recorded
  // a moment ago would not be seen
  const { found, waiting } = useDbQuery(
    () => {
      if (push.kind !== 'cancel') return { found: null, waiting: null };
      const purchase = cancelledPurchase(push.merchant, push.amount, entry.postedAt);
      return { found: purchase, waiting: purchase ? null : waitingPurchase(entry.id, push.merchant, push.amount) };
    },
    ['transactions', 'bank_notifications'],
    entry.id,
  );

  const amountText = formatMoney(neutral || moneyIn ? amount : -amount, { sign: moneyIn });
  const amountColor = neutral ? c.text : moneyIn ? c.income : c.expense;
  const foreign = (push.kind === 'purchase' || push.kind === 'cancel') && push.foreign ? push.foreign : null;

  return (
    <Card style={s.card}>
      <View style={s.head}>
        <View style={[s.tile, { backgroundColor: look.color.tint }]}>
          <Icon name={look.icon} size={22} color={look.color.color} />
        </View>
        <View style={s.headText}>
          <Text style={s.title} numberOfLines={2}>
            {title}
          </Text>
          <Text style={s.meta} numberOfLines={1}>
            {meta}
          </Text>
        </View>
        <View style={s.amountBox}>
          {push.kind === 'transit' ? (
            <Tap onPress={() => setEditingAmount(true)} hitSlop={10} style={s.amountEdit} accessibilityLabel={t('inbox.amountTitle')}>
              <Text style={[s.amount, { color: amountColor }]}>{amountText}</Text>
              <Icon name="edit" size={14} color={c.faint} />
            </Tap>
          ) : (
            <Text style={[s.amount, { color: amountColor }]}>{amountText}</Text>
          )}
          {foreign != null && <Text style={s.foreign}>{foreign}</Text>}
        </View>
      </View>

      {push.kind === 'unknown' && <Text style={s.raw}>{push.text}</Text>}

      {push.kind === 'cancel' && (
        <View style={s.note}>
          <Icon name={found ? 'pushPurchase' : 'pending'} size={16} color={c.muted} />
          <Text style={s.noteText}>
            {found ? t('inbox.foundPurchase', { date: formatDate(fromLocalIso(found.occurredAt), { day: 'numeric', month: 'long' }, loc), sum: formatMoney(found.total) }) : waiting ? t('inbox.waitingPurchase') : t('inbox.noPurchase')}
          </Text>
        </View>
      )}

      {(push.kind === 'purchase' || push.kind === 'transit') && (
        <Tap highlight onPress={() => onPick('expense', setCategoryId)} style={s.category}>
          <Text style={s.categoryLabel}>{t('inbox.category')}</Text>
          <Text style={[s.categoryValue, categoryId == null && { color: c.accent }]} numberOfLines={1}>
            {categoryId != null ? `${cats.icon(categoryId)} ${cats.fullName(categoryId)}` : t('inbox.pickCategory')}
          </Text>
          <Icon name="chevronRight" size={18} color={c.faint} />
        </Tap>
      )}

      <View style={s.actions}>
        {push.kind === 'purchase' || push.kind === 'transit' ? (
          <>
            <Action title={t('inbox.skip')} quiet onPress={() => skip()} />
            <Action title={t('inbox.record')} primary disabled={categoryId == null} onPress={() => categoryId != null && record(categoryId)} />
          </>
        ) : push.kind === 'cancel' ? (
          <>
            <Action title={waiting ? t('inbox.skipBoth') : t('inbox.skip')} quiet={!!found} onPress={() => (waiting ? skip(waiting) : skip())} />
            {found && (
              <Action
                title={t('inbox.removePurchase')}
                primary
                onPress={() => {
                  if (refundPush(entry.id, found.id) != null) done(t('inbox.refunded'), entry.id);
                }}
              />
            )}
          </>
        ) : push.kind === 'transfer' ? (
          <>
            <Action title={t('inbox.skip')} quiet onPress={() => skip()} />
            <Action title={t('inbox.income')} onPress={() => onPick('income', (id) => record(id))} />
            <Action title={t('inbox.gaveBack')} primary onPress={onRefund} />
          </>
        ) : push.kind === 'interest' || (push.kind === 'unknown' && deposit) ? (
          <>
            <Action title={push.kind === 'interest' ? t('inbox.skip') : t('inbox.ownTransfer')} quiet onPress={() => (push.kind === 'interest' ? skip() : ownTransfer())} />
            <Action title={t('inbox.income')} primary onPress={() => onPick('income', (id) => record(id, 'income'))} />
          </>
        ) : push.kind === 'bank' ? (
          <>
            <Action title={t('inbox.ownTransfer')} quiet onPress={ownTransfer} />
            <Action title={t('inbox.income')} primary onPress={() => onPick('income', (id) => record(id))} />
          </>
        ) : (
          <>
            <Action title={t('inbox.skip')} quiet onPress={() => skip()} />
            <Action title={t('inbox.expense')} onPress={() => onPick('expense', (id) => record(id, 'expense'))} />
            <Action title={t('inbox.income')} onPress={() => onPick('income', (id) => record(id, 'income'))} />
          </>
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

/** A compact card button: primary — the main answer, quiet — no fill (skipping is the least of the answers). */
function Action({ title, primary, quiet, disabled, onPress }: { title: string; primary?: boolean; quiet?: boolean; disabled?: boolean; onPress: () => void }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      scaleTo={0.96}
      accessibilityRole="button"
      style={[s.action, quiet ? s.actionQuiet : primary ? [s.actionFill, { backgroundColor: c.accent }] : [s.actionFill, s.actionPlain], disabled && s.disabled]}>
      <Text style={[s.actionText, { color: primary ? c.onAccent : quiet ? c.muted : c.text }]} numberOfLines={1}>
        {title}
      </Text>
    </Tap>
  );
}

/** «За какую покупку вернули?»: purchases of at least the amount in the two weeks before, the closest sums first. */
function RefundSheet({ entry, onClose }: { entry: InboxEntry | null; onClose: () => void }) {
  const { t } = useTranslation();
  const cats = useCategories();
  const loc = useLocale();
  const s = useStyles();
  const push = entry?.push;
  const amount = push && push.kind === 'transfer' ? push.amount : 0;
  const candidates = useDbQuery(() => (entry ? refundCandidates(amount, entry.postedAt) : []), ['transactions'], entry?.id ?? 0);
  return (
    <BottomSheet visible={!!entry} onClose={onClose}>
      <Text style={s.sheetTitle}>{t('inbox.pickPurchase')}</Text>
      {push?.kind === 'transfer' && <Text style={s.sheetHint}>{t('inbox.pickPurchaseHint', { sum: formatMoney(push.amount), from: push.from })}</Text>}
      {candidates.length === 0 && <Text style={s.noteText}>{t('inbox.noCandidates')}</Text>}
      {candidates.map((p, i) => (
        <OperationRow
          key={p.id}
          source={p.source}
          categoryId={p.categoryId}
          name={p.name ?? cats.fullName(p.categoryId)}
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
    content: { padding: 16, gap: 20, paddingBottom: 48 },
    empty: { ...t.subhead, color: c.muted, textAlign: 'center', marginTop: 48, paddingHorizontal: 24 },
    day: { gap: 10 },
    dayTitle: { ...t.footnote, fontWeight: '600', color: c.muted, marginLeft: 4 },
    card: { gap: 12, padding: 14 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    tile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
    headText: { flex: 1, gap: 2 },
    title: { ...t.callout, fontWeight: '600', color: c.text },
    meta: { ...t.caption, color: c.muted },
    amountBox: { alignItems: 'flex-end', gap: 2 },
    amountEdit: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    amount: { ...t.callout, fontWeight: '700', fontVariant: ['tabular-nums'] },
    foreign: { ...t.caption, color: c.muted, fontVariant: ['tabular-nums'] },
    raw: { ...t.footnote, color: c.muted, backgroundColor: c.surfaceAlt, borderRadius: 10, padding: 10 },
    note: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surfaceAlt, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
    noteText: { ...t.footnote, color: c.muted, flexShrink: 1 },
    category: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: c.surfaceAlt, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden' },
    categoryLabel: { ...t.footnote, color: c.muted },
    categoryValue: { ...t.subhead, color: c.text, flex: 1, textAlign: 'right' },
    actions: { flexDirection: 'row', gap: 8 },
    action: { height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14 },
    actionFill: { flex: 1 },
    actionPlain: { backgroundColor: c.surfaceAlt },
    actionQuiet: { paddingHorizontal: 10 },
    actionText: { ...t.subhead, fontWeight: '600' },
    disabled: { opacity: 0.45 },
    sheetTitle: { ...t.headline, color: c.text },
    sheetHint: { ...t.footnote, color: c.muted, marginBottom: 8 },
  }),
);
