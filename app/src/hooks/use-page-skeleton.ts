import { useCallback, useEffect, useRef, useState } from 'react';

import { skeletonKindFor, type SkeletonKind } from '@/components/page-skeleton';
import { isSiteUrl } from '@/lib/site';

// Page changes: a placeholder only for pages slower than this, and never longer than the max.
const DELAY_MS = 300;
const MAX_MS = 6000;

/**
 * The loading placeholder of a WebView screen: shown until its first page draws, then again on slow
 * page changes on the shop (after DELAY_MS, so fast pages never flash it).
 *  - pageStarting(url): a page started loading.
 *  - pageShown(): it drew its first content (or finished loading).
 * `kind` is the placeholder to show now, or null.
 */
export function usePageSkeleton(firstUrl: string) {
  const [firstShown, setFirstShown] = useState(false);
  const firstShownRef = useRef(false);
  const [navKind, setNavKind] = useState<SkeletonKind | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const pageStarting = useCallback((url: string) => {
    if (!firstShownRef.current || !isSiteUrl(url)) return;
    const kind = skeletonKindFor(url);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setNavKind(kind);
      timer.current = setTimeout(() => setNavKind(null), MAX_MS);
    }, DELAY_MS);
  }, []);

  const pageShown = useCallback(() => {
    clearTimeout(timer.current);
    setNavKind(null);
    firstShownRef.current = true;
    setFirstShown(true);
  }, []);

  return { kind: firstShown ? navKind : skeletonKindFor(firstUrl), pageStarting, pageShown };
}
