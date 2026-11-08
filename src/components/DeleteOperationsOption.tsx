import { StyleSheet, Text, View } from 'react-native';

import { makeStyles } from '@/lib/theme';

import { Tap } from './Tap';
import { Toggle } from './ui';

/** The choice in a delete sheet: whether the operations go too. */
export function DeleteOperationsOption({ title, hint, value, onChange }: { title: string; hint: string; value: boolean; onChange: (value: boolean) => void }) {
  const s = useStyles();
  return (
    <Tap highlight onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} style={s.option}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text style={s.title}>{title}</Text>
        <Text style={s.hint}>{hint}</Text>
      </View>
      <Toggle value={value} />
    </Tap>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    option: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: c.surface, borderRadius: 14, padding: 14, overflow: 'hidden' },
    title: { ...t.callout, fontWeight: '600', color: c.text },
    hint: { ...t.footnote, color: c.muted },
  }),
);
