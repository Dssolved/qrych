import { router } from 'expo-router';

let lastPush = 0;

/**
 * router.push that ignores repeated taps: a quick double tap on "+", the QR button or a list row
 * would otherwise push the same screen twice.
 */
export function openScreen(href: Parameters<typeof router.push>[0]) {
  const now = Date.now();
  if (now - lastPush < 700) return;
  lastPush = now;
  router.push(href);
}
