/**
 * Browser-side access to the Pagefind index (generated after `astro build`): types, lazy loading and
 * safe excerpts. Used by the quick-search palette and the search page.
 */

/** A matching passage: the page itself or one of its headings (`#anchor` URL). */
export interface PagefindHit {
  url: string;
  /** Escaped HTML where only `<mark>` elements surround the matching words. */
  excerpt: string;
}

/** Full data of one result page. */
export interface PagefindPage extends PagefindHit {
  meta: { title?: string };
  sub_results?: (PagefindHit & { title: string })[];
}

/** Number of pages per value, for each filter name. */
export type PagefindFilters = Record<string, Record<string, number>>;

interface PagefindSearch {
  results: { data: () => Promise<PagefindPage> }[];
  totalFilters?: PagefindFilters;
}

/** The part of the Pagefind API used by the site. */
export interface Pagefind {
  options: (options: { excerptLength?: number }) => Promise<void>;
  filters: () => Promise<PagefindFilters>;
  search: (
    query: string,
    options?: { filters?: Record<string, string | { any: string[] }> },
  ) => Promise<PagefindSearch>;
}

/** Imports Pagefind from its bundle folder; rejects when the index is not built (dev mode). */
export function loadPagefind(bundle: string): Promise<Pagefind> {
  return import(/* @vite-ignore */ `${bundle}pagefind.js`) as Promise<Pagefind>;
}

/** Turns an excerpt into DOM nodes, keeping only its text and its `<mark>` highlights. */
export function excerptNodes(excerpt: string): Node[] {
  const { body } = new DOMParser().parseFromString(excerpt, 'text/html');
  return [...body.childNodes].map((node) => {
    const text = node.textContent ?? '';
    if (node.nodeName !== 'MARK') return document.createTextNode(text);
    const mark = document.createElement('mark');
    mark.textContent = text;
    return mark;
  });
}
