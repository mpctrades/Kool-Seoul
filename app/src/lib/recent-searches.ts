/** The last searches made in the app's search screen (iPhone only), kept on the phone only. */
import { File, Paths } from 'expo-file-system';

const MAX = 8;
const file = new File(Paths.document, 'recent-searches.json');

export function recentSearches(): string[] {
  try {
    const list = file.exists ? JSON.parse(file.textSync()) : [];
    return Array.isArray(list) ? list.filter((q): q is string => typeof q === 'string' && !!q).slice(0, MAX) : [];
  } catch {
    return [];
  }
}

/** Newest first, each search once. Returns the new list. */
export function addRecentSearch(query: string): string[] {
  const list = [query, ...recentSearches().filter((q) => q.toLowerCase() !== query.toLowerCase())].slice(0, MAX);
  try {
    file.write(JSON.stringify(list));
  } catch {}
  return list;
}

export function clearRecentSearches() {
  try {
    if (file.exists) file.delete();
  } catch {}
}
