import 'i18next';

import type { Resources } from './ru';

declare module 'i18next' {
  interface CustomTypeOptions {
    resources: { translation: Resources };
  }
}
