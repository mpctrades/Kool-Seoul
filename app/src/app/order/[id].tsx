import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RefreshFailed } from '@/components/kpop';
import { ForAccount, OrderPicture, OrdersMessage } from '@/components/orders';
import { Brand } from '@/constants/brand';
import { useOrderRefresh } from '@/hooks/use-order-refresh';
import { t } from '@/lib/i18n';
import { loadedOrder, loadOrder, orderDate, parcelLabel, type Order, type Shipment } from '@/lib/orders';
import { isWebUrl } from '@/lib/site';
import { formatPrice } from '@/lib/wishlist';

/** Where an order is: iPhone only (from My orders and from order alerts). */
export default function OrderRoute() {
  const { id = '' } = useLocalSearchParams<{ id?: string }>();
  if (Platform.OS !== 'ios') return <Redirect href="/account" />;
  // An alert about another order opens a fresh screen, never the first one's details.
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: t('orders.track'), headerBackButtonDisplayMode: 'minimal', headerBackTitle: t('common.back') }} />
      <ForAccount>
        <OrderScreen key={id} id={id} />
      </ForAccount>
    </SafeAreaView>
  );
}

const openPage = (url: string) => void WebBrowser.openBrowserAsync(url, { controlsColor: Brand.pink }).catch(() => {});

function OrderScreen({ id }: { id: string }) {
  const [order, setOrder] = useState<Order | 'unknown' | null>(() => loadedOrder(id));
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      loadOrder(id).then(
        (found) => {
          setOrder(found);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [id],
  );
  useOrderRefresh(load, failed);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const data = order !== 'unknown' ? order : null;
  return (
    <>
      {data && <Stack.Screen options={{ title: t('orders.number', { name: data.name }) }} />}
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Brand.pink} colors={[Brand.pink]} />}
      >
        {order === 'unknown' ? (
          <OrdersMessage icon="cube-outline" text={t('orders.unknown')} button={t('orders.title')} onPress={() => router.replace('/orders')} />
        ) : data ? (
          <>
            {failed && <RefreshFailed />}
            <Details order={data} />
          </>
        ) : failed ? (
          <OrdersMessage icon="cloud-offline-outline" text={t('orders.error')} button={t('orders.retry')} onPress={() => void load()} />
        ) : (
          <Text style={styles.loading}>{t('common.loading')}…</Text>
        )}
      </ScrollView>
    </>
  );
}

function Details({ order }: { order: Order }) {
  const statusUrl = order.statusUrl && isWebUrl(order.statusUrl) ? order.statusUrl : null;
  return (
    <>
      <View style={styles.summary}>
        <OrderPicture image={order.image} size={72} />
        <View style={styles.summaryText}>
          {!!order.firstTitle && (
            <Text style={styles.title} numberOfLines={2}>
              {order.firstTitle}
            </Text>
          )}
          <Text style={styles.meta}>
            {order.itemCount === 1 ? t('orders.items1') : t('orders.itemsN', { n: order.itemCount })} · {formatPrice(order.total, order.currency)}
          </Text>
          <Text style={styles.meta}>{orderDate(order.createdAt)}</Text>
        </View>
      </View>

      {order.step === 'cancelled' ? (
        <Notice icon="close-circle-outline" text={t('orders.cancelledText')} />
      ) : (
        <>
          {order.step === 'problem' && <Notice icon="alert-circle-outline" text={t('orders.problemText')} />}
          <Timeline order={order} />
        </>
      )}

      {order.shipments.map((s, i) => (
        <Parcel key={s.id} shipment={s} title={order.shipments.length > 1 ? t('orders.parcelN', { n: i + 1, total: order.shipments.length }) : t('orders.parcel')} />
      ))}

      {statusUrl && (
        <Pressable onPress={() => openPage(statusUrl)} style={({ pressed }) => [styles.outline, pressed && { opacity: 0.7 }]} accessibilityRole="link">
          <Text style={styles.outlineText}>{t('orders.details')}</Text>
        </Pressable>
      )}
      <Pressable
        onPress={() => router.push({ pathname: '/help', params: { order: order.name } })}
        style={({ pressed }) => [styles.outline, pressed && { opacity: 0.7 }]}
        accessibilityRole="button"
      >
        <Text style={styles.outlineText}>{t('help.order')}</Text>
      </Pressable>
    </>
  );
}

