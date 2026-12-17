import 'dotenv/config';

import { CONCERT_TYPE } from './kpop';
import { adminGraphql } from './shopify';

// Creates the "Concert" metaobject type the team fills in the Shopify admin (Content → Metaobjects).
// Merchant-owned on purpose: staff add and edit concerts; the server reads them (src/kpop.ts).
// Needs the write_metaobject_definitions scope. Safe to run again.
// Only useful with KPOP_ENABLED=1. Usage: npm run setup-metaobjects
const TYPE = CONCERT_TYPE;

const EXISTING = `query ConcertDefinition($type: String!) {
  metaobjectDefinitionByType(type: $type) { id name }
}`;

const CREATE = `mutation CreateConcertDefinition($definition: MetaobjectDefinitionCreateInput!) {
  metaobjectDefinitionCreate(definition: $definition) {
    metaobjectDefinition { id type name }
    userErrors { field message code }
  }
}`;

async function main() {
  const existing = await adminGraphql<{ metaobjectDefinitionByType: { id: string } | null }>(EXISTING, { type: TYPE });
  if (existing.metaobjectDefinitionByType) {
    console.log(`"${TYPE}" already exists (${existing.metaobjectDefinitionByType.id})`);
    return;
  }
  const field = (key: string, name: string, type: string, required = false, description?: string) => ({ key, name, type, required, description });
  const result = await adminGraphql<{
    metaobjectDefinitionCreate: { metaobjectDefinition: { id: string } | null; userErrors: { field: string[]; message: string }[] };
  }>(CREATE, {
    definition: {
      type: TYPE,
      name: 'Concert',
      displayNameKey: 'title',
      fieldDefinitions: [
        field('group', 'Group', 'single_line_text_field', true, 'Exactly as the product vendor, e.g. STRAY KIDS'),
        field('title', 'Title', 'single_line_text_field', false, 'e.g. STRAY KIDS World Tour'),
        field('city', 'City', 'single_line_text_field', true),
        field('country', 'Country', 'single_line_text_field', true, 'Alerts are sent for concerts in Europe only'),
        field('venue', 'Venue', 'single_line_text_field'),
        field('starts_at', 'Date and time', 'date_time', true),
        field('ticket_url', 'Tickets link', 'url'),
        field('lightstick', 'Lightstick product', 'product_reference', false, 'Shown with the concert; default: the group\'s lightstick'),
      ],
    },
  });
  const { metaobjectDefinition, userErrors } = result.metaobjectDefinitionCreate;
  if (userErrors.length > 0) throw new Error(userErrors.map((e) => `${e.field?.join('.')}: ${e.message}`).join('; '));
  console.log(`Created "${TYPE}" (${metaobjectDefinition!.id}). Add concerts in Shopify admin → Content → Metaobjects → Concert.`);
}

main().catch((err) => {
  console.error(err.message ?? err);
  process.exit(1);
});
