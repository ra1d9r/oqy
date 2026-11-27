import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { MessageKey } from '../i18n';
import { Icon } from './Icon';
import { Txt } from './kit';
import { useReducedMotion } from './motion';
import { colors, fonts, routeColors, space } from './theme';

const NATIVE = Platform.OS !== 'web';
const DECK_H = 244;
const ART_W = 124;
const ART_H = 84;
const COIN = 24;

export type Coin = 'done' | 'current' | 'locked';

/**
 * The fork of «Обучение» (stage 10): two tall decks of cards side by side
 * (variant 3 of the draft) — practice on the left (the route with tasks: text
 * on top, a bit of the dotted path with its coins at the bottom), theory on the
 * right (the textbook: a page with lines). The top card lifts and the two
 * cards behind it fan out on hover (web) and press; the
 * chosen deck is outlined (the screen opens it on a second press). Coins
 * show the student's real steps.
 */
export function ChoiceDecks({
  value,
  onChange,
  t,
  route,
  lessons,
}: {
  value: 'route' | 'book' | null;
  onChange: (v: 'route' | 'book') => void;
  t: (k: MessageKey, p?: Record<string, string | number>) => string;
  route: { done: number; total: number; coins: Coin[]; color: string };
  lessons: number;
}) {
  // A deck is (screen − 2×20 side padding − 18 gap) / 2 wide, minus 2×14 inner padding: on a narrow phone
  // «Маршрут» at 18 px would break in the middle of the word, so the title steps down to 15.
  const { width } = useWindowDimensions();
  const inner = (Math.min(width, 480) - 40 - 18) / 2 - 28;
  const title = [styles.title, inner < 118 && { fontSize: 15, lineHeight: 19 }];
  return (
    <View style={styles.pair} accessibilityRole="radiogroup">
      <Deck on={value === 'route'} tint={colors.sunSoft} onPress={() => onChange('route')} label={`${t('v2.choice.practice')}: ${t('v2.book.routes')}`}>
        {(lift) => (
          <>
            <Txt v="kicker" color={routeColors.read.text}>
              {t('v2.choice.practice')}
            </Txt>
            <Txt v="d3" style={title}>
              {t('v2.book.routes')}
            </Txt>
            <Txt v="caption" color={colors.ink2}>
              {t('v2.choice.routeMeta', { n: route.done, total: route.total })}
            </Txt>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.round((100 * route.done) / Math.max(1, route.total))}%`, backgroundColor: route.color }]} />
            </View>
            <View style={styles.art}>
              <MapBit coins={route.coins} lift={lift} />
            </View>
          </>
        )}
      </Deck>
      <Deck on={value === 'book'} tint={colors.sky} onPress={() => onChange('book')} label={`${t('v2.choice.theory')}: ${t('v2.book.title')}`}>
        {(lift) => (
          <>
            <Txt v="kicker" color={colors.blue}>
              {t('v2.choice.theory')}
            </Txt>
            <Txt v="d3" style={title}>
              {t('v2.book.title')}
            </Txt>
            <Txt v="caption" color={colors.ink2}>
              {t('v2.choice.bookMeta', { n: lessons })}
            </Txt>
            <Txt v="caption" color={colors.ink} style={{ marginTop: 8, fontFamily: fonts.extra }}>
              {t('v2.choice.bookHint')}
            </Txt>
            <View style={styles.art}>
              <PageBit lift={lift} />
            </View>
          </>
        )}
      </Deck>
    </View>
  );
}

/** A deck: two cards under the top one; hover lifts the top card and fans the others. */
function Deck({ on, tint, onPress, label, children }: { on: boolean; tint: string; onPress: () => void; label: string; children: (lift: Animated.Value) => React.ReactNode }) {
  const reduce = useReducedMotion();
  const lift = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(0)).current;
  const [hover, setHover] = useState(false);
  useEffect(() => {
    Animated.spring(lift, { toValue: hover ? 1 : 0, useNativeDriver: NATIVE, speed: 16, bounciness: reduce ? 0 : 9 }).start();
  }, [hover, lift, reduce]);
  const pressTo = (v: number) => Animated.timing(press, { toValue: v, duration: reduce ? 0 : 90, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }).start();

  const topY = Animated.add(lift.interpolate({ inputRange: [0, 1], outputRange: [0, -10] }), press.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }));
  const topRot = lift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-1.5deg'] });
  const topScale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.98] });
  const b1Rot = lift.interpolate({ inputRange: [0, 1], outputRange: ['3deg', '7deg'] });
  const b1X = lift.interpolate({ inputRange: [0, 1], outputRange: [3, 8] });
  const b1Y = lift.interpolate({ inputRange: [0, 1], outputRange: [3, 2] });
  const b2Rot = lift.interpolate({ inputRange: [0, 1], outputRange: ['-5deg', '-9deg'] });
  const b2X = lift.interpolate({ inputRange: [0, 1], outputRange: [-4, -8] });
  const b2Y = lift.interpolate({ inputRange: [0, 1], outputRange: [6, 8] });

  return (
    <Pressable
      onPress={onPress}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onPressIn={() => {
        setHover(true);
        pressTo(1);
      }}
      onPressOut={() => {
        pressTo(0);
        if (Platform.OS !== 'web') setHover(false);
      }}
      accessibilityRole="radio"
      aria-checked={on}
      accessibilityLabel={label}
      style={styles.deck}
    >
      <Animated.View style={[styles.card, styles.back, { transform: [{ translateX: b2X }, { translateY: b2Y }, { rotate: b2Rot }] }]} />
      <Animated.View style={[styles.card, { transform: [{ translateX: b1X }, { translateY: b1Y }, { rotate: b1Rot }] }]} />
      <Animated.View style={[styles.card, styles.top, { backgroundColor: tint }, on && styles.topOn, { transform: [{ translateY: topY }, { rotate: topRot }, { scale: topScale }] }]}>{children(lift)}</Animated.View>
      {on && (
        <View style={styles.check} pointerEvents="none">
          <Icon name="check" size={13} strokeWidth={3} color={colors.surface} />
        </View>
      )}
    </Pressable>
  );
}

const COIN_AT = [
  { x: 8, y: 4 },
  { x: 62, y: 30 },
  { x: 18, y: 56 },
];

/** A bit of the route: the dotted path and three coins (done, current, locked) that hop one after another on hover. */
function MapBit({ coins, lift }: { coins: Coin[]; lift: Animated.Value }) {
  const c = routeColors.read;
  const h = COIN / 2;
  const path = `M${COIN_AT[0]!.x + h} ${COIN_AT[0]!.y + h} L${COIN_AT[1]!.x + h} ${COIN_AT[1]!.y + h} L${COIN_AT[2]!.x + h} ${COIN_AT[2]!.y + h}`;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <SvgXml xml={`<svg width="${ART_W}" height="${ART_H}" xmlns="http://www.w3.org/2000/svg"><path d="${path}" stroke="#252032" stroke-opacity="0.35" stroke-width="2.5" stroke-dasharray="1 8" stroke-linecap="round" fill="none"/></svg>`} width={ART_W} height={ART_H} />
      {COIN_AT.map((p, i) => {
        const state = coins[i] ?? 'locked';
        const hop = lift.interpolate({ inputRange: [0, 0.3 + i * 0.2, 1], outputRange: [0, 0, -5], extrapolate: 'clamp' });
        return (
          <Animated.View
            key={i}
            style={[
              styles.coin,
              { left: p.x, top: p.y, transform: [{ translateY: hop }] },
              state === 'done' ? { backgroundColor: c.done, boxShadow: `0px 3px 0px 0px ${c.doneRim}` } : state === 'current' ? { backgroundColor: c.coin, boxShadow: `0px 3px 0px 0px ${c.rim}` } : { backgroundColor: routeColors.lockCoin, boxShadow: `0px 3px 0px 0px ${routeColors.lockRim}` },
            ]}
          >
            {state === 'done' ? <Icon name="check" size={11} strokeWidth={3} color={c.check} /> : <Txt v="caption" color={colors.ink} style={{ fontFamily: fonts.black, fontSize: 11, lineHeight: 13 }}>{i + 1}</Txt>}
          </Animated.View>
        );
      })}
    </View>
  );
}

/** A page of the textbook over a second one; both turn a little on hover. */
function PageBit({ lift }: { lift: Animated.Value }) {
  const rot = lift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-4deg'] });
  const rot2 = lift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '5deg'] });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[styles.page2, { transform: [{ rotate: rot2 }] }]} />
      <Animated.View style={[styles.page, { transform: [{ rotate: rot }] }]}>
        <View style={[styles.line, { width: '60%', height: 6, backgroundColor: colors.ink, marginBottom: 7 }]} />
        <View style={styles.line} />
        <View style={[styles.line, { width: '70%', backgroundColor: colors.sun }]} />
        <View style={[styles.line, { width: '80%' }]} />
        <View style={[styles.line, { width: '55%' }]} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', gap: 18, marginTop: space.lg, paddingTop: 10 },
  deck: { flex: 1, height: DECK_H },
  card: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 2, borderColor: colors.ink, borderRadius: 20, backgroundColor: colors.surface },
  back: { backgroundColor: colors.line },
  top: { padding: 14, boxShadow: `0px 3px 0px 0px ${colors.ink}` },
  topOn: { outlineWidth: 3, outlineColor: colors.ink, outlineStyle: 'solid', outlineOffset: 3 },
  check: { position: 'absolute', right: -6, top: -7, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  art: { marginTop: 'auto', alignSelf: 'center', width: ART_W, height: ART_H },
  title: { marginTop: 6, marginBottom: 6, fontSize: 18, lineHeight: 22 },
  track: { marginTop: 10, height: 6, borderRadius: 3, backgroundColor: 'rgba(29,27,58,0.12)', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  coin: { position: 'absolute', width: COIN, height: COIN, borderRadius: COIN / 2, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  page2: { position: 'absolute', left: 26, right: 10, top: 10, bottom: 0, backgroundColor: '#f4ebdc', borderWidth: 2, borderColor: colors.ink, borderRadius: 8 },
  page: { position: 'absolute', left: 14, right: 20, top: 0, bottom: 6, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.ink, borderRadius: 7, padding: 8 },
  line: { height: 4, borderRadius: 2, backgroundColor: colors.line2, marginBottom: 5 },
});