/** Confirmed → prepared in Seoul → shipped → out for delivery → delivered. */
function Timeline({ order }: { order: Order }) {
  const shippedAt = order.shipments[0]?.shippedAt;
  // How many steps are behind us; the next one is where the order is now.
  const done = { confirmed: 1, shipped: 3, problem: 3, out_for_delivery: 4, delivered: 5, cancelled: 0 }[order.step];
  const steps = [
    { title: t('orders.confirmed'), text: orderDate(order.createdAt) },
    { title: t('orders.preparing'), text: done < 3 ? t('orders.preparingText') : '' },
    { title: t('orders.shipped'), text: shippedAt ? orderDate(shippedAt) : '' },
    { title: t('orders.outForDelivery'), text: '' },
    { title: t('orders.delivered'), text: '' },
  ];
  // Shipped: the order is on its way, so that step stays the current one until the carrier says more.
  const current = order.step === 'confirmed' ? 1 : done - 1;
  return (
    <View style={styles.timeline}>
      {steps.map((s, i) => {
        const reached = i < done;
        const now = i === current;
        return (
          <View
            key={s.title}
            style={styles.step}
            accessible
            accessibilityLabel={[s.title, s.text, reached ? t('orders.stepDone') : now ? t('orders.stepNow') : t('orders.stepNext')].filter(Boolean).join(', ')}
          >
            <View style={styles.rail}>
              <View style={[styles.dot, reached && styles.dotDone, now && !reached && styles.dotNow]}>
                {reached && <Ionicons name="checkmark" size={14} color={Brand.white} />}
              </View>
              {i < steps.length - 1 && <View style={[styles.line, i < done - 1 && styles.lineDone]} />}
            </View>
            <View style={styles.stepText}>
              <Text style={[styles.stepTitle, !reached && !now && { color: Brand.muted }, now && { color: Brand.pink }]}>{s.title}</Text>
              {!!s.text && <Text style={styles.meta}>{s.text}</Text>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Parcel({ shipment, title }: { shipment: Shipment; title: string }) {
  const url = shipment.trackingUrl && isWebUrl(shipment.trackingUrl) ? shipment.trackingUrl : null;
  return (
    <View style={styles.parcel}>
      <Text style={styles.parcelTitle}>{title}</Text>
      <Text style={styles.parcelStatus}>{t(parcelLabel(shipment.status))}</Text>
      {!!shipment.trackingCompany && <Text style={styles.meta}>{shipment.trackingCompany}</Text>}
      {shipment.trackingNumber ? (
        <Text style={styles.number} selectable>
          {shipment.trackingNumber}
        </Text>
      ) : (
        <Text style={styles.meta}>{t('orders.noNumber')}</Text>
      )}
      {url && (
        <Pressable onPress={() => openPage(url)} style={({ pressed }) => [styles.button, pressed && { opacity: 0.8 }]} accessibilityRole="link">
          <Text style={styles.buttonText}>{t('orders.trackParcel')}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Notice({ icon, text }: { icon: 'close-circle-outline' | 'alert-circle-outline'; text: string }) {
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={22} color={Brand.orange} />
      <Text style={styles.noticeText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  content: { flexGrow: 1, padding: 16, paddingBottom: 40, gap: 20 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  summaryText: { flex: 1, gap: 3 },
  title: { fontSize: 16, fontWeight: '700', color: Brand.ink },
  meta: { fontSize: 13, color: Brand.muted },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: Brand.surface, borderRadius: 14, padding: 14 },
  noticeText: { flex: 1, fontSize: 14, color: Brand.ink },
  timeline: { paddingLeft: 4 },
  step: { flexDirection: 'row', gap: 14 },
  rail: { alignItems: 'center' },
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: Brand.border, backgroundColor: Brand.white, alignItems: 'center', justifyContent: 'center' },
  dotDone: { backgroundColor: Brand.pink, borderColor: Brand.pink },
  dotNow: { borderColor: Brand.pink, borderWidth: 6 },
  line: { flex: 1, width: 2, minHeight: 20, backgroundColor: Brand.border },
  lineDone: { backgroundColor: Brand.pink },
  stepText: { flex: 1, gap: 2, paddingTop: 2, paddingBottom: 18 },
  stepTitle: { fontSize: 15, fontWeight: '700', color: Brand.ink },
  parcel: { gap: 6, backgroundColor: Brand.pinkBg, borderRadius: 14, padding: 16 },
  parcelTitle: { fontSize: 13, fontWeight: '700', color: Brand.muted },
  parcelStatus: { fontSize: 16, fontWeight: '800', color: Brand.ink },
  number: { fontSize: 15, fontWeight: '600', color: Brand.ink },
  button: { marginTop: 6, minHeight: 46, borderRadius: 999, backgroundColor: Brand.pink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 10 },
  buttonText: { fontSize: 15, color: Brand.white, fontWeight: '700' },
  outline: { minHeight: 46, borderRadius: 999, borderWidth: 1.5, borderColor: Brand.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 10 },
  outlineText: { fontSize: 15, color: Brand.ink, fontWeight: '700' },
  loading: { fontSize: 15, color: Brand.muted, textAlign: 'center', paddingVertical: 32 },
});
