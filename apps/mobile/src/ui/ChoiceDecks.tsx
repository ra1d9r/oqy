import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { MessageKey } from '../i18n';
import { Icon } from './Icon';
import { Txt } from './kit';
import { useReducedMotion } from './motion';
import { colors, fonts, routeColors, space } from './theme';

const NATIVE = Platform.OS !== 'web';
const DECK_H = 236;
const VIS_H = 108;
const COIN = 24;

export type Coin = 'done' | 'current' | 'locked';

/**
 * The fork of «Маршруты» (stage 10): two decks of cards side by side —
 * practice on the left (the route with tasks: a bit of the dotted path with
 * its coins), theory on the right (the textbook: a page with lines). The top
 * card lifts and the cards under it fan out on hover (web) and press; the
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
  return (
    <View style={styles.pair} accessibilityRole="radiogroup">
      <Deck on={value === 'route'} onPress={() => onChange('route')} label={`${t('v2.choice.practice')}: ${t('v2.book.routes')}`}>
        {(lift) => (
          <>
            <View style={[styles.vis, { backgroundColor: colors.sunSoft }]}>
              <MapBit coins={route.coins} lift={lift} />
            </View>
            <View style={styles.body}>
              <Txt v="kicker" color={routeColors.read.text}>
                {t('v2.choice.practice')}
              </Txt>
              <Txt v="d3" style={styles.title}>
                {t('v2.book.routes')}
              </Txt>
              <Txt v="caption" color={colors.ink2}>
                {t('v2.choice.routeMeta', { n: route.done, total: route.total })}
              </Txt>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${Math.round((100 * route.done) / Math.max(1, route.total))}%`, backgroundColor: route.color }]} />
              </View>
            </View>
          </>
        )}
      </Deck>
      <Deck on={value === 'book'} onPress={() => onChange('book')} label={`${t('v2.choice.theory')}: ${t('v2.book.title')}`}>
        {(lift) => (
          <>
            <View style={[styles.vis, { backgroundColor: colors.sky }]}>
              <PageBit lift={lift} />
            </View>
            <View style={styles.body}>
              <Txt v="kicker" color={colors.blue}>
                {t('v2.choice.theory')}
              </Txt>
              <Txt v="d3" style={styles.title}>
                {t('v2.book.title')}
              </Txt>
              <Txt v="caption" color={colors.ink2}>
                {t('v2.choice.bookMeta', { n: lessons })}
              </Txt>
              <Txt v="caption" color={colors.ink} style={{ marginTop: 'auto', fontFamily: fonts.extra }}>
                {t('v2.choice.bookHint')}
              </Txt>
            </View>
          </>
        )}
      </Deck>
    </View>
  );
}

/** A deck: two white cards under the top one; hover lifts the top card and fans the others. */
function Deck({ on, onPress, label, children }: { on: boolean; onPress: () => void; label: string; children: (lift: Animated.Value) => React.ReactNode }) {
  const reduce = useReducedMotion();
  const lift = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(0)).current;
  const [hover, setHover] = useState(false);
  useEffect(() => {
    Animated.spring(lift, { toValue: hover ? 1 : 0, useNativeDriver: NATIVE, speed: 16, bounciness: reduce ? 0 : 9 }).start();
  }, [hover, lift, reduce]);
  const pressTo = (v: number) => Animated.timing(press, { toValue: v, duration: reduce ? 0 : 90, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }).start();

  const topY = Animated.add(lift.interpolate({ inputRange: [0, 1], outputRange: [0, -9] }), press.interpolate({ inputRange: [0, 1], outputRange: [0, 3] }));
  const topRot = lift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-1.5deg'] });
  const topScale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.98] });
  const b1Rot = lift.interpolate({ inputRange: [0, 1], outputRange: ['3deg', '7deg'] });
  const b1X = lift.interpolate({ inputRange: [0, 1], outputRange: [3, 8] });
  const b2Rot = lift.interpolate({ inputRange: [0, 1], outputRange: ['-5deg', '-9deg'] });
  const b2X = lift.interpolate({ inputRange: [0, 1], outputRange: [-4, -8] });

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
      <Animated.View style={[styles.card, styles.back, { transform: [{ translateX: b2X }, { translateY: 6 }, { rotate: b2Rot }] }]} />
      <Animated.View style={[styles.card, { transform: [{ translateX: b1X }, { translateY: 3 }, { rotate: b1Rot }] }]} />
      <Animated.View style={[styles.card, styles.top, on && styles.topOn, { transform: [{ translateY: topY }, { rotate: topRot }, { scale: topScale }] }]}>{children(lift)}</Animated.View>
      {on && (
        <View style={styles.check} pointerEvents="none">
          <Icon name="check" size={13} strokeWidth={3} color={colors.surface} />
        </View>
      )}
    </Pressable>
  );
}

const COIN_AT = [
  { x: 14, y: 12 },
  { x: 62, y: 42 },
  { x: 20, y: 72 },
];

/** A bit of the route: the dotted path and three coins (done, current, locked) that hop one after another on hover. */
function MapBit({ coins, lift }: { coins: Coin[]; lift: Animated.Value }) {
  const c = routeColors.read;
  const h = COIN / 2;
  const path = `M${COIN_AT[0]!.x + h} ${COIN_AT[0]!.y + h} L${COIN_AT[1]!.x + h} ${COIN_AT[1]!.y + h} L${COIN_AT[2]!.x + h} ${COIN_AT[2]!.y + h}`;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <SvgXml xml={`<svg width="130" height="${VIS_H}" xmlns="http://www.w3.org/2000/svg"><path d="${path}" stroke="#252032" stroke-opacity="0.35" stroke-width="2.5" stroke-dasharray="1 8" stroke-linecap="round" fill="none"/></svg>`} width={130} height={VIS_H} />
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
  // The pair takes about three quarters of the width, centred: each deck is a
  // quarter narrower than half the screen, so they read as cards, not panels.
  pair: { flexDirection: 'row', gap: 12, width: '76%', alignSelf: 'center', marginTop: space.md, paddingTop: 8 },
  deck: { flex: 1, height: DECK_H },
  card: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 2, borderColor: colors.ink, borderRadius: 16, backgroundColor: colors.surface },
  back: { backgroundColor: colors.line },
  top: { overflow: 'hidden', boxShadow: `0px 3px 0px 0px ${colors.ink}` },
  topOn: { outlineWidth: 3, outlineColor: colors.ink, outlineStyle: 'solid', outlineOffset: 3 },
  check: { position: 'absolute', right: -6, top: -7, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  vis: { height: VIS_H, borderBottomWidth: 2, borderBottomColor: colors.ink, overflow: 'hidden' },
  body: { flex: 1, paddingHorizontal: 10, paddingVertical: 8 },
  title: { marginTop: 1, fontSize: 15, lineHeight: 19 },
  track: { marginTop: 'auto', height: 6, borderRadius: 3, backgroundColor: 'rgba(29,27,58,0.12)', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  coin: { position: 'absolute', width: COIN, height: COIN, borderRadius: COIN / 2, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  page2: { position: 'absolute', left: 18, right: 8, top: 18, bottom: 8, backgroundColor: '#f4ebdc', borderWidth: 2, borderColor: colors.ink, borderRadius: 8 },
  page: { position: 'absolute', left: 10, right: 12, top: 12, bottom: 12, backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.ink, borderRadius: 7, padding: 8 },
  line: { height: 4, borderRadius: 2, backgroundColor: colors.line2, marginBottom: 5 },
});
