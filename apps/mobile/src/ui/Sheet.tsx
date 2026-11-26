import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, COLUMN_WIDTH, radius, spacing, stroke } from '../theme';
import { Button } from './Button';
import { useT } from './useT';

type Props = { visible: boolean; onClose: () => void; children: ReactNode; closeTitle?: string };

/** Bottom sheet for a clue, a roadmap step, a confirmation. */
export function Sheet({ visible, onClose, children, closeTitle }: Props) {
  const insets = useSafeAreaInsets();
  const t = useT();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center' }}>
        {/* The dim backdrop is a sibling of the panel: buttons must not nest. */}
        <Pressable accessibilityRole="button" accessibilityLabel={t('ui.common.close')} onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(29,27,58,0.45)' }]} />
        <View
          accessibilityViewIsModal
          style={{
            width: '100%',
            maxWidth: COLUMN_WIDTH,
            backgroundColor: colors.bgSurfaceWarm,
            borderTopLeftRadius: radius.lg,
            borderTopRightRadius: radius.lg,
            borderWidth: stroke,
            borderBottomWidth: 0,
            borderColor: colors.borderStrong,
            padding: spacing.xl,
            paddingBottom: Math.max(insets.bottom, spacing.xl),
            gap: spacing.lg,
          }}
        >
          <View style={{ gap: spacing.sm }}>{children}</View>
          <Button title={closeTitle ?? t('ui.common.gotIt')} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
