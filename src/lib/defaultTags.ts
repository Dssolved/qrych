import i18n from '@/i18n';

import { getSettings, updateSettings } from './settings';

/** Palette keys of the default tags, in their order: each its own color. */
const COLORS = ['fun', 'health', 'gifts', 'transport', 'housing'];

/** The tags a new user starts with, in the current language. */
export const defaultTags = () => i18n.t('tags.defaults').split(',');

/** The default tags' own colors. */
export const defaultTagColors = (): Record<string, string> => Object.fromEntries(defaultTags().map((tag, i) => [tag, COLORS[i % COLORS.length]]));

/** Once per install (and after a reset): the default tags join the ones already saved, with their colors. */
export function ensureDefaultTags() {
  const { defaultTagsAdded, savedTags, tagColors } = getSettings();
  if (defaultTagsAdded) return;
  updateSettings({ defaultTagsAdded: true, savedTags: [...new Set([...savedTags, ...defaultTags()])], tagColors: { ...defaultTagColors(), ...tagColors } });
}
