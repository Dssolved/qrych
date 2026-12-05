import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { ACCOUNT_ROW_HEIGHT, AccountRow } from '@/components/AccountRow';
import { SortableList, useDragScrollLock } from '@/components/SortableList';
import { Button, Card } from '@/components/ui';
import { accountBalances, listAccounts, reorderAccounts } from '@/db/accounts';
import { useDbQuery } from '@/db/useDbQuery';
import { openScreen } from '@/lib/nav';
import { makeStyles } from '@/lib/theme';

/** Settings → Accounts (wave 11, docs/ACCOUNTS.md): set up once, then used in operations. */
export default function AccountsScreen() {
  const { t } = useTranslation();
  const s = useStyles();
  const { dragging, scrollProps } = useDragScrollLock();
  const list = useDbQuery(listAccounts, ['accounts']);
  const balances = useDbQuery(accountBalances, ['accounts', 'transactions']);

  const active = list.filter((a) => !a.archived);
  const archived = list.filter((a) => a.archived);
  const open = (id: number | 'new') => openScreen({ pathname: '/accounts/[id]', params: { id: String(id) } });

  return (
    <Animated.ScrollView animatedProps={scrollProps} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={s.content}>
      {list.length === 0 && <Text style={s.empty}>{t('accounts.empty')}</Text>}

      {active.length > 0 && (
        <>
          <Card style={s.list}>
            <SortableList
              dragging={dragging}
              data={active}
              keyOf={(a) => a.id}
              rowHeight={ACCOUNT_ROW_HEIGHT}
              onReorder={reorderAccounts}
              renderRow={(account, handle) => <AccountRow account={account} balance={balances.get(account.id) ?? 0} handle={handle} onPress={() => open(account.id)} />}
            />
          </Card>
          {active.length > 1 && <Text style={s.hint}>{t('categories.dragHint')}</Text>}
        </>
      )}

      <Button title={t('accounts.add')} icon="add" variant={list.length === 0 ? 'primary' : 'secondary'} onPress={() => open('new')} />

      {archived.length > 0 && (
        <>
          <Text style={s.section}>{t('accounts.archived')}</Text>
          <Card style={s.list}>
            {archived.map((account) => (
              <View key={account.id} style={{ height: ACCOUNT_ROW_HEIGHT }}>
                <AccountRow account={account} balance={balances.get(account.id) ?? 0} onPress={() => open(account.id)} />
              </View>
            ))}
          </Card>
        </>
      )}
    </Animated.ScrollView>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    content: { padding: 16, gap: 12, paddingBottom: 40 },
    list: { padding: 0, overflow: 'hidden' },
    empty: { ...t.body, color: c.muted, marginVertical: 8 },
    hint: { ...t.footnote, color: c.muted, textAlign: 'center' },
    section: { ...t.headline, color: c.text, marginTop: 8 },
  }),
);
