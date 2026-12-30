import Ionicons from '@expo/vector-icons/Ionicons';
import { Redirect, router, Stack } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { RefreshFailed } from '@/components/kpop';
import { ForAccount, OrderPicture, OrdersMessage, stepColor } from '@/components/orders';
import { Brand } from '@/constants/brand';
import { useOrderRefresh } from '@/hooks/use-order-refresh';
import { t } from '@/lib/i18n';
import { openSitePage } from '@/lib/navigation';
import { loadOrders, orderDate, STEP_LABEL, type Order } from '@/lib/orders';
import { formatPrice } from '@/lib/wishlist';

/** My orders: iPhone only (from the Account tab). Android keeps the website's pages. */
export default function OrdersRoute() {
  if (Platform.OS !== 'ios') return <Redirect href="/account" />;
  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen options={{ title: t('orders.title'), headerBackButtonDisplayMode: 'minimal', headerBackTitle: t('common.back') }} />
      <ForAccount>
        <OrderList />
      </ForAccount>
    </SafeAreaView>
  );
}

function OrderList() {
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      loadOrders().then(
        (found) => {
          setOrders(found);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [],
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

  return (
    <FlatList
      data={orders ?? []}
      keyExtractor={(o) => String(o.id)}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Brand.pink} colors={[Brand.pink]} />}
      renderItem={({ item }) => <OrderRow order={item} />}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={failed && orders?.length ? <RefreshFailed /> : null}
      ListEmptyComponent={
        failed ? (
          <OrdersMessage icon="cloud-offline-outline" text={t('orders.error')} button={t('orders.retry')} onPress={() => void load()} />
        ) : orders === null ? (
          <Text style={styles.loading}>{t('common.loading')}…</Text>
        ) : (
          <OrdersMessage
            icon="cube-outline"
            title={t('orders.emptyTitle')}
            text={t('orders.emptyText')}
            button={t('shop.track')}
            onPress={() => openSitePage('/pages/tracking', t('shop.track'))}
          />
        )
      }
    />
  );
}

function OrderRow({ order }: { order: Order }) {
  const items = order.itemCount === 1 ? t('orders.items1') : t('orders.itemsN', { n: order.itemCount });
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      onPress={() => router.push({ pathname: '/order/[id]', params: { id: String(order.id) } })}
      accessibilityRole="link"
    >
      <OrderPicture image={order.image} size={64} />
      <View style={styles.info}>
        <Text style={[styles.step, { color: stepColor(order.step) }]}>{t(STEP_LABEL[order.step])}</Text>
        <Text style={styles.name} numberOfLines={1}>
          {order.firstTitle ?? t('orders.number', { name: order.name })}
        </Text>
        <Text style={styles.meta}>
          {order.name} · {orderDate(order.createdAt)}
        </Text>
        <Text style={styles.meta}>
          {items} · {formatPrice(order.total, order.currency)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={Brand.muted} />
    </Pressable>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.white },
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 32 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  info: { flex: 1, gap: 2 },
  step: { fontSize: 13, fontWeight: '800' },
  name: { fontSize: 15, fontWeight: '700', color: Brand.ink },
  meta: { fontSize: 13, color: Brand.muted },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: Brand.border, marginLeft: 78 },
  loading: { fontSize: 15, color: Brand.muted, textAlign: 'center', paddingVertical: 32 },
});
