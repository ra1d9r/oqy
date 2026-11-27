import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { qrSvg } from '../logic/qr';
import { colors } from './theme';

/** A QR code on a white card with the app's frame. The code is drawn on the phone: no network. */
export function QrCode({ text, size = 280, label }: { text: string; size?: number; label: string }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ alignSelf: 'center', borderWidth: 2, borderColor: colors.ink, borderRadius: 16, overflow: 'hidden', backgroundColor: '#ffffff' }}>
      <SvgXml xml={qrSvg(text, size)} width={size} height={size} />
    </View>
  );
}
