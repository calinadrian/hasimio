import { engineBase } from './engine';
import {isTizenStandalone,standaloneAddonAvailable,standaloneHttpsUrl} from './webos/platform';
export type Video = { id: string; title?: string; name?: string; season?: number; seasonName?: string; episode?: number; released?: string; aired?: boolean; releaseSource?: 'tvmaze'; episodeDetailsSource?: 'tvmaze'; thumbnail?: string; overview?: string; description?: string; runtime?:string|number };
export type Meta = { id: string; type: string; name: string; originalName?: string; animeFormat?: string; seriesName?: string; seasonLabel?: string; seriesKeys?: string[]; seasonIds?: string[]; episodeDatesVersion?: number; imdbIds?: string[]; aliases?: string[]; poster?: string; background?: string; description?: string; releaseInfo?: string; released?: string; imdbRating?: string; votes?: number; genres?: string[]; runtime?: string; videos?: Video[]; category?: 'anime'; sourceUrl?: string; metadataFetchedAt?: number; metadataError?: string; metadataPartial?: boolean };
export type Resource = string | { name: string; types?: string[]; idPrefixes?: string[] };
export type Manifest = { id: string; name: string; version: string; description: string; logo?: string; resources: Resource[]; types: string[]; idPrefixes?: string[]; catalogs: { id: string; type: string; name?: string; extra?: { name: string; isRequired?: boolean }[] }[] };
export type Addon = { url: string; manifest: Manifest; enabled: boolean; builtin?: boolean };
export type Stream = { fileIdx?:number; subtitleTrack?: {url:string;label:string;language:string}; name?: string; title?: string; url?: string; externalUrl?: string; infoHash?: string; ytId?: string; provider?: string;quality?:string;seeders?:number;sizeBytes?:number;codec?:string;filename?:string;debrid?:'cached'|'uncached'; alsoFrom?:string[] };
export const cinemetaUrl = 'https://v3-cinemeta.strem.io/manifest.json';
export const kitsuUrl = 'https://kitsu.io/api/edge';
export const titlesUrl = '/api/extensions/titles/manifest.json';
// An open-ended catalog range only supplies a start year. Keep complete ranges intact.
export function releaseLabel(info?:string){return info?.trim().replace(/^(\d{4})\s*[-–—]$/,'$1');}
export function manifestUrl(input: string) {
  const url = new URL(input.trim().replace(/^stremio:\/\//i, 'https://'));
  if ((isTizenStandalone&&!standaloneHttpsUrl(url.href)) || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw new Error('Enter an HTTP or HTTPS manifest URL without embedded credentials.');
  if (!url.pathname.endsWith('/manifest.json')) url.pathname = url.pathname.replace(/\/$/, '') + '/manifest.json';
  url.hash = ''; return url.toString();
}
const strings = (value:unknown):value is string[] => Array.isArray(value) && value.every(item => typeof item === 'string');
const validResource = (r:Resource) => typeof r === 'string' || (typeof r?.name === 'string'
  && (r.types == null || strings(r.types)) && (r.idPrefixes == null || strings(r.idPrefixes)));
export function validCatalog(c:Manifest['catalogs'][number]) {
  return typeof c?.id === 'string' && typeof c.type === 'string' && (c.name == null || typeof c.name === 'string')
    && (c.extra == null || (Array.isArray(c.extra) && c.extra.every(extra => typeof extra?.name === 'string')));
}
export function validateManifest(value: unknown): Manifest {
  const m = value as Manifest;
  if (!m || typeof m.id !== 'string' || typeof m.name !== 'string' || typeof m.version !== 'string'
    || !Array.isArray(m.resources) || !m.resources.every(validResource) || !strings(m.types)
    || (m.idPrefixes != null && !strings(m.idPrefixes))
    || (m.catalogs != null && (!Array.isArray(m.catalogs) || !m.catalogs.every(validCatalog)))) {
    throw new Error('This URL did not return a valid Stremio add-on manifest.');
  }
  return { ...m, description: typeof m.description === 'string' ? m.description : '', catalogs:m.catalogs ?? [] };
}
export function supports(addon: Addon, resource: string, type: string, id: string) {
  return standaloneAddonAvailable(addon.url) && addon.enabled && addon.manifest.resources.some(r => {
    const entry = typeof r === 'string' ? { name: r } : r;
    const types = entry.types ?? addon.manifest.types;
    const prefixes = entry.idPrefixes ?? addon.manifest.idPrefixes;
    // Older profiles may contain routing fields that weren't checked at install time.
    return entry.name === resource && Array.isArray(types) && types.includes(type)
      && (prefixes == null || (Array.isArray(prefixes) && (!prefixes.length || prefixes.some(p => id.startsWith(p)))));
  });
}
export function resourceUrl(base: string, resource: string, type: string, id: string, extras?: Record<string,string>) {
  // Relative add-on URLs are served by Hasimio Engine (the built-in title index and Pirate Bay source).
  const url = new URL(base,engineBase()); url.pathname = url.pathname.replace(/\/manifest.json$/, '') + `/${resource}/${encodeURIComponent(type)}/${encodeURIComponent(id)}` + (extras && Object.keys(extras).length ? '/' + new URLSearchParams(extras).toString().replace(/\+/g,'%20') : '') + '.json'; return url.toString();
}
export async function getJson<T>(url: string, signal?: AbortSignal, timeoutMs = 15000, headers?: Record<string,string>): Promise<T> {
  const timeout = AbortSignal.timeout(timeoutMs);
  // Engine-only headers may contain private credentials. Never forward them through a redirect.
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, ...(headers ? {headers,redirect:'error'} : {}) });
  if (!response.ok) {
    // Hasimio Engine explains its own failures, such as a title index that is still being built.
    const detail = response.headers.get('content-type')?.includes('application/json') ? await response.json().then(body => typeof body?.error === 'string' ? body.error : '', () => '') : '';
    throw new Error(detail || `Source returned HTTP ${response.status}.`);
  }
  return response.json();
}
export const demo: Meta[] = [
  { id: 'tt1160419', type: 'movie', name: 'Dune', releaseInfo: '2021', imdbRating: '8.0', genres: ['Science Fiction', 'Adventure'], description: 'Paul Atreides journeys to the most dangerous planet in the universe to secure the future of his family and his people.', background: 'https://images.metahub.space/background/medium/tt1160419/img' },
  { id: 'tt11198330', type: 'series', name: 'House of the Dragon', releaseInfo: '2022–', genres: ['Fantasy', 'Drama'] },
  { id: 'tt11280740', type: 'series', name: 'Severance', releaseInfo: '2022–', genres: ['Drama', 'Science Fiction'] },
  { id: 'tt13443470', type: 'series', name: 'Wednesday', releaseInfo: '2022–', genres: ['Fantasy', 'Mystery'] },
  { id: 'tt1312171', type: 'series', name: 'The Umbrella Academy', releaseInfo: '2019–2024', genres: ['Action', 'Fantasy'] },
  { id: 'tt4574334', type: 'series', name: 'Stranger Things', releaseInfo: '2016–', genres: ['Drama', 'Science Fiction'] },
  { id: 'tt10872600', type: 'movie', name: 'Spider-Man: No Way Home', releaseInfo: '2021', genres: ['Action', 'Adventure'] },
  { id: 'tt1375666', type: 'movie', name: 'Inception', releaseInfo: '2010', genres: ['Science Fiction', 'Thriller'] },
  { id: 'tt0816692', type: 'movie', name: 'Interstellar', releaseInfo: '2014', genres: ['Science Fiction', 'Drama'] },
  { id: 'tt0903747', type: 'series', name: 'Breaking Bad', releaseInfo: '2008–2013', genres: ['Crime', 'Drama'] },
].map(m => ({ ...m, poster: `https://images.metahub.space/poster/medium/${m.id}/img` }));
export const openFilms: Meta[] = [
  { id: 'open:bbb', type: 'movie', name: 'Big Buck Bunny', releaseInfo: '2008', runtime: '10 min', genres: ['Animation'], poster: 'https://peach.blender.org/wp-content/uploads/title_anouncement.jpg', description: 'A gentle giant takes on a trio of mischievous woodland creatures. An open film by the Blender Foundation, licensed CC BY 3.0.' },
  { id: 'open:steel', type: 'movie', name: 'Tears of Steel', releaseInfo: '2012', runtime: '12 min', genres: ['Science Fiction'], poster: 'https://mango.blender.org/wp-content/uploads/2013/05/01_thom_celia_bridge.jpg', description: 'A group of warriors and scientists gathers in Amsterdam to save the world. An open film by the Blender Foundation, licensed CC BY 3.0.' }
];
export const demoAddon: Addon = { url: 'builtin:open-cinema', enabled: true, builtin: true, manifest: { id: 'org.hasimio.open', name: 'Open Cinema', version: '1.0.0', description: 'Two Creative Commons films from the Blender Foundation. Ready to play in your browser.', resources: ['catalog','meta','stream'], types: ['movie'], idPrefixes: ['open:'], catalogs: [{ id: 'open', type: 'movie', name: 'Open Cinema' }] } };
export function demoStreams(id: string): Stream[] { return [{ name: 'Open Cinema · MP4', title: 'Blender Foundation · CC BY 3.0', url: id === 'open:bbb' ? 'https://media.w3.org/2010/05/bunny/movie.mp4' : 'https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov' }]; }
export function safeHttp(url?: string) { if(isTizenStandalone)return standaloneHttpsUrl(url); if (!url) return undefined; try { const parsed = new URL(url); return ['https:','http:'].includes(parsed.protocol) ? parsed.href : undefined; } catch { return undefined; } }
export function datedVideos(meta: Meta): Video[] {
  const videos = meta.type === 'movie' && validRelease(meta.released)
    ? [{id:meta.id,title:'Movie release',released:meta.released}]
    : meta.videos ?? [];
  return [...new Map(videos.filter(v => typeof v.id === 'string' && validRelease(v.released)).map(v => [v.id,v])).values()];
}
export function validRelease(value?: string): boolean {
  // Date.parse silently rolls dates like February 30 into the next month.
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(T|$)/.test(value) || !Number.isFinite(Date.parse(value))) return false;
  const day = Number(value.slice(8,10));
  return day <= 28 || new Date(value.slice(0,10)).getUTCDate() === day;
}
/** When something comes out, or undefined without a real date. A date without a time starts at local midnight. */
export function releaseTime(value?: string): number | undefined {
  if (!validRelease(value)) return undefined;
  if (value!.includes('T')) return Date.parse(value!);
  return Date.parse(value + 'T00:00:00');
}
/**
 * The episodes already out, from a series' episodes in watching order. An undated episode after a dated one
 * is announced but not scheduled, unless a later regular episode is already out (a gap in the data) or the
 * provider says the episode aired (`aired`, e.g. a Kitsu season whose broadcast ended but whose episodes
 * carry no dates). Undated episodes before any dated one come from sources that leave dates out, so they
 * count as out. While a list is partial (`datesPending`, dates still loading), an undated episode says
 * nothing and counts as out too.
 */
