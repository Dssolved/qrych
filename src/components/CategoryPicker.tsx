import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Kind } from '@/db/schema';
import { makeStyles } from '@/lib/theme';

import { BottomSheet } from './BottomSheet';
import { CategoryPanel } from './entry/CategoryPanel';

type Props = {
  visible: boolean;
  kind: Kind;
  title?: string;
  subtitle?: string;
  selectedId?: number | null;
  /** above the categories, for what else is set on the same thing */
  header?: ReactNode;
  /** a second step in this same sheet (the item's type): no second sheet slides over, nothing changes size */
  step?: ReactNode;
  /** the step is shown instead of the categories */
  showStep?: boolean;
  /** a new value starts the categories over (the next item when sorting a receipt out) without closing the sheet */
  resetKey?: string | number;
  onPick: (categoryId: number) => void;
  onClose: () => void;
};

/** The same category grid as on manual entry, in a sheet. */
export function CategoryPicker({ visible, kind, title, subtitle, selectedId, header, step, showStep = false, resetKey, onPick, onClose }: Props) {
  const { t } = useTranslation();
  const s = useStyles();
  // the tallest the categories got while open: a section with fewer tiles and the type step keep it, so the
  // sheet never changes size (a native sheet resizing showed the old content squeezed into a strip)
  const [height, setHeight] = useState<number>();
  // the step is built on first use and then kept while the sheet is open: going back and forth costs nothing
  const [stepBuilt, setStepBuilt] = useState(false);
  if (showStep && !stepBuilt) setStepBuilt(true);
  if (!visible && stepBuilt) setStepBuilt(false);
  if (!visible && height !== undefined) setHeight(undefined);
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
>
      <View
        style={showStep ? s.hidden : [s.main, { minHeight: height }]}
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (!showStep && h > (height ?? 0)) setHeight(h);
        }}>
        <Text style={s.title} numberOfLines={2}>
          {title ?? t('picker.title')}
        </Text>
        {subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
        {header && <View style={s.header}>{header}</View>}
        <Panel key={resetKey} kind={kind} selectedId={selectedId ?? null} onPick={onPick} />
      </View>
      {stepBuilt && step && <View style={showStep ? { height } : s.hidden}>{step}</View>}
    </BottomSheet>
  );
}

/** Its own component: an opened section resets each time the sheet opens anew. */
function Panel({ kind, selectedId, onPick }: { kind: Kind; selectedId: number | null; onPick: (id: number) => void }) {
  const [openRoot, setOpenRoot] = useState<number | null>(null);
  return <CategoryPanel kind={kind} categoryId={selectedId} openRoot={openRoot} onOpen={setOpenRoot} onPick={onPick} />;
}

const useStyles = makeStyles((c, t) =>
  StyleSheet.create({
    title: { ...t.headline, color: c.text },
    subtitle: { ...t.footnote, color: c.muted, marginTop: 2 },
    header: { marginVertical: 4 },
    main: { flexShrink: 1 },
    hidden: { display: 'none' },
  }),
);
