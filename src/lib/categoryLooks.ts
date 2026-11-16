// How a new category looks before anyone picks: the emoji offered, the color it gets. Shared by
// Settings → Categories and the quick "＋" in the category grid.
import type { Kind } from '@/db/schema';

import type { Palette } from './theme';

export const CATEGORY_EMOJI: Record<Kind, string[]> = {
  expense: [
    '🛒', '🥩', '🍞', '🥛', '🍎', '🥦', '🍫', '☕', '🍔', '🍕', '🍣', '🍺',
    '🚌', '🚕', '⛽', '🚗', '✈️', '🏠', '💡', '📱', '💻', '🎮', '🎬', '🎵',
    '📚', '🎓', '💊', '🏥', '💪', '⚽', '👕', '👟', '💇', '🎁', '🐶', '👶',
    '🧴', '🧹', '🔧', '🛍️', '📦', '🎉', '❤️', '🙏', '💳', '🏦', '💬', '🏷️',
  ],
  income: [
    '💰', '💵', '💳', '🏦', '📈', '🎓', '💼', '🧾', '🎁', '🤝', '🏠', '🪙',
    '💸', '🏆', '🛠️', '💻', '📦', '❤️', '🔁', '💬', '🏷️', '⭐', '🌱', '🎉',
  ],
};

/** A category created without picking an icon (the quick "＋", a CSV import). */
export const NO_ICON = '📁';

/** Expense sections pick from the expense colors; income ones see their own colors first. */
export function colorChoices(c: Palette, kind: Kind): string[] {
  const keys = Object.keys(c.categories);
  const income = keys.filter((k) => k.startsWith('income.'));
  const expense = keys.filter((k) => !k.startsWith('income.'));
  return kind === 'income' ? [...income, ...expense.filter((k) => k !== 'other')] : expense;
}

/** First palette color no other section of this kind uses yet, so a new section stands out in charts. */
export function freeColor(c: Palette, kind: Kind, used: (string | null)[]): string {
  const taken = new Set(used);
  return colorChoices(c, kind).find((k) => k !== 'other' && !taken.has(k)) ?? 'other';
}
