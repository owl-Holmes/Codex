/**
 * Client logic for SearchPanel.astro: debounced Pagefind search, filters, result list built from the
 * panel's <template>, "more results" button, and the query kept in the URL (`?q=`).
 */
import { excerptNodes, loadPagefind, type Pagefind, type PagefindFilters, type PagefindPage } from '../../lib/pagefind';

type Previews = Record<string, { section: string }>;

const PAGE_SIZE = 10;
const MAX_PASSAGES = 4;

/** Wires the search panel: form, filters, results and URL. */
export function setupSearchPage(panel: HTMLElement): void {
  const find = <T extends HTMLElement>(selector: string) => panel.querySelector<T>(selector)!;
  const form = find<HTMLFormElement>('form');
  const input = find<HTMLInputElement>('input');
  const filters = find('.filters');
  const status = find('.status');
  const list = find<HTMLOListElement>('.results');
  const more = find<HTMLButtonElement>('.more');
  const template = find<HTMLTemplateElement>('template');
  const text = panel.dataset;

  let index: Promise<[Pagefind, Previews]> | undefined;
  let pending: (() => Promise<PagefindPage>)[] = [];
  let selected: Record<string, string> = {};
  let sections: string[] = [];
  let run = 0; // identifies the latest search, so a slow older one never overwrites it
  let timer: number | undefined;

  const load = () =>
    (index ??= Promise.all([
      loadPagefind(text.bundle!).then(async (pagefind) => {
        await pagefind.options({ excerptLength: 36 });
        // Also needed for the filter values to come with the results.
        sections = Object.keys((await pagefind.filters())[text.section!] ?? {});
        return pagefind;
      }),
      fetch(text.previews!)
        .then((r) => r.json() as Promise<Previews>)
        .catch(() => ({})),
    ]));

  const renderResult = (page: PagefindPage, previews: Previews) => {
    const item = template.content.cloneNode(true) as DocumentFragment;
    const part = <T extends HTMLElement>(selector: string) => item.querySelector<T>(selector)!;
    const passages = page.sub_results ?? [];
    const link = part<HTMLAnchorElement>('.title a');
    link.href = page.url;
    link.textContent = page.meta.title ?? page.url;
    part('.trail').textContent = [text.site, previews[page.url]?.section].filter(Boolean).join(' › ');
    // A single matching passage has a cleaner excerpt: it does not run into its neighbours.
    const source = passages.length === 1 ? passages[0]! : page;
    const complete = /[.!?»](<\/mark>)?$/.test(source.excerpt);
    part('.excerpt').append(...excerptNodes(source.excerpt), complete ? '' : '…');
    const anchors = passages.filter((p) => p.url.includes('#')).slice(0, MAX_PASSAGES);
    const links = anchors.map((passage) => {
      const a = document.createElement('a');
      a.href = passage.url;
      a.textContent = passage.title;
      return a;
    });
    if (links.length) part('.passages').append(...links);
    else part('.passages').remove();
    return item;
  };

  /** Adds the next results (or starts the list again) and returns the first new title link. */
  const showResults = async (restart = false) => {
    const current = run;
    const [, previews] = await load();
    const pages = await Promise.all(pending.slice(0, PAGE_SIZE).map((data) => data()));
    if (current !== run) return;
    pending = pending.slice(PAGE_SIZE);
    if (restart) list.replaceChildren();
    const first = list.children.length;
    list.append(...pages.map((page) => renderResult(page, previews)));
    more.hidden = !pending.length;
    return list.children[first]?.querySelector('a');
  };

  const renderFilters = (available: PagefindFilters) => {
    const focused = (document.activeElement as HTMLSelectElement | null)?.name;
    const selects = Object.entries(available).flatMap(([name, counts]) => {
      const values = Object.keys(counts).filter((value) => counts[value] || selected[name] === value);
      if (!values.length) return [];
      const select = document.createElement('select');
      select.name = name;
      select.setAttribute('aria-label', name);
      select.append(new Option(name, ''), ...values.map((value) => new Option(value, value)));
      select.value = selected[name] ?? '';
      return [select];
    });
    filters.replaceChildren(...selects);
    selects.find((select) => select.name === focused)?.focus();
  };

  const search = async () => {
    clearTimeout(timer);
    const current = ++run;
    const query = input.value.trim();
    const url = new URL(location.href);
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    history.replaceState(history.state, '', url);
    if (!query) {
      selected = {};
      pending = [];
      list.replaceChildren();
      filters.replaceChildren();
      more.hidden = true;
      status.textContent = text.hint!;
      return;
    }
    try {
      const [pagefind] = await load();
      // Only content pages belong to a section: this leaves out the glossary, paths and other indexes.
      const pagesOnly = { [text.section!]: { any: sections } };
      const { results, totalFilters = {} } = await pagefind.search(query, { filters: { ...pagesOnly, ...selected } });
      if (current !== run) return;
      pending = results.map((result) => result.data);
      await showResults(true);
      if (current !== run) return;
      renderFilters(totalFilters);
      const count = results.length;
      status.textContent = count ? `${count} ${count > 1 ? text.many : text.one}` : text.empty!;
    } catch {
      if (current === run) status.textContent = text.unavailable!;
    }
  };

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void search();
  });
  input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(search, 150);
  });
  filters.addEventListener('change', (event) => {
    const { name, value } = event.target as HTMLSelectElement;
    selected = Object.fromEntries(Object.entries({ ...selected, [name]: value }).filter(([, v]) => v));
    void search();
  });
  // Keyboard users continue from the first new result.
  more.addEventListener('click', async () => (await showResults())?.focus());

  input.value = new URLSearchParams(location.search).get('q') ?? '';
  if (!input.value) input.focus();
  void search();
}
