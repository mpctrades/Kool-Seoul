import Ionicons from '@expo/vector-icons/Ionicons';
import * as WebBrowser from 'expo-web-browser';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Brand } from '@/constants/brand';
import { language, t } from '@/lib/i18n';
import { concertDate, daysUntil, kpopPrice, setFollowed, shortDay, type KpopConcert, type KpopProduct } from '@/lib/kpop';
import { openSitePage } from '@/lib/navigation';

/** Round artist picture (a product photo: the shop has no artist photos), or the initial when there is none. */
export function ArtistAvatar({ name, image, size }: { name: string; image: string | null; size: number }) {
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (image) return <Image source={{ uri: image }} style={[styles.avatar, round]} accessibilityIgnoresInvertColors />;
  return (
    <View style={[styles.avatar, round, styles.initialBox]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={[styles.initial, { fontSize: size * 0.4 }]}>{name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export function FollowButton({ name, groupKey, followed, large }: { name: string; groupKey: string; followed: boolean; large?: boolean }) {
  return (
    <Pressable
      onPress={() => setFollowed(groupKey, !followed)}
      hitSlop={8}
      style={({ pressed }) => [styles.follow, large && styles.followLarge, followed ? styles.following : styles.notFollowing, pressed && { opacity: 0.75 }]}
      accessibilityRole="button"
      accessibilityState={{ selected: followed }}
      accessibilityLabel={followed ? t('kpop.unfollowA11y', { name }) : t('kpop.followA11y', { name })}
    >
      {followed && <Ionicons name="checkmark" size={large ? 16 : 14} color={Brand.pink} />}
      <Text style={[styles.followText, large && styles.followTextLarge, followed ? { color: Brand.pink } : { color: Brand.white }]}>
        {followed ? t('kpop.following') : t('kpop.follow')}
      </Text>
    </Pressable>
  );
}

/** A product in a horizontal row; opens its page on the website. */
export function ProductCard({ product }: { product: KpopProduct }) {
  const price = kpopPrice(product.price, product.currency);
  const end = product.available && product.preorder ? product.preorderEnd : null;
  const left = daysUntil(end);
  const endText = !end || left === null ? null : left === 0 ? t('kpop.endsToday') : t('kpop.endsOn', { date: shortDay(end) });
  // The countdown is the website's: days until the release. No date from the shop, no countdown.
  const release = product.preorder ? product.releaseDate : null;
  const days = daysUntil(release);
  const releaseText = release && days ? t('kpop.releaseOn', { date: shortDay(release) }) : null;
  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.7 }]}
      onPress={() => openSitePage(`/products/${product.handle}`, product.title)}
      accessibilityRole="link"
      accessibilityLabel={[product.title, price, !product.available ? t('kpop.soldOut') : product.preorder ? t('kpop.preorderBadge') : null, releaseText, endText].filter(Boolean).join(', ')}
    >
      <View style={styles.cardImageBox}>
        {product.image ? (
          <Image source={{ uri: product.image }} style={[styles.cardImage, !product.available && { opacity: 0.5 }]} resizeMode="cover" />
        ) : (
          <Ionicons name="image-outline" size={28} color={Brand.border} />
        )}
        {(product.preorder || !product.available) && (
          <View style={[styles.badge, product.available ? { backgroundColor: Brand.pink } : { backgroundColor: Brand.muted }]}>
            <Text style={styles.badgeText}>{product.available ? t('kpop.preorderBadge') : t('kpop.soldOut')}</Text>
          </View>
        )}
        {!!days && (
          <View style={styles.dday}>
            <Text style={styles.badgeText} maxFontSizeMultiplier={1.4}>
              {`D-${days}`}
            </Text>
          </View>
        )}
      </View>
      <Text style={styles.cardTitle} numberOfLines={2}>
        {product.title}
      </Text>
      <Text style={styles.cardPrice}>{price}</Text>
      {releaseText && <Text style={styles.cardEnd}>{releaseText}</Text>}
      {endText && <Text style={styles.cardEnd}>{endText}</Text>}
    </Pressable>
  );
}

