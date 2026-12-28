import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';

import { Brand } from '@/constants/brand';
import { t } from '@/lib/i18n';
import { withoutLanguage } from '@/lib/site';

/** Which page is loading: its placeholder has the same shape (as in the Ma Petite Corée app). */
export type SkeletonKind = 'home' | 'grid' | 'product' | 'cart' | 'page';

/** The page kind from a site path or URL ("/ja/products/x", "/collections/y", "/cart"…). */
export function skeletonKindFor(pathOrUrl: string): SkeletonKind {
  const path = pathOrUrl.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0] || '/';
  const bare = withoutLanguage(path).replace(/\/$/, '') || '/';
  if (bare === '/') return 'home';
  if (/^(\/collections\/[^/]+)?\/products\//.test(bare)) return 'product';
  if (bare === '/cart') return 'cart';
  if (/^\/(collections|search)(\/|$)/.test(bare)) return 'grid';
  return 'page';
}

const SHADE = { block: '#EEEBF1', line: '#E3DFE8' } as const;

function Block({ style }: { style?: ViewStyle | ViewStyle[] }) {
  return <View style={[styles.block, style]} />;
}

function Line({ width = '70%', height = 8 }: { width?: ViewStyle['width']; height?: number }) {
  return <View style={[styles.line, { width, height, borderRadius: height / 2 }]} />;
}

function Grid({ count }: { count: number }) {
  const { width } = useWindowDimensions();
  // Two cards a row on a phone, three on a tablet.
  const columns = width >= 600 ? 3 : 2;
  const cardWidth = (width - 16 * 2 - 12 * (columns - 1)) / columns;
  return (
    <View style={styles.grid}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: cardWidth, gap: 8 }}>
          <Block style={styles.cardImage} />
          <View style={[styles.tag, i % 2 ? styles.tagAlt : null]} />
          <Line />
        </View>
      ))}
    </View>
  );
}

function Body({ kind }: { kind: SkeletonKind }) {
  switch (kind) {
    case 'home':
      return (
        <>
          <Block style={styles.banner} />
          <View style={styles.circles}>
            {[0, 1, 2, 3, 4].map((i) => (
              <View key={i} style={styles.circle} />
            ))}
          </View>
          <Line width="45%" height={12} />
          <Grid count={4} />
        </>
      );
    case 'product':
      return (
        <>
          <Block style={styles.productImage} />
          <View style={styles.tag} />
          <Line width="90%" height={14} />
          <Line width="40%" height={12} />
          <Block style={styles.button} />
        </>
      );
    case 'cart':
      return (
        <>
          {[0, 1].map((i) => (
            <View key={i} style={styles.cartRow}>
              <Block style={styles.cartImage} />
              <View style={{ flex: 1, gap: 8 }}>
                <View style={[styles.tag, i ? styles.tagAlt : null]} />
                <Line />
              </View>
            </View>
          ))}
          <Block style={styles.summary} />
        </>
      );
    case 'grid':
      return (
        <>
          <Line width="50%" height={14} />
          <Grid count={6} />
        </>
      );
    default:
      return (
        <>
          <Line width="55%" height={16} />
          {[90, 80, 95, 60, 85, 70].map((w, i) => (
            <Line key={i} width={`${w}%`} />
          ))}
          <Block style={styles.summary} />
        </>
      );
  }
}

/**
 * Shown while a page loads: soft shapes of the page that is coming, gently pulsing,
 * so a slow page already looks like the shop instead of a blank white screen.
 */
export function PageSkeleton({ kind }: { kind: SkeletonKind }) {
  const [pulse] = useState(() => new Animated.Value(1));

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    // No pulsing when the phone asks for reduced motion.
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (reduced || cancelled) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(pulse, { toValue: 0.55, duration: 750, useNativeDriver: true }),
            Animated.timing(pulse, { toValue: 1, duration: 750, useNativeDriver: true }),
          ]),
        );
        loop.start();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [pulse]);

  return (
    <View style={styles.container} accessible accessibilityRole="progressbar" accessibilityLabel={t('common.loading')}>
      <Animated.View style={[styles.content, { opacity: pulse }]}>
        {/* iPhone: the site's search bar is hidden, the app has its own. */}
        {Platform.OS !== 'ios' && <View style={styles.searchBar} />}
        <Body kind={kind} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { ...StyleSheet.absoluteFill, backgroundColor: Brand.white, overflow: 'hidden' },
  content: { padding: 16, gap: 14 },
  block: { backgroundColor: SHADE.block, borderRadius: 14 },
  line: { backgroundColor: SHADE.line },
  searchBar: { height: 40, borderRadius: 20, backgroundColor: SHADE.block },
  banner: { width: '100%', aspectRatio: 1.6 },
  circles: { flexDirection: 'row', justifyContent: 'space-between' },
  circle: { width: 56, height: 56, borderRadius: 28, backgroundColor: SHADE.block },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cardImage: { width: '100%', aspectRatio: 1 },
  tag: { width: 48, height: 14, borderRadius: 7, backgroundColor: Brand.pinkBg },
  tagAlt: { backgroundColor: '#FFF1E3' },
  productImage: { width: '100%', aspectRatio: 1 },
  button: { height: 50, width: '100%', borderRadius: 25 },
  cartRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  cartImage: { width: 80, height: 80 },
  summary: { height: 140, width: '100%' },
});
