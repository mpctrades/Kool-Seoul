/**
 * Which notifications the app's notification centre shows. One rule for the list, "mark as read" and
 * "mark all as read", so the unread count always matches what the customer sees.
 *
 *  - Order alerts (order_update, preorder_shipped) belong to the shop account of their order: shown only while
 *    that same account is linked to the phone (signed in). Guest orders and order alerts created before the
 *    account was recorded have no account: never shown. Their pushes follow the same rule
 *    (src/push.ts); one not pushed for that reason is shown when the account signs back in.
 *  - Alerts that were never sent because they no longer held (sold out again, bought since, past their deadline,
 *    over the daily/weekly cap) are left out. Those not sent only because the phone has notifications off
 *    ("no push token") are shown: the centre is where those customers see them. Pending ones (held by
 *    "do not disturb" or the cap until the morning) are shown too.
 */

export const ORDER_KINDS = ['order_update', 'preorder_shipped'] as const;

/** Why an order alert was not pushed: its account was not signed in on the phone. */
export const NOT_SIGNED_IN = 'order account not signed in';

/** SQL condition on notifications `n` joined with their device `d`. */
export const VISIBLE_IN_CENTRE = `(n.status <> 'skipped' OR n.error IN ('no push token', '${NOT_SIGNED_IN}'))
  AND (n.kind NOT IN ('order_update', 'preorder_shipped') OR (n.customer_id IS NOT NULL AND n.customer_id = d.customer_id))`;

/**
 * Sent with the list so the app knows this server filters order alerts by account. An app talking to a server
 * without it hides order alerts itself.
 */
export const CENTRE_FILTER = 'account-v1';
