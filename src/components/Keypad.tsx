import * as Haptics from 'expo-haptics';
import { StyleSheet, Text, View } from 'react-native';

import { type CalcKey, pressKey } from '@/lib/calc';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';

type Key = CalcKey | 'enter';

const ROWS: Key[][] = [
  ['1', '2', '3', '⌫'],
  ['4', '5', '6', '+'],
  ['7', '8', '9', '−'],
  ['00', '0', ',', 'enter'],
];

// rarely needed operators sit on long presses: + → ×, − → ÷
const LONG: Partial<Record<Key, CalcKey>> = { '+': '×', '−': '÷' };

/**
 * In-app number pad with a small calculator: no system keyboard, no text cursor.
 * Edits an expression string (see lib/calc.ts); long press on ⌫ clears it, ↵ moves on.
 */
export function Keypad({
  value,
  onChange,
  onEnter,
}: {
  value: string;
  /** the new expression and the key that made it (a long press on ⌫ clears with no key) */
  onChange: (v: string, key?: CalcKey) => void;
  onEnter: () => void;
}) {
  const s = useStyles();
  const c = usePalette();

  const press = (key: CalcKey) => {
    Haptics.selectionAsync();
    onChange(pressKey(value, key), key);
  };

  return (
    <View style={s.grid}>
      {ROWS.map((row, r) => (
        <View key={r} style={s.row}>
          {row.map((key) => {
            if (key === 'enter') {
              return (
                <Tap key={key} highlight onPress={onEnter} style={[s.key, s.side, s.enter]}>
                  <Icon name="check" size={26} color={c.onAccent} />
                </Tap>
              );
            }
            const side = row.indexOf(key) === 3;
            const long = LONG[key];
            return (
              <Tap
                key={key}
                highlight
                onPress={() => press(key)}
                onLongPress={key === '⌫' ? () => onChange('') : long ? () => press(long) : undefined}
                delayLongPress={350}
                style={[s.key, side && s.side]}>
                {key === '⌫' ? (
                  <Icon name="backspace" size={24} color={c.text} />
                ) : (
                  <View style={s.label}>
                    <Text style={[s.keyText, side && s.opText]}>{key}</Text>
                    {long && <Text style={s.hint}>{long}</Text>}
                  </View>
                )}
              </Tap>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    grid: { gap: 4 },
    row: { flexDirection: 'row', gap: 4 },
    key: { flex: 1, height: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 14, overflow: 'hidden' },
    side: { flex: 0.8, backgroundColor: c.surfaceAlt },
    enter: { backgroundColor: c.accent },
    label: { alignItems: 'center' },
    keyText: { ...t.key, color: c.text },
    opText: { ...t.key, color: c.accent },
    // the long-press operator, small under the main one
    hint: { ...t.micro, color: c.faint, marginTop: -4 },
  }),
);
