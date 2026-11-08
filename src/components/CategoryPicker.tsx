import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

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
  /** a second step shown in this same sheet instead of the categories (the item's type): no second sheet slides over */
  step?: ReactNode;
  /** a new value starts the categories over (the next item when sorting a receipt out) without closing the sheet */
  resetKey?: string | number;
  onPick: (categoryId: number) => void;
  onClose: () => void;
};

/** The same category grid as on manual entry, in a sheet. */
export function CategoryPicker({ visible, kind, title, subtitle, selectedId, header, step, resetKey, onPick, onClose }: Props) {
  const { t } = useTranslation();
  const s = useStyles();
  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={
        step ? undefined : (
        <>
          <Text style={s.title} numberOfLines={2}>
            {title ?? t('picker.title')}
          </Text>
          {subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
        </>
        )
      }>
      {step ? (
        <Animated.View key="step" entering={FadeIn.duration(180)} style={s.step}>
          {step}
        </Animated.View>
      ) : (
        <Animated.View key="main" entering={FadeIn.duration(180)} style={s.step}>
          {header && <View style={s.header}>{header}</View>}
          <Panel key={resetKey} kind={kind} selectedId={selectedId ?? null} onPick={onPick} />
        </Animated.View>
      )}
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
    step: { flexShrink: 1 },
  }),
);
