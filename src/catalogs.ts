import {englishMeta} from './english-meta';
import {isWebOS,isTizenStandalone,standaloneAddonAvailable} from './webos/platform';
import {stremioSources,stremioManifests} from '../shared/stremio-sources.mjs';
import {kitsuCatalog,kitsuSeries} from '../shared/kitsu.mjs';
import {groupAnimeSeries,imdbAnimeMatch} from './anime-series';
import {torrentClawManifest} from '../shared/torrentclaw-manifest.mjs';
import {titleCatalogs,titleCatalogsVersion,titleCategory} from '../shared/title-categories.mjs';
import {rankSearch} from './search-rank';
import {providerMeta} from './provider-meta';
import {episodeOrder} from './playback-progress';
import { type Addon, type Meta, type Manifest, cinemetaUrl, kitsuUrl, titlesUrl, demoAddon, getJson, resourceUrl, supports, validCatalog, validRelease, releaseTime } from './media';

// Hasimio owns its catalogs: anime through its Kitsu adapter, movies and series through its own title index.
// Cinemeta stays recognised so existing installations migrate, and it can still be installed manually.
const searchAndSkip = [{name:'search'},{name:'skip'}];
export const cinemeta: Addon = {url:cinemetaUrl,enabled:true,manifest:{id:'com.linvo.cinemeta',name:'Cinemeta',version:'3.0.14',description:'Movie and series catalogs, artwork, descriptions, and episode release dates.',types:['movie','series'],idPrefixes:['tt'],resources:['catalog','meta'],catalogs:[{id:'top',type:'movie',name:'Popular movies',extra:searchAndSkip},{id:'top',type:'series',name:'Popular series',extra:searchAndSkip},{id:'imdbRating',type:'movie',name:'Top-rated movies',extra:[{name:'skip'}]},{id:'imdbRating',type:'series',name:'Top-rated series',extra:[{name:'skip'}]}]}};
export const titles: Addon = {url:titlesUrl,enabled:true,manifest:{id:'org.hasimio.titles',name:'Hasimio Titles',version:titleCatalogsVersion,description:isWebOS?'Online movie and series catalogs. No IMDb database is downloaded to the TV.':'Hasimio’s own movie and series index, built locally from IMDb’s public datasets. Wikipedia adds movie posters; TVmaze adds series artwork and episode air dates.',types:['movie','series'],idPrefixes:['tt'],resources:['catalog','meta'],catalogs:isTizenStandalone?titleCatalogs.filter(row=>['popular','new','romanian','top-rated'].includes(row.id)||!!titleCategory(row.type,row.id)?.genres?.length):titleCatalogs}};
// Runs once: Cinemeta becomes Hasimio Titles, keeping its enabled state. Installations without either receive Hasimio Titles.
export function replaceCinemeta(existing:Addon[]) {
  const replaced = existing.map(a => a.url === cinemetaUrl ? {...titles,enabled:a.enabled} : a).filter((a,index,all) => all.findIndex(other => other.manifest.id === a.manifest.id) === index);
  return replaced.some(a => a.manifest.id === titles.manifest.id) ? replaced : [...replaced,titles];
}
export const kitsu: Addon = {url:kitsuUrl,enabled:true,manifest:{id:'org.hasimio.kitsu',name:'Hasimio Anime',version:'1.0.0',description:'Hasimio’s anime catalog from Kitsu, with missing episode dates matched against TVmaze.',types:['anime','movie','series'],idPrefixes:['kitsu:'],resources:['catalog','meta'],catalogs:[{id:'kitsu-anime-trending',type:'anime',name:'Trending anime'},{id:'kitsu-anime-airing',type:'anime',name:'Airing anime',extra:[{name:'skip'}]},{id:'kitsu-anime-popular',type:'anime',name:'Popular anime',extra:[{name:'skip'}]},{id:'kitsu-anime-rating',type:'anime',name:'Top-rated anime',extra:[{name:'skip'}]},{id:'kitsu-anime-list',type:'anime',name:'Anime search',extra:[{name:'search',isRequired:true},{name:'skip'}]}]}};
export const pirateBay:Addon={url:'/api/extensions/piratebay/manifest.json',enabled:true,manifest:{id:'org.hasimio.piratebay',name:'The Pirate Bay',version:'1.1.0',description:'Movie, series and anime torrent sources from The Pirate Bay index via APIBay. Streams through Hasimio’s local torrent service.',resources:['stream'],types:['movie','series','anime'],idPrefixes:['tt','kitsu:'],catalogs:[]}};
export const yts:Addon={url:'/api/extensions/yts/manifest.json',enabled:true,manifest:{id:'org.hasimio.yts',name:'YTS',version:'1.0.0',description:'Alternative movie torrent sources from YTS. Streams through Hasimio’s local torrent service.',resources:['stream'],types:['movie'],idPrefixes:['tt'],catalogs:[]}};
export function addYtsSource(existing:Addon[]) {
  return existing.some(a=>a.manifest.id===yts.manifest.id||a.url===yts.url)?existing:[...existing,yts];
}
export const eztv:Addon={url:'/api/extensions/eztv/manifest.json',enabled:true,manifest:{id:'org.hasimio.eztv',name:'EZTV',version:'1.0.0',description:'Alternative series episode torrent sources from EZTV. Streams through Hasimio’s local torrent service.',resources:['stream'],types:['series'],idPrefixes:['tt'],catalogs:[]}};
export function addEztvSource(existing:Addon[]) {
  return existing.some(a=>a.manifest.id===eztv.manifest.id||a.url===eztv.url)?existing:[...existing,eztv];
}
export const torrentDownloads:Addon={url:'/api/extensions/torrentdownloads/manifest.json',enabled:true,manifest:{id:'org.hasimio.torrentdownloads',name:'TorrentDownloads',version:'1.0.0',description:'Alternative movie and series episode torrent sources from TorrentDownloads. Streams through Hasimio’s local torrent service.',resources:['stream'],types:['movie','series'],idPrefixes:['tt'],catalogs:[]}};
export function addTorrentDownloadsSource(existing:Addon[]) {
  return existing.some(a=>a.manifest.id===torrentDownloads.manifest.id||a.url===torrentDownloads.url)?existing:[...existing,torrentDownloads];
}
// EXT requires manual browser verification; keep it optional until browser playback access is integrated.
export const ext:Addon={url:'/api/extensions/ext/manifest.json',enabled:false,manifest:{id:'org.hasimio.ext',name:'EXT',version:'1.0.0',description:'Movie and series torrents from ext.to. Availability depends on EXT’s browser verification.',resources:['stream'],types:['movie','series'],idPrefixes:['tt'],catalogs:[]}};
export function addExtSource(existing:Addon[]){return existing.some(a=>a.manifest.id===ext.manifest.id||a.url===ext.url)?existing:[...existing,ext];}
// Off by default: TorrentClaw's network refuses some connections (HTTP 403), so users opt in from Extensions.
export const torrentClaw:Addon={url:'/api/extensions/torrentclaw/manifest.json',enabled:false,manifest:torrentClawManifest};
export function addTorrentClawSource(existing:Addon[]) {
  return existing.some(a=>a.manifest.id===torrentClaw.manifest.id||a.url===torrentClaw.url)?existing:[...existing,torrentClaw];
}
export const torrentio:Addon={url:'/api/extensions/torrentio/manifest.json',enabled:stremioSources.torrentio.enabled,manifest:stremioManifests.torrentio};
export const comet:Addon={url:'/api/extensions/comet/manifest.json',enabled:stremioSources.comet.enabled,manifest:stremioManifests.comet};
export function addStremioSource(existing:Addon[],source:Addon) {
  const key=source===torrentio?'torrentio':'comet';
  return existing.some(a=>a.manifest.id===source.manifest.id||a.url===source.url||a.url===stremioSources[key].manifestUrl||a.manifest.id===(key==='torrentio'?'com.stremio.torrentio.addon':'comet.elfhosted.com'))?existing:[...existing,source];
}
export function updatePlaybackAddon(existing:Addon[]) {
  return existing.map(a => [torrentClaw,pirateBay,titles].reduce((addon,current)=>addon.url === current.url && addon.manifest.id === current.manifest.id && addon.manifest.version !== current.manifest.version ? {...addon,manifest:current.manifest} : addon,a));
}
// Retired built-in sources stay removed when profiles are loaded, imported or synced.
export function removeRetiredSources(existing:Addon[]) {
  return existing.filter(addon=>addon.manifest.id!=='org.hasimio.filelist'&&!/^\/api\/extensions\/filelist(?:\/|$)/.test(addon.url));
}
export function migrateAnimeSource(existing:Addon[]) {
  return removeRetiredSources(existing).map(a => a.manifest.id === 'community.anime.kitsu' || a.manifest.id === kitsu.manifest.id || a.url === 'https://anime-kitsu.strem.fun/manifest.json' ? {...kitsu,enabled:a.enabled} : a)
    .filter((a,index,all) => all.findIndex(other=>other.manifest.id === a.manifest.id) === index);
}
export const defaultAddons = [demoAddon,titles,kitsu,pirateBay,yts,eztv,torrentDownloads,torrentClaw,torrentio,comet,ext];
// Sources served by Hasimio itself. Synced records may use these non-HTTP URLs.
export const builtinSourceUrls = defaultAddons.map(a => a.url).filter(url => !/^https?:/.test(url));
// One-time additions for existing installations, applied in order. A flag is set once, so later removals are preserved.
export const sourceMigrations:[flag:string,apply:(existing:Addon[])=>Addon[]][] = [
  ['hasimio:remove-filelist-v1',removeRetiredSources],
  ['hasimio:piratebay-v1',existing => existing.some(a => a.manifest.id === pirateBay.manifest.id) ? existing : [...existing,pirateBay]],
  ['hasimio:yts-v1',addYtsSource],['hasimio:eztv-v1',addEztvSource],['hasimio:torrentdownloads-v1',addTorrentDownloadsSource],
  ['hasimio:torrentclaw-v1',addTorrentClawSource],['hasimio:titles-v1',replaceCinemeta],
  ['hasimio:torrentio-v1',existing=>addStremioSource(existing,torrentio)],['hasimio:comet-v1',existing=>addStremioSource(existing,comet)],['hasimio:ext-v1',addExtSource],
];
export function addDefaultCatalogs(existing: Addon[]) {
  return [...existing,...[titles,kitsu].filter(source => !existing.some(a => a.manifest.id === source.manifest.id || a.url === source.url))];
}
// Search shows one row of the best matches across movies, series and anime (search-rank.ts): exact
// names, unless a far more popular title contains the query as whole words, then word matches by
// popularity. Each search row is ordered the same way, keeping the source's looser matches at its end.
export function topResults(rows:{items:Meta[]}[], query:string, limit = 12, {matchesOnly = false}:{matchesOnly?:boolean} = {}) {
  const seen = new Set<string>();
  return groupAnimeSeries(rankSearch(rows.flatMap(row => row.items).filter(meta => !seen.has(`${meta.type}:${meta.id}`) && seen.add(`${meta.type}:${meta.id}`)),query,{matchesOnly})).slice(0,limit);
}
export function removeBundledTitle(existing:Meta[]) {
  return existing.filter(meta=>!(meta.id==='tt28504410'&&meta.type==='series'));
}
export type CatalogRow = {key:string;title:string;source:string;items:Meta[];addon:Addon;catalog:Manifest['catalogs'][number];skip:number;hasMore:boolean;romanian?:import('./romanian-availability').RomanianState};
export function catalogSelection(addons: Addon[], query: string, filter: string) {
  return addons.filter(a => standaloneAddonAvailable(a.url) && a.enabled && !a.builtin && Array.isArray(a.manifest.catalogs)).flatMap(addon => addon.manifest.catalogs.filter(c => {
    if (!validCatalog(c)) return false;
    const anime = c.type === 'anime' || addon.manifest.id === kitsu.manifest.id;
    if (filter === 'Anime' && !anime) return false;
    if (filter === 'Movies' && c.type !== 'movie') return false;
    if (filter === 'Series' && c.type !== 'series') return false;
    if (query && !c.extra?.some(e => e.name === 'search')) return false;
    // “All” shows the home categories (shared/title-categories.mjs); the Movies, Series and Anime tabs show
    // every row, including the all-time lists that mostly repeat the categories' leaders.
    // The TV keeps its short home; category rows are for the Movies and Series tabs there.
    if (filter === 'All' && !query && addon.manifest.id === titles.manifest.id && (c.id === 'top-rated' && !isWebOS || titleCategory(c.type,c.id) && (isWebOS || !titleCategory(c.type,c.id)!.home))) return false;
    if (filter === 'All' && !query && !isWebOS && addon.manifest.id === kitsu.manifest.id && (c.id === 'kitsu-anime-popular' || c.id === 'kitsu-anime-rating')) return false;
    return !c.extra?.some(e => e.isRequired && (e.name !== 'search' || !query));
  }).map(catalog => ({addon,catalog})));
}
export async function loadCatalog(addon:Addon, catalog:Manifest['catalogs'][number], query:string, skip = 0, signal?:AbortSignal): Promise<CatalogRow> {
  const extras:Record<string,string> = {};
  if (query) extras.search = query;
  if (skip) extras.skip = String(skip);
  const result = addon.manifest.id === kitsu.manifest.id
    ? await kitsuCatalog(catalog.id,query,skip,signal)
    : await getJson<{metas:Meta[];hasMore?:boolean;nextSkip?:number}>(resourceUrl(addon.url,'catalog',catalog.type,catalog.id,extras),signal);
  if (!Array.isArray(result.metas)) throw new Error(`${addon.manifest.name} returned an invalid catalog.`);
  const anime = catalog.type === 'anime' || addon.manifest.id === kitsu.manifest.id;
  let items:Meta[] = result.metas.flatMap(raw => {
    const meta = providerMeta(raw,catalog.type);
    return meta ? [englishMeta({...meta,category:anime ? 'anime' : meta.category,sourceUrl:addon.url})] : [];
  });
  if(query)items=topResults([{items}],query,items.length);
  const label = anime ? 'Anime' : catalog.type === 'series' ? 'Series' : catalog.type === 'movie' ? 'Movies' : catalog.type;
  // Search results are named by what they hold; browsing keeps the catalog's own name.
  const title = query ? label : catalog.name ? /movie|series|anime/i.test(catalog.name) ? catalog.name : `${catalog.name} · ${label}` : `${addon.manifest.name} · ${label}`;
  if(isWebOS)items=items.slice(0,30);
  return {key:`${addon.manifest.id}:${catalog.type}:${catalog.id}`,title,source:addon.manifest.name,items,addon,catalog,skip:'nextSkip' in result && Number.isSafeInteger(result.nextSkip) && Number(result.nextSkip)>skip ? Number(result.nextSkip) : skip+(isWebOS?Math.min(30,result.metas.length):result.metas.length),hasMore:(result.hasMore ?? items.length > 0) && !!catalog.extra?.some(e => e.name === 'skip')};
}
const imdbAnimeLookups=new Map<string,Meta|null>();
// Finds the anime for an IMDb series that no loaded catalog covers, as on the Series tab. Bounded so a slow
// Kitsu cannot hold up the details, and failures are not remembered so the next open tries again.
export async function findImdbAnime(meta:Meta, signal?:AbortSignal, fetchImpl?:typeof fetch):Promise<Meta|undefined> {
  const known=imdbAnimeLookups.get(meta.id);
  if(known!==undefined)return known??undefined;
  const timeout=AbortSignal.timeout(3000);
  const bounded=signal?AbortSignal.any([signal,timeout]):timeout;
  const search=async(name:string)=>imdbAnimeMatch(meta,(await kitsuCatalog('kitsu-anime-list',name,0,bounded,fetchImpl)).metas);
  let match=await search(meta.name);
  for(const alias of meta.aliases??[])match??=await search(alias);
  if(imdbAnimeLookups.size>=200)imdbAnimeLookups.clear();
  imdbAnimeLookups.set(meta.id,match?{...match,sourceUrl:kitsuUrl}:null);
  return imdbAnimeLookups.get(meta.id)??undefined;
}
export function needsMetadata(meta:Meta, now = Date.now()) {
  // Anime saved before seasons were merged still holds a single season.
  if (meta.id.startsWith('kitsu:') && meta.type !== 'movie' && !meta.seasonIds && !meta.metadataError) return true;
  // Refresh older Kitsu entries with episode metadata gaps once. Respect retry cooldowns and
  // don't force-refresh seasons whose missing artwork is for episodes not yet released.
  if (meta.id.startsWith('kitsu:') && meta.type !== 'movie' && !meta.metadataError && !meta.metadataPartial && (meta.episodeDatesVersion??0)<2 && meta.videos?.some(v=>!validRelease(v.released)||((releaseTime(v.released)??Infinity)<=now&&(!v.thumbnail||!(v.title||v.name)?.trim())))) return true;
  return !meta.metadataFetchedAt || now - meta.metadataFetchedAt >= (meta.metadataError ? 10*60*1000 : meta.metadataPartial ? 60*1000 : 6*60*60*1000);
}
// onPartial receives an anime's opened season before its other seasons are known, so its sources can be
// searched early. It is marked metadataPartial and must not be cached or saved.
export async function loadMetadata(meta:Meta, addons:Addon[], signal?:AbortSignal, onPartial?:(partial:Meta)=>void): Promise<Meta> {
  if (meta.id.startsWith('open:')) return {...meta,metadataFetchedAt:Date.now(),metadataError:undefined};
  const sources = migrateAnimeSource(addons).filter(a => !a.builtin && supports(a,'meta',meta.type,meta.id)).sort((a,b) => Number(b.url === meta.sourceUrl)-Number(a.url === meta.sourceUrl));
  const controller=new AbortController();
  const requestSignal=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
  const merge=(loaded:Meta,source:Addon):Meta=>{
    const knownVideos=new Map(meta.videos?.map(video=>[video.id,video]));
    const videos=loaded.videos?.map(video=>{
      const known=knownVideos.get(video.id);
      knownVideos.delete(video.id);
      const merged={...known,...video};
      if(!validRelease(video.released)&&validRelease(known?.released))merged.released=known!.released;
      // A partial list carries IMDb's placeholder names ("Episode #23.7"); keep names already known.
      if(loaded.metadataPartial===true&&known?.title)merged.title=known.title;
      if(loaded.metadataPartial && meta.seasonIds && known?.season!=null)merged.season=known.season;
      return merged;
    });
    // A provider can temporarily omit a season. Only a complete reply may remove saved episodes.
    if(loaded.metadataPartial && videos && knownVideos.size) {
      videos.push(...knownVideos.values());
      videos.sort(episodeOrder);
    }
    const seasonIds=loaded.metadataPartial && meta.seasonIds
      ? [...new Set([...meta.seasonIds,...(loaded.seasonIds??[])])] : loaded.seasonIds??meta.seasonIds;
    // A merged anime is always the same title, whichever season's card opened it.
    return englishMeta({
      ...meta,...loaded,seasonIds,type:meta.type,
      seasonLabel:loaded.seasonIds ? loaded.seasonLabel : loaded.seasonLabel??meta.seasonLabel,
      category:meta.category ?? (source.manifest.id === kitsu.manifest.id ? 'anime' : undefined),
      sourceUrl:source.url,videos:videos??meta.videos,metadataFetchedAt:Date.now(),
      metadataError:undefined,metadataPartial:loaded.metadataPartial===true,
    });
  };
  let settled=false;
  try {
    // Give the original provider a short head start, then let a healthy fallback
    // answer without waiting for the first provider's full network timeout.
    return await Promise.any(sources.map(async(source,index)=>{
      if(index)await new Promise<void>((resolve,reject)=>{
        const cancel=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));};
        const timer=setTimeout(()=>{requestSignal.removeEventListener('abort',cancel);resolve();},index*300);
        if(requestSignal.aborted)cancel();else requestSignal.addEventListener('abort',cancel,{once:true});
      });
      const partial=onPartial&&((loaded:Meta)=>{
        const early=providerMeta(loaded,meta.type);
        if(early&&!settled&&!requestSignal.aborted)onPartial({...merge(early,source),metadataPartial:true});
      });
      const result = source.manifest.id === kitsu.manifest.id
        ? {meta:await kitsuSeries(meta.id,requestSignal,undefined,partial)}
        : await getJson<{meta:Meta}>(resourceUrl(source.url,'meta',meta.type,meta.id),requestSignal);
      const loaded=providerMeta(result.meta,meta.type);
      if (!loaded || (loaded.id!==meta.id && !(source.manifest.id===kitsu.manifest.id && loaded.seasonIds?.includes(meta.id)))) {
        throw new Error('Invalid metadata response.');
      }
      const updated=merge(loaded,source);
      settled=true;
      return updated;
    }));
  }catch{if(signal?.aborted)throw new DOMException('Aborted','AbortError');}
  finally{controller.abort();}
  return {...meta,metadataFetchedAt:Date.now(),metadataError:sources.length ? 'Release information could not be updated. Retry refresh.' : 'Enable a matching metadata extension to load release dates.'};
}
const pause=(ms:number,signal?:AbortSignal)=>new Promise<void>((resolve,reject)=>{
  if(signal?.aborted){reject(new DOMException('Aborted','AbortError'));return;}
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',cancel);resolve();},ms);
  const cancel=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));};
  signal?.addEventListener('abort',cancel,{once:true});
});
/**
 * When TVmaze is slow, Hasimio Titles answers within about a second with IMDb's episode list, which has no air
 * dates and placeholder names, marked partial, and keeps fetching TVmaze. Ask again a few times so the dated list
 * replaces it. Returns the last answer, which may still be partial when TVmaze stays unavailable.
 */
