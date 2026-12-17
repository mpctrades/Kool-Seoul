import 'dotenv/config';
import { adminGraphql } from './shopify';

// Subscribes the store's webhooks to this server. Safe to run again.
// Usage: npm run webhooks -- https://api.example.com
// Orders and fulfillments (order tracking) need the read_orders scope.
const TOPICS = ['PRODUCTS_CREATE', 'PRODUCTS_UPDATE', 'PRODUCTS_DELETE', 'INVENTORY_LEVELS_UPDATE', 'ORDERS_CREATE', 'ORDERS_CANCELLED', 'FULFILLMENTS_CREATE', 'FULFILLMENTS_UPDATE'];

async function main() {
  const base = process.argv[2] ?? process.env.PUBLIC_URL;
  if (!base?.startsWith('https://')) throw new Error('Pass the public https URL of this server');
  const uri = `${base.replace(/\/$/, '')}/webhooks/shopify`;

  const existing = await adminGraphql<{ webhookSubscriptions: { nodes: { id: string; topic: string; uri: string }[] } }>(
    `query ExistingWebhooks { webhookSubscriptions(first: 50) { nodes { id topic uri } } }`,
  );

  for (const topic of TOPICS) {
    if (existing.webhookSubscriptions.nodes.some((w) => w.topic === topic && w.uri === uri)) {
      console.log(`${topic}: already subscribed`);
      continue;
    }
    const { webhookSubscriptionCreate: r } = await adminGraphql<{
      webhookSubscriptionCreate: { webhookSubscription: { id: string } | null; userErrors: { message: string }[] };
    }>(
      `mutation CreateWebhook($topic: WebhookSubscriptionTopic!, $webhookSubscription: WebhookSubscriptionInput!) {
        webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhookSubscription) {
          webhookSubscription { id topic uri }
          userErrors { field message }
        }
      }`,
      { topic, webhookSubscription: { uri } },
    );
    if (r.userErrors.length > 0) throw new Error(`${topic}: ${r.userErrors.map((e) => e.message).join(', ')}`);
    console.log(`${topic}: subscribed → ${uri}`);
  }
  for (const w of existing.webhookSubscriptions.nodes.filter((w) => w.uri !== uri)) {
    console.log(`note: ${w.topic} also goes to ${w.uri}`);
  }
  console.log(
    `\nREMINDER — the GDPR compliance webhooks (customers/data_request, customers/redact, shop/redact)` +
    `\ncannot be subscribed here: set all three to ${uri} in the app's configuration` +
    `\n(Partner Dashboard → App setup → Compliance webhooks). The server already handles them (src/gdpr.ts).`,
  );
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
