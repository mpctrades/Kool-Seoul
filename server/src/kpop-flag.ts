/**
 * K-pop features (catalog sync of the K-pop collection, follower alerts, concerts from the calendar page
 * and the concert metaobjects) run only with KPOP_ENABLED=1. Kool Seoul's app has no "follow a group" or
 * concerts screen, so they are off by default and the server needs no K-pop setup to start.
 */
export const KPOP_ENABLED = process.env.KPOP_ENABLED === '1' || process.env.KPOP_ENABLED === 'true';