export async function completeMetadata(meta:Meta,addons:Addon[],signal?:AbortSignal,{attempts=4,delay=1500,load=loadMetadata}:{attempts?:number;delay?:number;load?:typeof loadMetadata}={}):Promise<Meta>{
  let current=meta;
  for(let attempt=0;current.metadataPartial&&!current.metadataError&&attempt<attempts;attempt++){
    await pause(delay,signal);
    current=await load(current,addons,signal);
  }
  return current;
}
// Group background answers before replacing a whole library or compressing
// its cached episode metadata. Keep foreground title lookups immediate.
export async function refreshInBatches(metas:Meta[],addons:Addon[],signal:AbortSignal,commit:(results:[Meta,Meta][])=>void){
  let pending:[Meta,Meta][]=[];
  let timer:ReturnType<typeof setTimeout>|undefined;
  const flush=()=>{
    clearTimeout(timer);
    timer=undefined;
    const batch=pending;
    pending=[];
    if(!signal.aborted&&batch.length)commit(batch);
  };
  try{
    await loadMetadataQueue(metas,addons,signal,(updated,original)=>{
      pending.push([updated,original]);
      timer??=setTimeout(flush,300);
    });
  }finally{flush();}
}

/**
 * Loads titles a few at a time, handing each answer to onLoaded at once. A partial answer goes to the back of the
 * queue and is asked for again (after a short pause) up to `retries` times, so slow TVmaze dates never hold up the rest.
 */
export async function loadMetadataQueue(metas:Meta[],addons:Addon[],signal:AbortSignal,onLoaded:(updated:Meta,original:Meta)=>void,{workers=3,retries=3,delay=1500,load=loadMetadata}:{workers?:number;retries?:number;delay?:number;load?:typeof loadMetadata}={}):Promise<void>{
  const queue=metas.map(meta=>({meta,original:meta,tries:0}));
  async function worker(){
    while(queue.length&&!signal.aborted){
      const item=queue.shift()!;
      try{
        const updated=item.tries?await completeMetadata(item.meta,addons,signal,{attempts:1,delay,load}):await load(item.meta,addons,signal);
        if(signal.aborted)return;
        onLoaded(updated,item.original);
        if(updated.metadataPartial&&!updated.metadataError&&item.tries<retries)queue.push({meta:updated,original:item.original,tries:item.tries+1});
      }catch{if(signal.aborted)return;}
    }
  }
  await Promise.all(Array.from({length:Math.min(workers,queue.length)},worker));
}

