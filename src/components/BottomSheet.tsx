// One bottom sheet for the whole app (category, type, questions, calendar, period, groups, icons) on the
// platform's own sheet: Material 3 ModalBottomSheet on Android, the SwiftUI sheet on iOS (@expo/ui). The
// system draws the handle and the scrim, slides it in and out, lets it be pulled down from anywhere (a list
// inside scrolls first) and closes it on back. Everything inside sits on one left edge, SHEET_EDGE.
// See DECISIONS «Окна снизу: системная шторка».
import { BottomSheetModal, type BottomSheetMethods } from '@expo/ui/community/bottom-sheet';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { makeStyles, usePalette } from '@/lib/theme';

/** The left and right edge of everything in a sheet. */
export const SHEET_EDGE = 16;
/** About how long the system sheet takes to leave. */
export const SHEET_OUT_MS = 300;

type Props = {
  visible: boolean;
  onClose: () => void;
  /** at the top, under the system handle */
  title?: ReactNode;
  children: ReactNode;
  /** the most of the screen height the sheet takes; its content scrolls inside */
  maxHeight?: number;
  /** a fixed share of the screen height (a list with a search field over it) */
  height?: number;
};

export function BottomSheet({ visible, onClose, title, children, maxHeight = 0.85, height }: Props) {
  const s = useStyles();
  const c = usePalette();
  const screen = useWindowDimensions().height;
  const sheet = useRef<BottomSheetMethods>(null);
  // what it showed stays while it leaves: the parent may already have dropped what the sheet was about
  const [shown, setShown] = useState({ title, children });
  if (visible && (shown.title !== title || shown.children !== children)) setShown({ title, children });

  // closed by the parent: its dismissal is not the user's, so onClose is not called back
  const closing = useRef(false);
  useEffect(() => {
    if (visible) {
      closing.current = false;
      sheet.current?.present();
    } else {
      closing.current = true;
      sheet.current?.dismiss();
    }
  }, [visible]);

  return (
    <BottomSheetModal
      ref={sheet}
      enablePanDownToClose
      backgroundStyle={{ backgroundColor: c.bg }}
      onDismiss={() => {
        if (!closing.current) onClose();
        closing.current = false;
      }}>
      <View style={[s.content, height ? { height: screen * height } : { maxHeight: screen * maxHeight }]}>
        {shown.title}
        {shown.children}
      </View>
    </BottomSheetModal>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    content: { paddingHorizontal: SHEET_EDGE, paddingBottom: 16 },
  }),
);
