import { Pressable, StyleSheet, Text, View } from 'react-native';

import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'] as const;

/**
 * In-app number pad: no system keyboard, no text cursor, no stray "-" or space keys.
 * Works on a plain string like "1250,5"; at most two digits after the comma.
 */
export function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const s = useStyles();
  const c = usePalette();

  const press = (key: (typeof KEYS)[number]) => {
    if (key === '⌫') return onChange(value.slice(0, -1));
    if (key === ',') return value.includes(',') ? undefined : onChange((value || '0') + ',');
    const [whole, frac] = value.split(',');
    if (frac !== undefined && frac.length >= 2) return;
    if (frac === undefined && whole.replace(/^0/, '').length >= 9) return;
    onChange(value === '0' ? key : value + key);
  };

  return (
    <View style={s.grid}>
      {KEYS.map((key) => (
        <Pressable
          key={key}
          onPress={() => press(key)}
          onLongPress={key === '⌫' ? () => onChange('') : undefined}
          style={({ pressed }) => [s.key, pressed && { backgroundColor: c.pressed }]}>
          {key === '⌫' ? <Icon name="backspace" size={24} color={c.text} /> : <Text style={s.keyText}>{key}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

/** "1250,5" -> "1 250,5" for display */
export function formatAmountInput(v: string) {
  const [whole, frac] = v.split(',');
  const grouped = (whole || '0').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return frac !== undefined ? `${grouped},${frac}` : grouped;
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    grid: { flexDirection: 'row', flexWrap: 'wrap' },
    key: { width: '33.333%', height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
    keyText: { color: c.text, fontSize: 26, fontWeight: '500' },
  }),
);