export function releasedEpisodes(ordered: Video[], now = Date.now(), datesPending = false): Video[] {
  if (datesPending) return ordered.filter(video => { const time = releaseTime(video.released); return time === undefined || time <= now; });
  const times = ordered.map(video => releaseTime(video.released)), laterOut: boolean[] = [];
  for (let i = ordered.length - 1, seen = false; i >= 0; i--) {
    laterOut[i] = seen;
    if (times[i] !== undefined && times[i]! <= now && ordered[i].season !== 0) seen = true;
  }
  let datedBefore = false;
  return ordered.filter((video, i) => {
    const time = times[i], out = time !== undefined ? time <= now : video.aired === true || !datedBefore || laterOut[i];
    if (time !== undefined) datedBefore = true;
    return out;
  });
}
// Date-only releases count whole days in local time; timed releases count down to the minute.
export function releaseCountdown(released: string, now = Date.now()): string | undefined {
  if (!validRelease(released)) return undefined;
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (!released.includes('T')) {
    const [y, m, d] = released.split('-').map(Number), today = new Date(now);
    const days = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5);
    return days < 0 ? undefined : days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + plural(days, 'day');
  }
  const minutes = Math.ceil((Date.parse(released) - now) / 60000);
  if (minutes <= 0) return undefined;
  const days = Math.floor(minutes / 1440), hours = Math.floor(minutes % 1440 / 60), rest = minutes % 60;
  const parts = days ? [plural(days, 'day'), hours && plural(hours, 'hour')] : hours ? [plural(hours, 'hour'), rest && plural(rest, 'minute')] : [plural(rest, 'minute')];
  return 'In ' + parts.filter(Boolean).join(', ');
}
export function calendarEvents(library: Meta[], month: Date) {
  const start = new Date(month.getFullYear(),month.getMonth(),1).getTime();
  const end = new Date(month.getFullYear(),month.getMonth()+1,1).getTime();
  const events = [];
  for (const meta of library) {
    for (const video of datedVideos(meta)) {
      const time = releaseTime(video.released)!;
      if (time >= start && time < end) events.push({meta,video,day:new Date(time).getDate(),time});
    }
  }
  return events.sort((a,b) => a.time-b.time);
}
export function releaseRange(meta: Meta, now = Date.now()) {
  let next:Video|undefined, last:Video|undefined, nextTime = Infinity, lastTime = -Infinity;
  for (const video of datedVideos(meta)) {
    const time = releaseTime(video.released)!;
    if (time >= now && time < nextTime) { next = video; nextTime = time; }
    if (time > lastTime) { last = video; lastTime = time; }
  }
  return {next,last,nextTime};
}
export function nextRelease(meta: Meta, now = Date.now()) {
  return releaseRange(meta,now).next;
}
export function defaultEpisode(meta: Meta, now = Date.now()) {
  const episodes = meta.videos?.filter(v => v.episode != null) ?? [];
  const released = (v:Video) => (releaseTime(v.released) ?? Infinity) <= now;
  return episodes.find(v => v.season !== 0 && released(v))
    ?? episodes.find(released)
    ?? episodes.find(v => !validRelease(v.released));
}
export function episodeLabel(meta: Meta, video: Video) {
  if (meta.type === 'movie') return 'Movie release';
  return `${video.season != null ? `${seasonShortName(video)} · ` : ''}${video.episode != null ? `E${video.episode}` : 'Episode'}`;
}
// Anime seasons can carry their own name, such as "Final Season", where the number would mislead.
export function seasonShortName(video: Video) { return video.seasonName ?? `S${video.season}`; }