/** A concert: date, artist, place, and the ticket page when there is one. */
export function ConcertRow({ concert, showArtist, highlighted, onArtist }: { concert: KpopConcert; showArtist: boolean; highlighted?: boolean; onArtist?: () => void }) {
  const d = new Date(concert.startsAt);
  const valid = !Number.isNaN(d.getTime());
  const ticketUrl = concert.ticketUrl && /^https:\/\//i.test(concert.ticketUrl) ? concert.ticketUrl : null;
  const lightstick = concert.lightstick;
  return (
    <View style={[styles.concert, highlighted && styles.concertHighlighted]}>
      <View style={styles.dateBox} accessible accessibilityLabel={concertDate(concert.startsAt)}>
        <Text style={styles.dateMonth}>{valid ? new Intl.DateTimeFormat(language === 'ja' ? 'ja-JP' : 'en-GB', { month: 'short' }).format(d).toUpperCase() : ''}</Text>
        <Text style={styles.dateDay}>{valid ? d.getDate() : '–'}</Text>
      </View>
      <View style={styles.concertInfo}>
        {showArtist && (
          <Pressable onPress={onArtist} disabled={!onArtist || !concert.group.inShop} accessibilityRole={onArtist && concert.group.inShop ? 'link' : undefined}>
            <Text style={styles.concertArtist} numberOfLines={1}>
              {concert.group.name}
            </Text>
          </Pressable>
        )}
        {!!concert.title && (
          <Text style={styles.concertTitle} numberOfLines={2}>
            {concert.title}
          </Text>
        )}
        <Text style={styles.concertPlace} numberOfLines={2}>
          {[concert.city, concert.venue].filter(Boolean).join(' · ')}
        </Text>
        <Text style={styles.concertDate}>{concertDate(concert.startsAt)}</Text>
        {lightstick && (
          <Pressable onPress={() => openSitePage(`/products/${lightstick.handle}`, lightstick.title)} accessibilityRole="link" hitSlop={6}>
            <Text style={styles.lightstick} numberOfLines={1}>
              {t('kpop.lightstickFor', { title: lightstick.title })} · {kpopPrice(lightstick.price, lightstick.currency)}
            </Text>
          </Pressable>
        )}
      </View>
      {ticketUrl && (
        <Pressable
          onPress={() => void WebBrowser.openBrowserAsync(ticketUrl).catch(() => {})}
          style={({ pressed }) => [styles.tickets, pressed && { opacity: 0.75 }]}
          accessibilityRole="link"
          hitSlop={6}
        >
          <Text style={styles.ticketsText}>{t('kpop.tickets')}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Above a list that is still showing what was loaded before, when loading it again failed. */
export function RefreshFailed() {
  return <Text style={styles.refreshFailed}>{t('kpop.refreshFailed')}</Text>;
}

export function SectionTitle({ title, more }: { title: string; more?: () => void }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title.toUpperCase()}
      </Text>
      {more && (
        <Pressable onPress={more} hitSlop={10} accessibilityRole="button">
          <Text style={styles.seeAll}>{t('kpop.seeAll')}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { backgroundColor: Brand.surface },
  initialBox: { alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.pinkBg },
  initial: { fontWeight: '800', color: Brand.pink },
  follow: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7, borderWidth: 1.5 },
  followLarge: { paddingHorizontal: 22, paddingVertical: 10 },
  notFollowing: { backgroundColor: Brand.pink, borderColor: Brand.pink },
  following: { backgroundColor: Brand.white, borderColor: Brand.pink },
  followText: { fontSize: 13, fontWeight: '700' },
  followTextLarge: { fontSize: 15 },
  card: { width: 140, gap: 4 },
  cardImageBox: { width: 140, height: 140, borderRadius: 12, backgroundColor: Brand.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  cardImage: { width: '100%', height: '100%' },
  badge: { position: 'absolute', top: 8, left: 8, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: Brand.white, fontSize: 11, fontWeight: '700' },
  dday: { position: 'absolute', bottom: 8, left: 8, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: Brand.ink },
  cardEnd: { fontSize: 12, color: Brand.muted },
  cardTitle: { fontSize: 13, fontWeight: '600', color: Brand.ink },
  cardPrice: { fontSize: 13, fontWeight: '800', color: Brand.ink },
  concert: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  concertHighlighted: { backgroundColor: Brand.pinkBg, borderRadius: 12, paddingHorizontal: 10 },
  dateBox: { width: 52, height: 56, borderRadius: 12, backgroundColor: Brand.pinkBg, alignItems: 'center', justifyContent: 'center' },
  dateMonth: { fontSize: 11, fontWeight: '800', color: Brand.pink },
  dateDay: { fontSize: 20, fontWeight: '800', color: Brand.ink },
  concertInfo: { flex: 1, gap: 2 },
  concertArtist: { fontSize: 12, fontWeight: '800', color: Brand.pink, letterSpacing: 0.3 },
  concertTitle: { fontSize: 15, fontWeight: '700', color: Brand.ink },
  concertPlace: { fontSize: 14, color: Brand.ink },
  concertDate: { fontSize: 12, color: Brand.muted },
  lightstick: { fontSize: 12, fontWeight: '600', color: Brand.pink, marginTop: 2 },
  tickets: { borderRadius: 999, borderWidth: 1.5, borderColor: Brand.ink, paddingHorizontal: 12, paddingVertical: 7 },
  ticketsText: { fontSize: 13, fontWeight: '700', color: Brand.ink },
  refreshFailed: { fontSize: 13, color: Brand.muted, textAlign: 'center' },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 },
  sectionTitle: { fontSize: 12, fontWeight: '700', color: Brand.pink, letterSpacing: 0.5, marginLeft: 4 },
  seeAll: { fontSize: 13, fontWeight: '700', color: Brand.muted, marginRight: 4 },
});
