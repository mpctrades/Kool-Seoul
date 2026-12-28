/**
 * Alert switches of one followed artist, on top of the two K-pop switches for all artists (src/preferences.ts):
 * an alert needs both. All on when an artist is followed, as before these switches existed. Concerts have no switch
 * here: only the general one.
 */
export const DEFAULT_ARTIST_ALERTS = {
  /** New albums and other releases, on pre-order or not. */
  releases: true,
  /** Last day of a pre-order, whatever the product. */
  preorderLastDay: true,
  /** New lightsticks and merch, on pre-order or not. */
  merch: true,
  /** A sold-out best-seller is back. */
  backInStock: true,
};

export type ArtistAlert = keyof typeof DEFAULT_ARTIST_ALERTS;
export type ArtistAlerts = Record<ArtistAlert, boolean>;
export const ARTIST_ALERT_KEYS = Object.keys(DEFAULT_ARTIST_ALERTS) as ArtistAlert[];

/** Stored choices on top of the defaults (unknown keys ignored). */
export function artistAlertsOf(stored: Partial<ArtistAlerts> | null | undefined): ArtistAlerts {
  const alerts = { ...DEFAULT_ARTIST_ALERTS };
  for (const key of ARTIST_ALERT_KEYS) if (typeof stored?.[key] === 'boolean') alerts[key] = stored[key];
  return alerts;
}

/** Lightsticks and merch, from the shop's tags (SM-Lightstick, SM-Merch, SM-Goods) or the title. Anything else is a release. */
export function isMerch(p: { tags: string[]; title: string }) {
  if (/light\s*-?\s*stick/i.test(p.title)) return true;
  const has = (re: RegExp) => p.tags.some((t) => re.test(t.trim()));
  return has(/^(sm-)?light\s*-?\s*sticks?$/i) || (has(/^(sm-)?(merch|goods)$/i) && !has(/^(sm-)?albums?$/i));
}

/** The switch a new product answers to: exactly one, so switching merch off never lets merch through as a "release". */
export function switchForNewProduct(p: { tags: string[]; title: string }): ArtistAlert {
  return isMerch(p) ? 'merch' : 'releases';
}
