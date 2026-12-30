import {englishMeta} from './english-meta';
import {getJson,resourceUrl,validCatalog,type Addon,type Meta} from './media';
import {providerMeta} from './provider-meta';
import {newestFirst,progressKey,type ProgressMap} from './playback-progress';

// Recommendations come from catalogs named `similar` whose required `similar` extra is the title to match,
// as Hasimio Titles serves them. Results are kept for the session, since they change only with the index.
const cache=new Map<string,Meta[]>();
const cacheLimit=100;

export function similarSource(addons:Addon[],meta:Pick<Meta,'type'|'id'>){
  return addons.find(addon=>addon.enabled&&!addon.builtin&&Array.isArray(addon.manifest.idPrefixes)&&addon.manifest.idPrefixes.some(prefix=>meta.id.startsWith(prefix))&&
    Array.isArray(addon.manifest.catalogs)&&addon.manifest.catalogs.some(catalog=>validCatalog(catalog)&&catalog.id==='similar'&&catalog.type===meta.type&&catalog.extra?.some(extra=>extra.name==='similar')));
}

export async function similarTitles(addons:Addon[],meta:Pick<Meta,'type'|'id'>,signal?:AbortSignal):Promise<Meta[]>{
  const addon=similarSource(addons,meta);
  if(!addon)return [];
  const key=addon.url+'|'+meta.type+':'+meta.id,known=cache.get(key);
  if(known)return known;
  const result=await getJson<{metas?:Meta[]}>(resourceUrl(addon.url,'catalog',meta.type,'similar',{similar:meta.id}),signal);
  const items=(Array.isArray(result.metas)?result.metas:[]).flatMap(raw=>{
    const item=providerMeta(raw,meta.type);
    return item&&item.id!==meta.id?[englishMeta({...item,sourceUrl:addon.url})]:[];
  });
  if(cache.size>=cacheLimit)cache.delete(cache.keys().next().value!);
  cache.set(key,items);
  return items;
}

// The titles played most recently, newest first, that the app has metadata for.
export function recentlyWatched(history:ProgressMap,metas:Meta[],limit:number):Meta[]{
  const known=new Map(metas.map(meta=>[progressKey(meta.type,meta.id),meta]));
  const seen=new Set<string>(),result:Meta[]=[];
  for(const [key,entry] of Object.entries(history).sort(newestFirst)){
    const titleKey=entry.titleKey??key;
    if(seen.has(titleKey))continue;
    seen.add(titleKey);
    const meta=known.get(titleKey);
    if(meta){result.push(meta);if(result.length>=limit)break;}
  }
  return result;
}

// Drops titles already finished or already shown in an earlier row, keeping the order.
export function freshPicks(items:Meta[],history:ProgressMap,exclude:Set<string>,limit=20):Meta[]{
  return items.filter(item=>{
    const key=progressKey(item.type,item.id);
    if(exclude.has(key)||history[key]?.completed)return false;
    exclude.add(key);return true;
  }).slice(0,limit);
}
