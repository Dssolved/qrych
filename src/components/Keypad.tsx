import { StyleSheet, Text, View } from 'react-native';

import { type CalcKey, pressKey } from '@/lib/calc';
import { makeStyles, usePalette } from '@/lib/theme';

import { Icon } from './Icon';
import { Tap } from './Tap';

const ROWS: CalcKey[][] = [
  ['1', '2', '3', '+'],
  ['4', '5', '6', '−'],
  ['7', '8', '9', '×'],
  [',', '0', '⌫', '÷'],
];

/**
 * In-app number pad with a small calculator: no system keyboard, no text cursor.
 * Edits an expression string (see lib/calc.ts); long press on ⌫ clears it.
 */
export function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const s = useStyles();
  const c = usePalette();

  return (
    <View style={s.grid}>
      {ROWS.map((row, r) => (
        <View key={r} style={s.row}>
          {row.map((key) => {
            const op = row.indexOf(key) === 3;
            return (
              <Tap
                key={key}
                highlight
                scaleTo={0.92}
                onPress={() => onChange(pressKey(value, key))}
                onLongPress={key === '⌫' ? () => onChange('') : undefined}
                style={[s.key, op && s.opKey]}>
                {key === '⌫' ? (
                  <Icon name="backspace" size={24} color={c.text} />
                ) : (
                  <Text style={[s.keyText, op && s.opText]}>{key}</Text>
                )}
              </Tap>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) =>
  StyleSheet.create({
    grid: { gap: 4 },
    row: { flexDirection: 'row', gap: 4 },
    key: { flex: 1, height: 54, alignItems: 'center', justifyContent: 'center', borderRadius: 14, overflow: 'hidden' },
    opKey: { flex: 0.7, backgroundColor: c.surfaceAlt },
    keyText: { color: c.text, fontSize: 26, fontWeight: '500' },
    opText: { color: c.accent, fontSize: 24 },
  }),
);
