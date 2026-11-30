import { type Addon, type Meta, validateManifest } from './media';

// Libraries live in each site's own storage, so moving between a LAN copy and a hosted copy goes through a file.
export const LIBRARY_FORMAT = 'hasimio-library';
export type LibraryFile = { format: typeof LIBRARY_FORMAT; version: 1; exportedAt: string; library: Meta[]; watchLater?: Meta[]; addons: Addon[] };
export function exportLibrary(library: Meta[], addons: Addon[], now = new Date(), watchLater?: Meta[]): LibraryFile {
  return { format: LIBRARY_FORMAT, version: 1, exportedAt: now.toISOString(), library, ...(watchLater?.length ? { watchLater } : {}), addons: addons.filter(a => !a.builtin) };
}
function addonUrl(url: unknown) {
  if (typeof url !== 'string') return false;
  if (url.startsWith('/api/')) return true;
  try { const parsed = new URL(url); return ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password; } catch { return false; }
}
const validMeta = (m: unknown): m is Meta => Boolean(m) && typeof (m as Meta).id === 'string' && typeof (m as Meta).type === 'string' && typeof (m as Meta).name === 'string';
export function parseLibrary(text: string) {
  let data: Partial<LibraryFile>;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not a Hasimio library export.'); }
  if (!data || data.format !== LIBRARY_FORMAT || data.version !== 1 || !Array.isArray(data.library)) throw new Error('This file is not a Hasimio library export.');
  const library = data.library.filter(validMeta);
  const watchLater = Array.isArray(data.watchLater) ? data.watchLater.filter(validMeta) : [];
  const addons = (Array.isArray(data.addons) ? data.addons : []).flatMap(a => {
    if (!a || a.builtin || !addonUrl(a.url)) return [];
    try { return [{ url: a.url, manifest: validateManifest(a.manifest), enabled: a.enabled !== false }]; } catch { return []; }
  });
  return { library, watchLater, addons };
}
export function mergeTitleList(current: Meta[], incoming: Meta[]) {
  const keys = new Set(current.map(m => `${m.type}:${m.id}`));
  const added = incoming.filter(m => { const key = `${m.type}:${m.id}`; if (keys.has(key)) return false; keys.add(key); return true; });
  return { items: [...current, ...added], added: added.length };
}
// Existing entries win; only titles and extensions not already here are added.
export function mergeLibrary(current: { library: Meta[]; addons: Addon[] }, incoming: { library: Meta[]; addons: Addon[] }) {
  const mergedTitles = mergeTitleList(current.library, incoming.library);
  const sources = new Set(current.addons.map(a => a.manifest.id));
  const addons = incoming.addons.filter(a => { if (sources.has(a.manifest.id)) return false; sources.add(a.manifest.id); return true; });
  return { library: mergedTitles.items, addons: [...current.addons, ...addons], added: { titles: mergedTitles.added, addons: addons.length } };
}
