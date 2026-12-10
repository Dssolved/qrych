import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { categoryColor, usePalette } from '@/lib/theme';

import { Icon } from './Icon';

/**
 * Line icon of a receipt with a QR corner and a torn edge — the app logo drawn in the 24-dp
 * outline style of the Material Symbols around it.
 */
export function ReceiptGlyph({ size = 24, color }: { size?: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-2.33-1.5-2.34 1.5L12 19.5 9.67 21l-2.34-1.5L5 21Z"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Rect x={8} y={6} width={5} height={5} rx={1.2} stroke={color} strokeWidth={1.6} />
      <Rect x={9.9} y={7.9} width={1.2} height={1.2} fill={color} />
      <Path d="M15.5 7.5h1M8.5 14.5h7M8.5 17h4" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/**
 * A receipt's tile in the list: the receipt glyph on the tint of its main category, like EmojiTile. The glyph fills
 * most of the tile: at half its size it read as a speck beside the emoji of other rows (Артём, 2026-12-09).
 * `arrived`: a receipt laid out by hand whose OFD receipt came and waits for the user's word — a dot in the corner.
 */
export function ReceiptTile({ colorKey, size = 40, arrived = false }: { colorKey?: string | null; size?: number; arrived?: boolean }) {
  const c = usePalette();
  const cat = colorKey ? categoryColor(c, colorKey) : null;
  const dot = Math.round(size * 0.3);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: cat?.tint ?? c.surfaceAlt,
        // receipts stand out from single operations in the list
        borderWidth: 1,
        borderColor: cat?.color ?? c.muted,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <ReceiptGlyph size={size * 0.72} color={cat?.color ?? c.muted} />
      {arrived && (
        <View
          style={{
            position: 'absolute',
            top: -dot / 3,
            right: -dot / 3,
            width: dot,
            height: dot,
            borderRadius: dot / 2,
            backgroundColor: c.warning,
            borderWidth: 2,
            borderColor: c.bg,
          }}
        />
      )}
    </View>
  );
}

/** A group's tile: its own violet from the palette, outlined like a receipt's, whatever its categories are. */
export function GroupTile({ size = 40 }: { size?: number }) {
  const c = usePalette();
  const { color, tint } = categoryColor(c, 'subs');
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.3,
        backgroundColor: tint,
        borderWidth: 1,
        borderColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <Icon name="group" size={size * 0.55} color={color} />
    </View>
  );
}
