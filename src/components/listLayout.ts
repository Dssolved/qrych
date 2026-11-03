import { StyleSheet } from 'react-native';

// One grid for the main list, so the day header's number lines up with the rows' icons and its
// total with the rows' amounts. Change these, not numbers in the styles.

/** Side margin of the month summary and of the day cards */
export const LIST_INSET = 16;
/** Day card's border */
export const CARD_BORDER = StyleSheet.hairlineWidth * 2;
/** Rows' side padding inside the card */
export const ROW_PADDING = 16;
/** Screen edge → rows' icons (left) and amounts (right) */
export const CONTENT_INSET = LIST_INSET + CARD_BORDER + ROW_PADDING;
