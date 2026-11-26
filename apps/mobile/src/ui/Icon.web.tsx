import { iconXml, type IconProps } from './icons';

/** Web twin of Icon.tsx: a plain inline <svg>, no react-native-svg in the web bundle. */
export function Icon(props: IconProps) {
  const size = props.size ?? 22;
  return <span aria-hidden="true" style={{ display: 'inline-flex', width: size, height: size, flexShrink: 0 }} dangerouslySetInnerHTML={{ __html: iconXml(props) }} />;
}
