// The app as after a fresh install: no data, built-in categories, default settings.
import { clearScanLog } from '@/lib/scanLog';
import { ensureDefaultTags } from '@/lib/defaultTags';
import { resetSettings } from '@/lib/settings';

import { deleteSnapshot } from './backupFiles';
import { clearMonthCache } from './monthCache';
import { clearAccounts, clearAllData, clearBankNotifications, resetCategories } from './repo';

export function resetApp() {
  clearAllData();
  clearBankNotifications();
  clearAccounts();
  resetCategories();
  deleteSnapshot();
  clearScanLog();
  resetSettings();
  ensureDefaultTags();
  clearMonthCache();
}
