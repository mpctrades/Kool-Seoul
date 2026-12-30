import 'dotenv/config';
import { adminGraphql } from './shopify';

// koolseoul.com links open the iPhone app: Apple reads https://koolseoul.com/.well-known/apple-app-site-association, a
// page Shopify writes from this setting. Without --apply it only shows what is there. Needs the scopes
// read_/write_mobile_platform_applications, which Shopify Support has to allow for the app.
// Usage: npm run universal-links [-- --apply]
const APP_ID = '5AQ33B37J3.com.koolseoul.app';

type Apple = { __typename: string; id?: string; appId?: string; universalLinksEnabled?: boolean };

async function main() {
  const { mobilePlatformApplications: list } = await adminGraphql<{ mobilePlatformApplications: { nodes: Apple[] } }>(
    `query Apps { mobilePlatformApplications(first: 20) { nodes { __typename ... on AppleApplication { id appId universalLinksEnabled } } } }`,
  );
  const ours = list.nodes.find((a) => a.appId === APP_ID);
  console.log(ours ? `${APP_ID}: links ${ours.universalLinksEnabled ? 'on' : 'OFF'}` : `${APP_ID}: not set up`);
  if (ours?.universalLinksEnabled) return;
  if (!process.argv.includes('--apply')) {
    console.log('Nothing changed. Add --apply to turn the links on.');
    return;
  }
  if (ours) throw new Error('The app is there with links off: turn them on in Shopify');
  const { mobilePlatformApplicationCreate: r } = await adminGraphql<{
    mobilePlatformApplicationCreate: { userErrors: { message: string }[] };
  }>(
    `mutation LinkApp($input: MobilePlatformApplicationCreateInput!) {
      mobilePlatformApplicationCreate(input: $input) { mobilePlatformApplication { __typename } userErrors { field message } }
    }`,
    { input: { apple: { appId: APP_ID, universalLinksEnabled: true, sharedWebCredentialsEnabled: false, appClipsEnabled: false } } },
  );
  if (r.userErrors.length) throw new Error(r.userErrors.map((e) => e.message).join(', '));
  console.log('Links on. Check https://koolseoul.com/.well-known/apple-app-site-association');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
