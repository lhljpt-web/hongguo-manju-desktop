import type {Board, Catalog, Work} from '../shared/types';

const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_LENGTH = 128 * 1024;
const key = (board: Board) => `hongguo.catalogPreview.v1.${board}`;

function isWork(value: unknown): value is Work {
  const work = value as Partial<Work> | null;
  return !!work && typeof work.id === 'string' && typeof work.title === 'string' &&
    typeof work.cover === 'string' && typeof work.description === 'string' && typeof work.total === 'number' &&
    (work.categories === undefined || (Array.isArray(work.categories) && work.categories.every(item => typeof item === 'string')));
}

export function readCatalogPreview(board: Board): Catalog | null {
  try {
    const raw = localStorage.getItem(key(board));
    if (!raw || raw.length > MAX_LENGTH) return null;
    const {savedAt, catalog} = JSON.parse(raw);
    const age = Date.now() - savedAt;
    if (!Number.isFinite(savedAt) || age < 0 || age >= MAX_AGE_MS ||
      typeof catalog?.label !== 'string' || typeof catalog.source !== 'string' || typeof catalog.hasMore !== 'boolean' ||
      !Number.isSafeInteger(catalog.nextOffset) || catalog.nextOffset < 0 ||
      !Array.isArray(catalog.items) || !catalog.items.length || !catalog.items.every(isWork)) return null;
    return catalog;
  } catch {
    return null;
  }
}

export function saveCatalogPreview(board: Board, catalog: Catalog) {
  try {
    const entry = JSON.stringify({savedAt: Date.now(), catalog});
    if (entry.length <= MAX_LENGTH) localStorage.setItem(key(board), entry);
  } catch {
    // Browse normally when local storage is unavailable.
  }
}
