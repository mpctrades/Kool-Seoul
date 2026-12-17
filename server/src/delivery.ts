/**
 * Delivery from Seoul, in days (EMS estimates: adjust with real carrier data). Decides how early the
 * concert reminder goes out: a lightstick ordered at the reminder must arrive before the concert.
 */
const DELIVERY_DAYS: Record<string, number> = {
  FR: 7, DE: 7, BE: 7, NL: 7, LU: 7, CH: 8, AT: 8, GB: 8, IE: 9, IT: 9, ES: 9, PT: 10, DK: 9, SE: 10,
};
const DEFAULT_DELIVERY_DAYS = 14;

/** Quick delivery: reminded 15 days before; otherwise 30 days before. */
export const REMINDER_LEAD_DAYS = { quick: 15, slow: 30 };
const QUICK_DELIVERY_DAYS = 10;

export function deliveryDays(country: string | null | undefined) {
  return DELIVERY_DAYS[(country ?? '').toUpperCase()] ?? DEFAULT_DELIVERY_DAYS;
}

export function reminderLeadDays(country: string | null | undefined) {
  return deliveryDays(country) <= QUICK_DELIVERY_DAYS ? REMINDER_LEAD_DAYS.quick : REMINDER_LEAD_DAYS.slow;
}

/** European countries: ISO codes, and the names the team may type (FR / EN / DE). */
const EUROPE = new Set(
  [
    'FR', 'DE', 'BE', 'NL', 'LU', 'CH', 'AT', 'GB', 'UK', 'IE', 'IT', 'ES', 'PT', 'DK', 'SE', 'NO', 'FI', 'PL', 'CZ', 'HU',
    'GR', 'RO', 'BG', 'HR', 'SI', 'SK', 'EE', 'LV', 'LT', 'IS', 'MT', 'CY', 'RS',
    'FRANCE', 'GERMANY', 'ALLEMAGNE', 'DEUTSCHLAND', 'BELGIUM', 'BELGIQUE', 'BELGIEN', 'NETHERLANDS', 'PAYS-BAS', 'NIEDERLANDE',
    'LUXEMBOURG', 'LUXEMBURG', 'SWITZERLAND', 'SUISSE', 'SCHWEIZ', 'AUSTRIA', 'AUTRICHE', 'ÖSTERREICH', 'UNITED KINGDOM',
    'ROYAUME-UNI', 'ENGLAND', 'ANGLETERRE', 'IRELAND', 'IRLANDE', 'ITALY', 'ITALIE', 'ITALIEN', 'SPAIN', 'ESPAGNE', 'SPANIEN',
    'PORTUGAL', 'DENMARK', 'DANEMARK', 'SWEDEN', 'SUÈDE', 'SCHWEDEN', 'NORWAY', 'NORVÈGE', 'FINLAND', 'FINLANDE', 'POLAND',
    'POLOGNE', 'POLEN', 'CZECHIA', 'CZECH REPUBLIC', 'HUNGARY', 'HONGRIE', 'GREECE', 'GRÈCE', 'ROMANIA', 'ROUMANIE',
  ].map((c) => c.toUpperCase()),
);

export function isEurope(country: string | null | undefined) {
  return EUROPE.has((country ?? '').trim().toUpperCase());
}
