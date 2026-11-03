/**
 * A label for a narrow tile, split into at most two lines at word boundaries, as balanced as
 * possible: "Коммунальные услуги" → ["Коммунальные", "услуги"]. Shown one line per entry with
 * font shrinking to fit, so a long word gets smaller instead of breaking in the middle.
 */
export function tileLines(label: string): string[] {
  const words = label.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) return words;
  let best = [words.join(' ')];
  let bestWidth = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const width = Math.max(a.length, b.length);
    if (width < bestWidth) {
      best = [a, b];
      bestWidth = width;
    }
  }
  return best;
}
