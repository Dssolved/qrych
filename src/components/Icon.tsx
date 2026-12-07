import { type AndroidSymbol, SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

type SFSymbol = Extract<SymbolViewProps['name'], string>;

// Material Symbols on Android, SF Symbols on iOS.
const ICONS = {
  qr: { md: 'qr_code_scanner', sf: 'qrcode.viewfinder' },
  add: { md: 'add', sf: 'plus' },
  minus: { md: 'remove', sf: 'minus' },
  trash: { md: 'delete', sf: 'trash' },
  edit: { md: 'edit', sf: 'pencil' },
  chevronLeft: { md: 'chevron_left', sf: 'chevron.left' },
  chevronRight: { md: 'chevron_right', sf: 'chevron.right' },
  expand: { md: 'expand_more', sf: 'chevron.down' },
  collapse: { md: 'expand_less', sf: 'chevron.up' },
  close: { md: 'close', sf: 'xmark' },
  flashOn: { md: 'flashlight_on', sf: 'flashlight.on.fill' },
  flashOff: { md: 'flashlight_off', sf: 'flashlight.off.fill' },
  backspace: { md: 'backspace', sf: 'delete.left' },
  auto: { md: 'auto_awesome', sf: 'sparkles' },
  pending: { md: 'schedule', sf: 'clock' },
  warning: { md: 'warning', sf: 'exclamationmark.triangle' },
  refresh: { md: 'refresh', sf: 'arrow.clockwise' },
  share: { md: 'ios_share', sf: 'square.and.arrow.up' },
  check: { md: 'check', sf: 'checkmark' },
  drag: { md: 'drag_indicator', sf: 'line.3.horizontal' },
  archive: { md: 'archive', sf: 'archivebox' },
  unarchive: { md: 'unarchive', sf: 'tray.and.arrow.up' },
  category: { md: 'category', sf: 'square.grid.2x2' },
  hidden: { md: 'visibility_off', sf: 'eye.slash' },
  calendar: { md: 'calendar_today', sf: 'calendar' },
  history: { md: 'history', sf: 'clock.arrow.circlepath' },
  // a slice's tiles: its share, all time
  portion: { md: 'pie_chart', sf: 'chart.pie' },
  operations: { md: 'receipt_long', sf: 'list.bullet.rectangle' },
  allTime: { md: 'all_inclusive', sf: 'infinity' },
  note: { md: 'chat_bubble', sf: 'text.bubble' },
  place: { md: 'location_on', sf: 'mappin' },
  group: { md: 'stacks', sf: 'square.stack.3d.up' },
  done: { md: 'check_circle', sf: 'checkmark.circle.fill' },
  tag: { md: 'sell', sf: 'tag' },
  settings: { md: 'settings', sf: 'gearshape' },
  remove: { md: 'do_not_disturb_on', sf: 'minus.circle.fill' },
  person: { md: 'person', sf: 'person' },
  price: { md: 'payments', sf: 'banknote' },
  emoji: { md: 'add_reaction', sf: 'face.smiling' },
  inbox: { md: 'inbox', sf: 'tray' },
  wallet: { md: 'account_balance_wallet', sf: 'wallet.bifold' },
  transfer: { md: 'swap_horiz', sf: 'arrow.left.arrow.right' },
  // the Inbox's kinds of Kaspi pushes
  pushPurchase: { md: 'shopping_bag', sf: 'bag' },
  pushCancel: { md: 'undo', sf: 'arrow.uturn.backward' },
  pushBank: { md: 'account_balance', sf: 'building.columns' },
  pushTransit: { md: 'directions_bus', sf: 'bus' },
  pushDeposit: { md: 'savings', sf: 'banknote' },
  pushOther: { md: 'notifications', sf: 'bell' },
  keyboard: { md: 'keyboard', sf: 'keyboard' },
  keyboardHide: { md: 'keyboard_hide', sf: 'keyboard.chevron.compact.down' },
  // the Stats tab's tiles: usually by today, where it ends up, everyday, balance
  usualByDay: { md: 'event_upcoming', sf: 'calendar.badge.clock' },
  forecast: { md: 'flag', sf: 'flag' },
  everyday: { md: 'local_cafe', sf: 'cup.and.saucer' },
  balance: { md: 'balance', sf: 'scalemass' },
  // the search screen: its field, the order of the results, a filter's choice
  search: { md: 'search', sf: 'magnifyingglass' },
  sort: { md: 'swap_vert', sf: 'arrow.up.arrow.down' },
} satisfies Record<string, { md: AndroidSymbol; sf: SFSymbol }>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 24, color }: { name: IconName; size?: number; color: ColorValue }) {
  const { md, sf } = ICONS[name];
  return (
    <SymbolView
      name={{ android: md, ios: sf }}
      size={size}
      tintColor={color}
      style={{ width: size, height: size }}
    />
  );
}
