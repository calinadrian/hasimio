// Supplement missing Kitsu episode metadata from exact, corroborated TVmaze matches.
// Never invent a weekly schedule, title or still; gaps, hiatuses and split cours are common.
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value ? value : undefined;
const positive = value => Number.isSafeInteger(value) && value > 0;
const key = name => typeof name === 'string' ? name.normalize('NFKC').trim().toLowerCase() : '';
const nameValue = value => typeof value === 'string' && value.trim() && value.length <= 512 ? value.trim() : undefined;
function stillUrl(value) {
  if(typeof value !== 'string') return undefined;
  try {
    const url=new URL(value);
    return url.protocol==='https:'&&url.hostname==='static.tvmaze.com'&&!url.port&&!url.username&&!url.password?url.href:undefined;
  }catch{return undefined;}
}
const cacheByClient = new WeakMap();
const origin = 'https://api.tvmaze.com';
async function schedule(name,premiere,fetchImpl,signal) {
  let cache=cacheByClient.get(fetchImpl);
  if (!cache) { cache=new Map(); cacheByClient.set(fetchImpl,cache); }
  const id=key(name)+'|'+premiere, prior=cache.get(id);
  if (prior && prior.until>Date.now()) return prior.rows;
  const timed=AbortSignal.timeout(3000), bounded=signal?AbortSignal.any([signal,timed]):timed;
  const get=async path=>{
    const response=await fetchImpl(new URL(origin+path),{credentials:'omit',redirect:'error',signal:bounded,headers:{Accept:'application/json'}});
    if(!response.ok) throw new Error('Public schedule unavailable');
    return response.json();
  };
  const found=await get('/search/shows?q='+encodeURIComponent(name));
  const exact=Array.isArray(found)?found.map(x=>x?.show).filter(x=>positive(x?.id)&&x.type==='Animation'&&key(x.name)===key(name)&&day(x.premiered)===premiere):[];
  // A different premiere, a remake with the same name, or two matches is not enough evidence.
  const all=exact.length===1?await get('/shows/'+exact[0].id+'/episodes'):[];
  const rows=Array.isArray(all)?all.filter(e=>positive(e?.number)&&positive(e.season)&&day(e.airdate)).map(e=>({season:e.season,number:e.number,airdate:e.airdate,title:nameValue(e.name),thumbnail:stillUrl(e.image?.original)??stillUrl(e.image?.medium)})):[];
  if(cache.size>=40) cache.delete(cache.keys().next().value);
  cache.set(id,{rows,until:Date.now()+(rows.length?6*3600000:600000)});
  return rows;
}
function fill(videos,attributes,rows) {
  const start=day(attributes.startDate), end=day(attributes.endDate);
  const local=new Set(videos.map(v=>v.episode));
  if(!local.has(1)||local.size!==videos.length||videos.some(v=>!positive(v.episode))) return videos;
  const sameDay=rows.filter(e=>e.airdate===start);
  const firsts=sameDay.filter(e=>e.number===1);
  // A series may premiere several episodes together. Without an unambiguous offset, do not align it.
  const anchor=firsts.length===1?firsts[0]:sameDay.length===1?sameDay[0]:undefined;
  if(!anchor) return videos;
  const matches=new Map();
  for(const ep of rows) {
    if(ep.season!==anchor.season||ep.number<anchor.number||ep.airdate<start||(end&&ep.airdate>end)) continue;
    const n=ep.number-anchor.number+1;
    if(local.has(n)&&matches.has(n)) return videos;
    matches.set(n,ep);
  }
  // Existing episode dates corroborate the alignment. A disagreement (e.g. alternative episode order)
  // invalidates this entire season's fallback, not the dates Kitsu originally supplied.
  if(videos.some(v=>v.released && matches.has(v.episode) && v.released.slice(0,10)!==matches.get(v.episode).airdate)) return videos;
  return videos.map(v=>{
    const row=matches.get(v.episode);
    if(!row) return v;
    let next=v;
    if(!v.released) {
      // The published date is authoritative; do not retain an inferred 'aired' flag.
      const {aired,...known}=v;
      next={...known,released:row.airdate,releaseSource:'tvmaze'};
    }
    if(!nameValue(v.title)&&!nameValue(v.name)&&row.title) next={...next,title:row.title,episodeDetailsSource:'tvmaze'};
    // Images must be explicitly published for the matched aired episode; no generic series artwork,
    // future promotional images, or fabricated thumbnails.
    if(!v.thumbnail&&row.thumbnail&&row.airdate<=new Date().toISOString().slice(0,10)) next={...next,thumbnail:row.thumbnail,episodeDetailsSource:'tvmaze'};
    return next;
  });
}
export async function fillSeasonAirDates(name,firstStart,records,loaded,fetchImpl,signal) {
  const premiere=day(firstStart);
  if(!key(name)||!premiere) return;
  const candidates=records.filter(r=>['TV','ONA'].includes(r.attributes?.subtype)&&['finished','current'].includes(r.attributes.status)&&day(r.attributes.startDate)&&Array.isArray(loaded.get(r.id))&&loaded.get(r.id).some(v=>!v.released||((v.released.slice(0,10)<=new Date().toISOString().slice(0,10))&&(!v.thumbnail||(!nameValue(v.title)&&!nameValue(v.name))))));
  if(!candidates.length) return;
  try {
    const rows=await schedule(name,premiere,fetchImpl,signal);
    for(const r of candidates) loaded.set(r.id,fill(loaded.get(r.id),r.attributes,rows));
  } catch(error) {
    // An optional schedule must never prevent Kitsu's seasons and stable episode IDs from loading.
    if(signal?.aborted) throw error;
  }
}

