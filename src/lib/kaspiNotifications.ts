import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

// Native side: modules/kaspi-notifications (Android NotificationListenerService). On iOS there is no
// way to read another app's notifications, so everything here is a no-op there.

type Native = { isEnabled(): boolean; openSettings(): boolean; drain(): string[] };

const native = Platform.OS === 'android' ? requireOptionalNativeModule<Native>('KaspiNotifications') : null;

export type RawNotification = {
  package: string;
  key: string;
  postTime: number;
  title?: string;
  text?: string;
  bigText?: string;
  subText?: string;
  lines?: string[];
};

/** The collector exists in this build (Android with the native module). */
export const collectorAvailable = native != null;

/** The user allowed QRych to read notifications. */
export const collectorEnabled = () => native?.isEnabled() ?? false;

/** Opens the system screen where notification access is granted. */
export const openCollectorSettings = () => native?.openSettings();

/** Notifications collected since the last call; the native queue is emptied. */
export function drainCollected(): RawNotification[] {
  return (native?.drain() ?? []).flatMap((line) => {
    try {
      return [JSON.parse(line) as RawNotification];
    } catch {
      return [];
    }
  });
}
