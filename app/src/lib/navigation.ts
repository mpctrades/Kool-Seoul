import { router } from 'expo-router';

/** A page of the website on its own screen over the tabs, with a back arrow (`title` until the page has its own). */
export function openSitePage(path: string, title?: string) {
  router.push({ pathname: '/web', params: title ? { path, title } : { path } });
}
