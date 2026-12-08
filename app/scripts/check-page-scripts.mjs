// The scripts the app injects into the website are plain strings: TypeScript and lint can't see a
// syntax error inside them, and a broken one silently does nothing (the site's own bottom bar came back).
// Run: npm run check:scripts
import * as appMode from '../src/lib/app-mode.ts';

let failed = false;
for (const [name, value] of Object.entries(appMode)) {
  if (typeof value !== 'string' || !name.endsWith('_SCRIPT')) continue;
  try {
    new Function(value);
    console.log(`ok   ${name}`);
  } catch (e) {
    failed = true;
    console.error(`FAIL ${name}: ${e.message}`);
  }
}
process.exit(failed ? 1 : 0);
