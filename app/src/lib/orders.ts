/**
 * Orders paid from the app's cart on this phone (iPhone only), from the Kool Seoul server (GET /api/orders and
 * /api/orders/<id>, server/src/orders-api.ts), which follows Shopify's orders and parcels. Orders made on the website
 * in a browser are not known there. Only the orders of the account signed in now: the server filters them, and the screens
 * wait for a store page to say who that is (components/orders.tsx, ForAccount). Nothing is kept on the phone: an order names what somebody bought.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { language, type StringKey } from '@/lib/i18n';
import { callServer, currentCustomerId, onAccountChange } from '@/lib/push-server';

const STEPS = ['confirmed', 'shipped', 'out_for_delivery', 'delivered', 'problem', 'cancelled'] as const;
export type OrderStep = (typeof STEPS)[number];

export type Shipment = {
  id: number;
  /** Shopify's shipment_status (in_transit, delivered…), or null when the carrier has said nothing yet. */
  status: string | null;
  trackingCompany: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippedAt: string;
};

export type Order = {
  id: number;
  /** "#10482" */
  name: string;
  /** Shopify's page for this order. */
  statusUrl: string | null;
  /** Cents, in `currency`. */
  total: number;
  currency: string;
  itemCount: number;
  firstTitle: string | null;
  image: string | null;
  createdAt: string;
  step: OrderStep;
  shipments: Shipment[];
};

function valid(o: unknown): o is Order {
  const x = o as Order;
  return !!x && typeof x.id === 'number' && typeof x.name === 'string' && typeof x.total === 'number' && typeof x.currency === 'string'
    && STEPS.includes(x.step) && Array.isArray(x.shipments);
}

// As last loaded while the app runs: an order opened from the list shows at once.
let loaded: Order[] = [];
export function loadedOrder(id: string) {
  return loaded.find((o) => String(o.id) === id) ?? null;
}

export function forgetOrders() {
  loaded = [];
}

// Sign-in, sign-out or another account: the orders in memory are somebody else's.
if (Platform.OS === 'ios') onAccountChange(forgetOrders);

/** The account whose orders may show: its id, null when signed out, undefined until a store page has said. */
export function useOrderAccount() {
  return useSyncExternalStore(onAccountChange, currentCustomerId);
}

/** Newest first. Throws when the server cannot be reached. */
export async function loadOrders(): Promise<Order[]> {
  const account = currentCustomerId();
  const res = await callServer<{ orders?: unknown[] }>('GET', '/api/orders');
  if (!Array.isArray(res?.orders)) throw new Error('bad answer');
  if (account !== currentCustomerId()) throw new Error('account changed');
  loaded = res.orders.filter(valid);
  return loaded;
}

/** 'unknown': not an order of this account on this phone. */
export async function loadOrder(id: string): Promise<Order | 'unknown'> {
  if (!/^\d{1,16}$/.test(id)) return 'unknown';
  let res: unknown;
  try {
    res = await callServer<unknown>('GET', `/api/orders/${id}`);
  } catch (e) {
    if (e instanceof Error && /: 404$/.test(e.message)) return 'unknown';
    throw e;
  }
  if (!valid(res)) throw new Error('bad answer');
  return res;
}

export const STEP_LABEL: Record<OrderStep, StringKey> = {
  confirmed: 'orders.preparing',
  shipped: 'orders.shipped',
  out_for_delivery: 'orders.outForDelivery',
  delivered: 'orders.delivered',
  problem: 'orders.problem',
  cancelled: 'orders.cancelled',
};

/** What the carrier last said about one parcel. */
export function parcelLabel(status: string | null): StringKey {
  switch (status) {
    case 'delivered':
      return 'orders.delivered';
    case 'out_for_delivery':
      return 'orders.outForDelivery';
    case 'attempted_delivery':
    case 'failure':
      return 'orders.problem';
    case 'ready_for_pickup':
      return 'orders.pickup';
    case 'in_transit':
      return 'orders.inTransit';
    default:
      return 'orders.shipped';
  }
}

/** "14 Mar 2027" in the phone's language. */
export function orderDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat(language === 'ja' ? 'ja-JP' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}
