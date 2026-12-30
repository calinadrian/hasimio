// Hasimio's own movie and series index, built on this machine from IMDb's public datasets
// (https://datasets.imdbws.com, personal and non-commercial use). TVmaze adds series artwork,
// summaries and episode air dates; Wikidata and English Wikipedia add movie posters and summaries.
// Only data is consumed; no third-party add-on code runs.
import {DatabaseSync} from 'node:sqlite';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {Readable} from 'node:stream';
import {mkdir,rename,rm,stat} from 'node:fs/promises';
import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {removeStaleTemps,CACHE_PRAGMAS,INDEX_BUILD_PRAGMAS,writeCacheBatch} from './paths.mjs';
import {knownEnglishName} from '../shared/english-titles.mjs';
import {romanianSeries,romanianSeriesIds,romanianCatalog} from '../shared/romanian-series.mjs';
import {titleCatalogs,titleCatalogsVersion,titleCategory} from '../shared/title-categories.mjs';

export const datasetBase='https://datasets.imdbws.com';
export const tvmazeApi='https://api.tvmaze.com';
export const wikidataSparql='https://query.wikidata.org/sparql';
export const wikipediaApi='https://en.wikipedia.org/w/api.php';
// Wikimedia asks API clients to identify themselves.
const wikiHeaders={'User-Agent':'Hasimio (https://github.com/calinadrian/hasimio)'};
export const MIN_VOTES=1000;
// New shows and shows from smaller markets rarely reach a thousand ratings, and a series is
// often only reachable through this index, so series need far fewer. Romanian shows need none.
export const MIN_SERIES_VOTES=25;
const NEW_SERIES_VOTES=100;
const NEW_MOVIE_VOTES=2000;
// Raise when the build changes what an index contains, so existing installations rebuild.
const INDEX_VERSION='4';
const PAGE=50;
const MAX_SEARCH_SKIP=10000;
const ONLINE_LOCAL_TIMEOUT_MS=2000;
const ONLINE_EMPTY_TIMEOUT_MS=10000;
const SIMILAR_VOTES=1000;
const DAY_MS=24*60*60*1000;
const REFRESH_MS=7*DAY_MS;
// Popular compares vote counts with an index at least this old (see previousVotes).
const TREND_MIN_MS=3*DAY_MS;
// Titles with fewer votes can climb Popular on a burst of ratings from a small audience (a fan
// campaign, say), so they follow the titles that have them.
const TREND_VOTES=10000;
export const titleIndexManifest={
  id:'org.hasimio.titles',name:'Hasimio Titles',version:titleCatalogsVersion,
  description:'Hasimio’s own movie and series index, built locally from IMDb’s public datasets. Wikipedia adds movie posters; TVmaze adds series artwork and episode air dates.',
  types:['movie','series'],idPrefixes:['tt'],resources:['catalog','meta'],
  catalogs:titleCatalogs,
};
// Category rows (shared/title-categories.mjs) rank this many of their most rated matches.
const CATEGORY_POOL=600;
const hasGenre="instr(','||coalesce(genres,'')||',',','||?||',')>0";
// A stable 0–1 value per title and day, so category rows shuffle a little each day but not while browsing.
function dailyJitter(id,day){let hash=2166136261;const text=id+':'+day;for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,16777619);}return (hash>>>0)/4294967296;}
// Rating counts most, reach second (votes^0.3, so a fan-voted title cannot outrank a widely seen one on
// rating alone), recent releases get a lift, and a ±10% daily jitter keeps the home from feeling static.
export function rankCategory(rows,{year,day}){
  const score=row=>Math.pow(row.rating??0,3)*Math.pow(row.votes,0.3)*(row.start>=year-3?1.3:row.start>=year-8?1.1:1)*(0.9+0.2*dailyJitter(row.id,day));
  return rows.map(row=>({row,score:score(row)})).sort((a,b)=>b.score-a.score||(a.row.id<b.row.id?-1:1)).map(entry=>entry.row);
}
function categoryRows(index,category,now,skip){
  const year=new Date(now).getFullYear(),where=['type=?','start>=?','votes>=?','rating IS NOT NULL'],params=[category.type,year-category.years,category.votes];
  if(category.maxVotes){where.push('votes<=?');params.push(category.maxVotes);}
  if(category.rating){where.push('rating>=?');params.push(category.rating);}
  if(category.genres?.length){where.push(`(${category.genres.map(()=>hasGenre).join(' OR ')})`);params.push(...category.genres);}
  if(category.exclude?.length){where.push(`NOT (${category.exclude.map(()=>hasGenre).join(' OR ')})`);params.push(...category.exclude);}
  const pool=index.prepare(`SELECT * FROM titles WHERE ${where.join(' AND ')} ORDER BY votes DESC,id LIMIT ?`).all(...params,CATEGORY_POOL);
  return rankCategory(pool,{year,day:Math.floor(now/86400000)}).slice(skip,skip+PAGE);
}

export function normalize(value) { return String(value).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim(); }
const field = value => value === '\\N' || value === '' ? undefined : value;
const count = value => { const n=Number(field(value)); return Number.isSafeInteger(n) && n >= 0 ? n : undefined; };
function image(value) {
  if (typeof value !== 'string') return undefined;
  try { const url=new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined; } catch { return undefined; }
}
function date(value) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) ? value : undefined; }
// TVmaze airstamps carry the broadcast time, so countdowns can show hours rather than whole days.
function stamp(value) { return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value) && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : undefined; }
// Posters come only from Wikimedia's upload host, without the tracking parameters the API appends.
function wikiImage(value) {
  const href=image(value);if (!href) return undefined;
  const url=new URL(href);if (url.hostname !== 'upload.wikimedia.org') return undefined;
  url.search='';return url.href;
}
const articleTitle = href => { try { const url=new URL(href); return url.hostname === 'en.wikipedia.org' && url.pathname.startsWith('/wiki/') ? decodeURIComponent(url.pathname.slice(6)).replace(/_/g,' ') : undefined; } catch { return undefined; } };
const plainText = html => typeof html === 'string' ? html.replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,'\'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim() || undefined : undefined;

export async function* datasetRows(name, fetchImpl, signal) {
  const response=await fetchImpl(`${datasetBase}/${name}`,{redirect:'error',signal});
  if (!response.ok || !response.body) throw new Error(`IMDb datasets returned HTTP ${response.status} for ${name}.`);
  const lines=createInterface({input:Readable.fromWeb(response.body).pipe(createGunzip()),crlfDelay:Infinity});
  let header=true;
  for await (const line of lines) { if (header) { header=false; continue; } yield line.split('\t'); }
}
const rows=datasetRows;

// A title is searched by both of its names, for shows IMDb lists under an English title.
// `search` keeps them in one column so indexes from older versions stay readable until they rebuild.
const foldApostrophes=value=>String(value).replace(/['’]/g,'');
const foldAcronyms=value=>String(value).replace(/(?<!\p{L})(\p{L})(?:\.(\p{L}))+\.?(?!\p{L})/gu,match=>match.replace(/\./g,''));
const queryWords=value=>normalize(foldAcronyms(foldApostrophes(value))).split(' ').filter(Boolean).slice(0,12);
const searchText=(...names)=>{
  const variants=[];
  for (const name of names) {
    if (!name) continue;
    variants.push(normalize(name),normalize(foldAcronyms(foldApostrophes(name))));
    if (String(name).includes('&')) {
      const withAnd=String(name).replace(/&/g,' and ');
      variants.push(normalize(withAnd),normalize(foldAcronyms(foldApostrophes(withAnd))));
    }
  }
  return [...new Set(variants.filter(Boolean))].join('|');
};

// The vote counts Popular measures gains against: those of the index being replaced, from any
// version. A rebuild within days of that one (a new index version, say) would see almost no
// gains, so it keeps that index's own comparison instead. Undefined without a usable index.
function previousVotes(file, now) {
  if (!file) return undefined;
  let db;
  try {
    db=new DatabaseSync(file,{readOnly:true});
    const info=key=>Number(db.prepare('SELECT value FROM info WHERE key=?').get(key)?.value);
    const builtAt=info('builtAt'),since=info('trendSince');
    if (!Number.isFinite(builtAt)) return undefined;
    const carry=now-builtAt < TREND_MIN_MS && Number.isFinite(since);
    const votes=new Map();
    for (const row of db.prepare(`SELECT id,${carry ? 'previous' : 'votes'} AS n FROM titles`).all()) if (Number.isSafeInteger(row.n)) votes.set(row.id,row.n);
    return {votes,since:carry ? since : builtAt};
  } catch { return undefined; }
  finally { db?.close(); }
}

// Builds a fresh index into `file`. Movies need MIN_VOTES ratings and series MIN_SERIES_VOTES,
// except listed Romanian series; adult titles are skipped. `previous` is the index this one
// replaces: each title keeps its vote count from there, so Popular can rank what is being
// watched now (votes gained since) rather than what has gathered the most votes over the years.
export async function buildIndex(file, {fetchImpl=fetch,signal,onStep=()=>{},romanian=romanianSeriesIds,previous,now=Date.now}={}) {
  const baseline=previousVotes(previous,now());
  const db=new DatabaseSync(file);
  try {
    db.exec(`${INDEX_BUILD_PRAGMAS}PRAGMA temp_store=MEMORY;BEGIN;
      CREATE TEMP TABLE titles_stage(id TEXT PRIMARY KEY,type TEXT NOT NULL,name TEXT NOT NULL,search TEXT NOT NULL,start INTEGER,end INTEGER,runtime INTEGER,genres TEXT,rating REAL,votes INTEGER NOT NULL,alias TEXT,previous INTEGER);
      CREATE TABLE episodes(id TEXT PRIMARY KEY,parent TEXT NOT NULL,season INTEGER NOT NULL,episode INTEGER NOT NULL,name TEXT,runtime INTEGER) WITHOUT ROWID;
      CREATE TABLE info(key TEXT PRIMARY KEY,value TEXT);`);
    onStep('Downloading ratings');
    const ratings=new Map();
    for await (const [id,rating,votes] of rows('title.ratings.tsv.gz',fetchImpl,signal)) { const n=count(votes); if (n >= MIN_SERIES_VOTES || romanian.has(id)) ratings.set(id,[Number(rating),n]); }
    for (const id of romanian) if (!ratings.has(id)) ratings.set(id,[null,0]);
    onStep('Downloading episode lists');
    const addEpisode=db.prepare('INSERT OR IGNORE INTO episodes(id,parent,season,episode) VALUES(?,?,?,?)');
    for await (const [id,parent,season,episode] of rows('title.episode.tsv.gz',fetchImpl,signal)) {
      const s=count(season),e=count(episode);
      if (ratings.has(parent) && s != null && e != null) addEpisode.run(id,parent,s,e);
    }
    onStep('Downloading titles');
    const addTitle=db.prepare('INSERT OR IGNORE INTO temp.titles_stage VALUES(?,?,?,?,?,?,?,?,?,?,?,?)');
    const nameEpisode=db.prepare('UPDATE episodes SET name=?,runtime=? WHERE id=?');
    for await (const [id,kind,primary,originalTitle,adult,start,end,runtime,genres] of rows('title.basics.tsv.gz',fetchImpl,signal)) {
      if (kind === 'tvEpisode') { nameEpisode.run(field(primary)??null,count(runtime)??null,id); continue; }
      const type=kind === 'movie' ? 'movie' : kind === 'tvSeries' || kind === 'tvMiniSeries' ? 'series' : undefined;
      const rated=ratings.get(id);
      if (!type || !rated || adult === '1' || !field(primary) || (type === 'movie' && rated[1] < MIN_VOTES)) continue;
      // Keep the v4 on-disk order for source matching and existing indexes.
      // titleMeta promotes the primary title for display without a rebuild.
      const original=field(originalTitle),name=romanian.has(id) && original ? original : primary,alias=[primary,original].find(other=>other && other !== name);
      // A title missing from the previous index had too few votes to be listed, or did not exist yet.
      addTitle.run(id,type,name,searchText(name,alias),count(start) ?? null,count(end) ?? null,count(runtime) ?? null,field(genres) ?? null,rated[0],rated[1],alias ?? null,baseline?.votes.get(id) ?? null);
    }
    onStep('Indexing titles');
    // Insert ordered by votes DESC so SQLite rowid matches popularity order and FTS5 prefix queries
    // can stop after reading the first page without scanning or sorting tens of thousands of rows.
    db.exec(`CREATE TABLE titles(id TEXT PRIMARY KEY,type TEXT NOT NULL,name TEXT NOT NULL,search TEXT NOT NULL,start INTEGER,end INTEGER,runtime INTEGER,genres TEXT,rating REAL,votes INTEGER NOT NULL,alias TEXT,previous INTEGER);
      INSERT INTO titles SELECT * FROM temp.titles_stage ORDER BY votes DESC,id;
      DROP TABLE temp.titles_stage;
      DELETE FROM episodes WHERE parent NOT IN (SELECT id FROM titles);
      CREATE VIRTUAL TABLE titles_fts USING fts5(type,exact,words,tokenize='unicode61',detail='column',prefix='1 2 3');
      INSERT INTO titles_fts(rowid,type,exact,words)
        SELECT rowid,type,replace(replace(search,' ',''),'|',' '),replace(search,'|',' ') FROM titles;
      CREATE VIRTUAL TABLE titles_tri USING fts5(compact,tokenize='trigram');
      INSERT INTO titles_tri(rowid,compact)
        SELECT rowid,replace(replace(search,' ',''),'|',' ') FROM titles;
      CREATE TRIGGER titles_ai AFTER INSERT ON titles BEGIN
        INSERT INTO titles_fts(rowid,type,exact,words) VALUES(new.rowid,new.type,replace(replace(new.search,' ',''),'|',' '),replace(new.search,'|',' '));
        INSERT INTO titles_tri(rowid,compact) VALUES(new.rowid,replace(replace(new.search,' ',''),'|',' '));
        DELETE FROM info WHERE key='sortedRowid';
      END;
      CREATE TRIGGER titles_ad AFTER DELETE ON titles BEGIN
        DELETE FROM titles_fts WHERE rowid=old.rowid;
        DELETE FROM titles_tri WHERE rowid=old.rowid;
      END;
      CREATE TRIGGER titles_au AFTER UPDATE OF type,search,votes ON titles BEGIN
        DELETE FROM titles_fts WHERE rowid=old.rowid;
        DELETE FROM titles_tri WHERE rowid=old.rowid;
        INSERT INTO titles_fts(rowid,type,exact,words) VALUES(new.rowid,new.type,replace(replace(new.search,' ',''),'|',' '),replace(new.search,'|',' '));
        INSERT INTO titles_tri(rowid,compact) VALUES(new.rowid,replace(replace(new.search,' ',''),'|',' '));
        DELETE FROM info WHERE key='sortedRowid';
      END;`);
    db.prepare('INSERT INTO info VALUES(?,?),(?,?),(?,?)').run('builtAt',String(now()),'version',INDEX_VERSION,'sortedRowid','1');
    if (baseline) db.prepare('INSERT INTO info VALUES(?,?)').run('trendSince',String(baseline.since));
    db.exec('CREATE INDEX titles_rank ON titles(type,votes);CREATE INDEX episodes_parent ON episodes(parent);COMMIT');
    return db.prepare('SELECT COUNT(*) AS n FROM titles').get().n;
  } finally { db.close(); }
}

export function titleMeta(row, art, localFirst=romanianSeriesIds) {
  const primary=localFirst.has(row.id)&&row.alias?row.alias:row.name;
  const name=art?.englishName||knownEnglishName(primary)||primary;
  const aliases=[...new Set([row.name,row.alias].filter(value=>value&&value!==name))];
  const year=row.start ? String(row.start) : undefined;
  return {id:row.id,type:row.type,name,
    aliases:aliases.length?aliases:undefined,
    releaseInfo:row.type === 'series' && year && row.end !== row.start ? `${year}–${row.end ?? ''}` : year,
    imdbRating:typeof row.rating === 'number' ? row.rating.toFixed(1) : undefined,
    votes:Number.isSafeInteger(row.votes) ? row.votes : undefined,
    genres:row.genres ? row.genres.split(',') : undefined,
    runtime:row.runtime ? `${row.runtime} min` : undefined,
    poster:art?.poster,background:art?.background,description:art?.description};
}
export function tvmazeEpisodes(imdb, episodes) {
  if (!Array.isArray(episodes)) throw new Error('TVmaze returned invalid episodes.');
  return episodes.filter(e => Number.isSafeInteger(e?.season) && e.season > 0 && Number.isSafeInteger(e?.number) && e.number > 0)
    .map(e => ({id:`${imdb}:${e.season}:${e.number}`,season:e.season,episode:e.number,title:typeof e.name === 'string' ? e.name : undefined,released:stamp(e.airstamp) ?? date(e.airdate),thumbnail:image(e.image?.medium ?? e.image?.original),...(typeof e.runtime==='number'&&e.runtime>0?{runtime:e.runtime}:{} )}));
}

const cleanMeta=meta=>Object.fromEntries(Object.entries(meta).filter(([,v])=>v !== undefined));

export function createTitleIndex({dir,fetchImpl=fetch,now=Date.now,romanian=romanianSeries}={}) {
  const localFirst=new Set(romanian.map(show=>show.id));
  const displayMeta=(row,art)=>titleMeta(row,art,localFirst);
  const file=path.join(dir,'titles.db');
  const cleanup=removeStaleTemps(file);
  let db,dbCaps,building,status={state:'idle'},closed=false,retryAfter=0;
  const artPending=new Map(),controller=new AbortController();
  const seriesMetadata=new Map(),seriesPending=new Map(),searchPending=new Map(),searchCache=new Map();
  let artDb;
  // Artwork survives restarts and weekly rebuilds in its own file, so each title is looked up once a month at most.
  function artCache() {
    if (!artDb) { mkdirSync(dir,{recursive:true}); artDb=new DatabaseSync(path.join(dir,'artwork.db')); artDb.exec(CACHE_PRAGMAS+'CREATE TABLE IF NOT EXISTS art(imdb TEXT PRIMARY KEY,value TEXT,expires INTEGER NOT NULL) WITHOUT ROWID; CREATE TABLE IF NOT EXISTS online_series(id TEXT PRIMARY KEY,value TEXT NOT NULL) WITHOUT ROWID'); }
    return artDb;
  }
  // TVmaze allows about 20 requests every 10 seconds per address; stay under it.
  // Keep a 10s sliding window capped at 18, reserving burst slots for interactive searches
  // and title pages while background browsing artwork trickles smoothly without starving them.
  const TVMAZE_WINDOW_MS=10_000,TVMAZE_MAX=18,TVMAZE_LOW_MAX=12,TVMAZE_LOW_GAP_MS=550;
  const queues={high:[],low:[]},tvmazeStamps=[];let lastLowRequest=0,pumpTimer,pumpAt=Infinity;
  function removeQueued(entry) {
    for (const list of [queues.high,queues.low]) {
      const index=list.indexOf(entry);
      if (index >= 0) { list.splice(index,1); return true; }
    }
    return false;
  }
  function pruneTvmaze(at) {
    while (tvmazeStamps.length && at - tvmazeStamps[0] >= TVMAZE_WINDOW_MS) tvmazeStamps.shift();
  }
  function nextTvmazeWait(at) {
    pruneTvmaze(at);
    if (queues.high.length) return tvmazeStamps.length < TVMAZE_MAX ? 0 : Math.max(1,tvmazeStamps[0]+TVMAZE_WINDOW_MS-at);
    if (queues.low.length) {
      const windowWait=tvmazeStamps.length < TVMAZE_LOW_MAX ? 0 : Math.max(1,tvmazeStamps[0]+TVMAZE_WINDOW_MS-at);
      return Math.max(windowWait,Math.max(0,lastLowRequest+TVMAZE_LOW_GAP_MS-at));
    }
    return undefined;
  }
  function pump() {
    const at=Date.now(),wait=nextTvmazeWait(at);
    if (wait === undefined) return;
    const target=at+wait;
    if (pumpTimer && pumpAt <= target) return;
    if (pumpTimer) clearTimeout(pumpTimer);
    pumpAt=target;
    pumpTimer=setTimeout(()=>{
      pumpTimer=undefined;pumpAt=Infinity;
      const firedAt=Date.now();
      pruneTvmaze(firedAt);
      let entry;
      if (queues.high.length && tvmazeStamps.length < TVMAZE_MAX) {
        entry=queues.high.shift();
      } else if (queues.low.length && tvmazeStamps.length < TVMAZE_LOW_MAX && firedAt - lastLowRequest >= TVMAZE_LOW_GAP_MS) {
        entry=queues.low.shift();
        lastLowRequest=firedAt;
      }
      if (entry) {
        tvmazeStamps.push(firedAt);
        entry.resolve();
      }
      pump();
    },wait);
    pumpTimer.unref?.();
  }
  // A ticket waits in its queue; promoting moves a queued background lookup ahead when a title page needs it.
  function promote(ticket) {
    if (!ticket?.entry) return;
    const index=queues.low.indexOf(ticket.entry);
    if (index >= 0) { queues.low.splice(index,1); queues.high.push(ticket.entry); pump(); }
  }
  async function tvmaze(pathname, priority='low', ticket={}, signal, timeoutMs=15000) {
    if (closed) throw new Error('Title index is closed.');
    if (signal?.aborted) throw signal.reason ?? Object.assign(new Error('Aborted'),{name:'AbortError'});
    await new Promise((resolve,reject)=>{
      const onAbort=()=>{
        if (removeQueued(entry)) reject(signal.reason ?? Object.assign(new Error('Aborted'),{name:'AbortError'}));
      };
      const entry={
        resolve:()=>{ signal?.removeEventListener('abort',onAbort); resolve(); },
        reject:error=>{ signal?.removeEventListener('abort',onAbort); reject(error); },
      };
      ticket.entry=entry;
      if (signal) signal.addEventListener('abort',onAbort,{once:true});
      queues[priority].push(entry);
      pump();
    });
    if (closed) throw new Error('Title index is closed.');
    const signals=[controller.signal,AbortSignal.timeout(timeoutMs)];
    if (signal) signals.push(signal);
    const response=await fetchImpl(`${tvmazeApi}${pathname}`,{signal:AbortSignal.any(signals)});
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`TVmaze returned HTTP ${response.status}.`);
    return response.json();
  }
  function seriesArt(imdb, priority='low') {
    const cached=cachedArt(imdb);
    if (cached) return Promise.resolve(cached.value);
    const pending=artPending.get(imdb);
    if (pending) { if (priority === 'high' && pending.ticket) promote(pending.ticket); return pending.promise; }
    const ticket={};
    const promise=tvmaze(`/lookup/shows?imdb=${imdb}`,priority,ticket).then(show=>{
      const value=show && Number.isSafeInteger(show.id) ? {tvmaze:show.id,language:show.language,poster:image(show.image?.original ?? show.image?.medium),description:plainText(show.summary)} : undefined;
      saveArt(imdb,value,7);return value;
    }).finally(()=>artPending.delete(imdb));
    artPending.set(imdb,{promise,ticket});
    return promise;
  }
  function cachedArt(imdb) {
    const cached=artCache().prepare('SELECT value,expires FROM art WHERE imdb=?').get(imdb);
    return cached && cached.expires > now() ? {value:cached.value ? JSON.parse(cached.value) : undefined} : undefined;
  }
  function saveArt(imdb, value, missingDays) {
    if (closed) return;
    const checkedAt=now();
    artCache().prepare(`INSERT INTO art VALUES(?,?,?) ON CONFLICT(imdb) DO UPDATE SET
      value=excluded.value,expires=excluded.expires WHERE art.value IS NOT excluded.value OR art.expires<=?`)
      .run(imdb,value ? JSON.stringify(value) : null,checkedAt+(value ? 30 : missingDays)*DAY_MS,checkedAt);
  }
  // Keep newly discovered shows outside the weekly IMDb database, so they remain
  // available to saved library entries and source lookups after a restart/rebuild.
  function rememberShow(show) {
    const id=show?.externals?.imdb;
    if (closed || !/^tt\d+$/.test(id) || !Number.isSafeInteger(show.id) || typeof show.name !== 'string' || !show.name.trim()) return undefined;
    const row={id,type:'series',name:show.name,start:date(show.premiered)?Number(show.premiered.slice(0,4)):null,
      end:date(show.ended)?Number(show.ended.slice(0,4)):null,runtime:count(show.averageRuntime ?? show.runtime)??null,
      genres:Array.isArray(show.genres)?show.genres.filter(g=>typeof g==='string').join(','):null,rating:null,votes:0};
    artCache().prepare(`INSERT INTO online_series VALUES(?,?) ON CONFLICT(id) DO UPDATE SET
      value=excluded.value WHERE online_series.value IS NOT excluded.value`).run(id,JSON.stringify(row));
    saveArt(id,{tvmaze:show.id,language:show.language,poster:image(show.image?.original ?? show.image?.medium),description:plainText(show.summary)},7);
    return row;
  }
  function searchOnlineSeries(rawQuery) {
    const words=queryWords(rawQuery);
    if (!words.length) return [];
    const joined=words.join('');
    const exact=[],wordStart=[],mid=[];
    for (const entry of artCache().prepare('SELECT value FROM online_series').all()) {
      let row;
      try { row=JSON.parse(entry.value); } catch { continue; }
      if (!row?.id || !row?.name) continue;
      const text=searchText(row.name,row.alias);
      const compact=text.replace(/ /g,'');
      if (!words.every(word=>compact.includes(word))) continue;
      if (`|${compact}|`.includes(`|${joined}|`)) exact.push(row);
      else {
        const spaced=` ${text.replace(/\|/g,' ')}`;
        if (words.every(word=>spaced.includes(` ${word}`))) wordStart.push(row);
        else mid.push(row);
      }
    }
    return [...exact,...wordStart,...mid];
  }
  function searchShows(query, signal) {
    if(signal?.aborted)return Promise.resolve([]);
    const key=normalize(query),cached=searchCache.get(key);
    if(cached && cached.expires>now())return Promise.resolve(cached.rows);
    let entry=searchPending.get(key);
    // Rapid edits can repeat the same query before the cancelled fetch rejects.
    // Its cleanup must not evict a newer request for that query.
    if(!entry || entry.controller.signal.aborted){
      const taskController=new AbortController();
      const promise=tvmaze(`/search/shows?q=${encodeURIComponent(query)}`,'high',{},taskController.signal,ONLINE_EMPTY_TIMEOUT_MS).then(results=>{
        if(taskController.signal.aborted)return [];
        if(!Array.isArray(results))throw new Error('TVmaze returned invalid search results.');
        const rows=!closed&&results.length?writeCacheBatch(artCache(),()=>
          results.map(result=>rememberShow(result?.show)).filter(Boolean)): [];
        searchCache.delete(key);searchCache.set(key,{rows,expires:now()+5*60*1000});
        if(searchCache.size>100)searchCache.delete(searchCache.keys().next().value);
        return rows;
      }).finally(()=>{if(searchPending.get(key)===entry)searchPending.delete(key);});
      promise.catch(()=>{});
      entry={promise,controller:taskController,waiters:0};
      searchPending.set(key,entry);
    }
    entry.waiters++;
    // An unsignalled caller needs the result until the task settles too.
    if(!signal)return entry.promise;
    return new Promise((resolve,reject)=>{
      let settled=false;
      const finish=(fn,value)=>{
        if(settled)return;
        settled=true;
        signal.removeEventListener('abort',onAbort);
        entry.waiters--;
        fn(value);
      };
      const onAbort=()=>{
        if(settled)return;
        settled=true;
        entry.waiters--;
        if(entry.waiters<=0)entry.controller.abort(signal.reason);
        resolve([]);
      };
      signal.addEventListener('abort',onAbort,{once:true});
      entry.promise.then(rows=>finish(resolve,rows),error=>finish(reject,error));
    });
  }
  async function boundedSearch(query, timeoutMs, signal) {
    if (signal?.aborted) return [];
    let timer;
    // Stay below the client's 15-second fetch timeout so slow TVmaze never drops local results.
    try {
      return await Promise.race([
        searchShows(query,signal).catch(()=>[]),
        new Promise(resolve=>{timer=setTimeout(()=>resolve([]),timeoutMs);timer.unref?.();}),
      ]);
    } finally { clearTimeout(timer); }
  }
  async function wiki(url) {
    const response=await fetchImpl(url,{headers:{...wikiHeaders,Accept:'application/json'},signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
    if (!response.ok) throw new Error(`Wikimedia returned HTTP ${response.status}.`);
    return response.json();
  }
  // Two requests per batch of up to 50 movies: Wikidata maps IMDb IDs to English Wikipedia articles,
  // and Wikipedia returns each article's lead image, which for films is normally the release poster.
  async function lookupMovies(ids) {
    const query=`SELECT ?imdb ?article WHERE { VALUES ?imdb { ${ids.map(id=>`"${id}"`).join(' ')} } ?item wdt:P345 ?imdb. ?article schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>. }`;
    const sparql=new URL(wikidataSparql);sparql.searchParams.set('query',query);sparql.searchParams.set('format','json');
    const bindings=(await wiki(sparql)).results?.bindings;
    if (!Array.isArray(bindings)) throw new Error('Wikidata returned an invalid response.');
    const articles=new Map();
    for (const b of bindings) { const title=articleTitle(b?.article?.value); if (title && ids.includes(b?.imdb?.value) && !articles.has(b.imdb.value)) articles.set(b.imdb.value,title); }
    const posters=new Map();
    if (articles.size) {
      const api=new URL(wikipediaApi);
      for (const [key,value] of Object.entries({action:'query',format:'json',formatversion:'2',prop:'pageimages',piprop:'thumbnail',pithumbsize:'500',pilicense:'any',redirects:'1',titles:[...new Set(articles.values())].join('|')})) api.searchParams.set(key,value);
      const result=(await wiki(api)).query ?? {};
      const renamed=new Map([...(result.normalized ?? []),...(result.redirects ?? [])].map(r=>[r.from,r.to]));
      for (const page of result.pages ?? []) if (typeof page?.title === 'string') posters.set(page.title,wikiImage(page.thumbnail?.source));
      for (const [id,title] of articles) { let current=title; for (let i=0;i<3&&renamed.has(current);i++) current=renamed.get(current); articles.set(id,{wiki:current,poster:posters.get(current)}); }
    }
    return new Map(ids.map(id=>[id,articles.get(id)]));
  }
  // Cached, deduplicated movie artwork. Titles without an article are retried after three days, as new films gain pages quickly.
  async function movieArt(ids) {
    const result=new Map(),missing=[];
    for (const id of ids) { const cached=cachedArt(id); if (cached) result.set(id,cached.value); else if (!artPending.has(id)) missing.push(id); }
    if (missing.length) {
      const batch=lookupMovies(missing).then(found=>{
        if(!closed)writeCacheBatch(artCache(),()=>{for(const [id,value] of found)saveArt(id,value,3);});
        return found;
      });
      for (const id of missing) artPending.set(id,{promise:batch.then(found=>found.get(id)).finally(()=>artPending.delete(id))});
    }
    await Promise.all(ids.filter(id=>!result.has(id)).map(id=>artPending.get(id)?.promise.then(value=>result.set(id,value),()=>{})));
    return result;
  }
  async function movieSummary(id, art) {
    if (!art?.wiki || art.description !== undefined) return art;
    const api=new URL(wikipediaApi);
    for (const [key,value] of Object.entries({action:'query',format:'json',formatversion:'2',prop:'extracts',exintro:'1',explaintext:'1',exsentences:'4',redirects:'1',titles:art.wiki})) api.searchParams.set(key,value);
    const extract=(await wiki(api)).query?.pages?.[0]?.extract;
    const updated={...art,description:typeof extract === 'string' && extract.trim() ? extract.trim() : ''};
    saveArt(id,updated,3);return updated;
  }
  function inspectCaps(current) {
    const tables=new Set(current.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('titles_fts','titles_tri')").all().map(r=>r.name));
    const hasFts=tables.has('titles_fts') && tables.has('titles_tri');
    const sortedRowid=hasFts && current.prepare("SELECT value FROM info WHERE key='sortedRowid'").get()?.value === '1';
    return {hasFts,sortedRowid};
  }
  async function open() {
    if (db) return db;
    if (closed) return undefined;
    try {
      await stat(file);
      if (closed) return undefined;
      if (!db) { db=new DatabaseSync(file,{readOnly:true}); dbCaps=inspectCaps(db); }
      return db;
    } catch { return undefined; }
  }
  function refresh() {
    building??=(async()=>{
      const temp=`${file}.${process.pid}.${Date.now()}.tmp`;
      try {
        await cleanup;await mkdir(dir,{recursive:true});
        await buildIndex(temp,{fetchImpl,signal:controller.signal,romanian:new Set(romanian.map(show=>show.id)),previous:file,now,onStep:step=>{status={state:'building',step};}});
        db?.close();db=undefined;dbCaps=undefined;
        await rename(temp,file);
        status={state:'ready'};retryAfter=0;
      } catch (error) {
        status={state:'error',error:error.message};
        retryAfter=now()+5*60*1000;
        await rm(temp,{force:true}).catch(()=>{});
      }
      finally { building=undefined; }
    })();
    return building;
  }
  async function ready() {
    if (closed) throw new Error('Title index is closed.');
    const current=await open();
    if (current) {
      const info=key=>current.prepare('SELECT value FROM info WHERE key=?').get(key)?.value;
      // An outdated index keeps serving while its replacement builds in the background.
      if (now()>=retryAfter && (!(now()-Number(info('builtAt')) < REFRESH_MS) || info('version') !== INDEX_VERSION)) void refresh();
      return current;
    }
    if (now()>=retryAfter) void refresh();
    const error=new Error(status.state === 'error'
      ? `Hasimio could not build its title index: ${status.error}`
      : `Building Hasimio’s title index for the first time (${status.step ?? 'starting'}, about 250 MB of IMDb data). Catalogs appear in a few minutes.`);
    error.status=503;throw error;
  }
  async function withArt(metas, budgetMs, priority) {
    // Artwork that misses the time budget keeps loading in the background for the next visit.
    const lookups=metas.filter(m=>m.type === 'series').map(m=>seriesArt(m.id,priority).then(value=>{m.poster=value?.poster;m.description=value?.description;
      if(value?.englishName&&value.englishName!==m.name){
        m.aliases=[...new Set([m.name,...(m.aliases??[])])].filter(alias=>alias!==value.englishName);
        m.name=value.englishName;
      }}).catch(()=>{}));
    const movies=metas.filter(m=>m.type === 'movie');
    if (movies.length) lookups.push(movieArt(movies.map(m=>m.id)).then(found=>{for (const m of movies) m.poster=found.get(m.id)?.poster;}).catch(()=>{}));
    await Promise.race([Promise.all(lookups),new Promise(resolve=>setTimeout(resolve,budgetMs).unref?.())]);
    return metas.map(cleanMeta);
  }
  function searchLocal(index, caps, type, rawSearch, limit, skip) {
    if (type !== 'movie' && type !== 'series') return [];
    const words=queryWords(rawSearch);
    if (!words.length) return [];
    const joined=words.join('');
    const offset=Math.min(MAX_SEARCH_SKIP,skip);
    if (!caps?.hasFts) {
      // Fallback for older index versions until their background rebuild finishes.
      const clauses=words.map(()=>"instr(replace(search,' ',''),?)>0").join(' AND ');
      const wordStarts=words.map(()=>"instr(' '||replace(search,'|',' '),' '||?)>0").join(' AND ');
      return index.prepare(`SELECT * FROM titles WHERE type=? AND ${clauses} ORDER BY (instr('|'||replace(search,' ','')||'|','|'||?||'|')>0) DESC,(${wordStarts}) DESC,votes DESC LIMIT ? OFFSET ?`).all(type,...words,joined,...words,limit,offset);
    }
    const orderBy=caps.sortedRowid ? 'f.rowid' : 't.votes DESC,t.id';
    const need=offset+limit;
    const seen=new Set(),out=[];
    const collect=list=>{
      for (const row of list) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);out.push(row);
        if (out.length >= need) return true;
      }
      return false;
    };
    // Tier 0: exact title or alias match (most popular first).
    if (collect(index.prepare(`SELECT t.* FROM titles_fts f JOIN titles t ON t.rowid=f.rowid WHERE titles_fts MATCH ? ORDER BY ${orderBy} LIMIT ?`).all(`type:${type} exact:"${joined}"`,need))) {
      return out.slice(offset,offset+limit);
    }
    // Tier 1: titles whose words start with all query words (in any order).
    const wordExpr=`type:${type} ${words.map(word=>`words:"${word}"*`).join(' ')}`;
    if (collect(index.prepare(`SELECT t.* FROM titles_fts f JOIN titles t ON t.rowid=f.rowid WHERE titles_fts MATCH ? ORDER BY ${orderBy} LIMIT ?`).all(wordExpr,need+seen.size))) {
      return out.slice(offset,offset+limit);
    }
    // Tier 2: mid-word and punctuation-collapsed substring matches via trigram index.
    const triWords=words.filter(word=>[...word].length >= 3);
    if (triWords.length) {
      const triExpr=triWords.map(word=>`"${word}"`).join(' ');
      const shortWords=words.filter(word=>[...word].length < 3);
      const shortClause=shortWords.length ? ' AND '+shortWords.map(()=>"instr(replace(t.search,' ',''),?)>0").join(' AND ') : '';
      collect(index.prepare(`SELECT t.* FROM titles_tri f JOIN titles t ON t.rowid=f.rowid WHERE titles_tri MATCH ? AND t.type=?${shortClause} ORDER BY ${orderBy} LIMIT ?`).all(triExpr,type,...shortWords,need+seen.size));
    } else {
      const clauses=words.map(()=>"instr(replace(search,' ',''),?)>0").join(' AND ');
      collect(index.prepare(`SELECT * FROM titles WHERE type=? AND ${clauses} ORDER BY votes DESC,id LIMIT ?`).all(type,...words,need+seen.size));
    }
    return out.slice(offset,offset+limit);
  }
  // Most shared genres first (up to three, as IMDb lists them), then titles from a similar era, then the
  // most watched and best rated. Titles must share at least two genres when the source has two or more.
  function similarRows(index,type,sourceId,skip) {
    if (!/^tt\d+$/.test(sourceId)) throw Object.assign(new Error('Invalid IMDb title ID.'),{status:400});
    const source=index.prepare('SELECT * FROM titles WHERE id=?').get(sourceId);
    const genres=source?.genres ? source.genres.split(',').slice(0,3) : [];
    if (!genres.length) return [];
    const overlap=genres.map(()=>"(instr(','||coalesce(genres,'')||',',','||?||',')>0)").join('+');
    return index.prepare(`SELECT * FROM titles WHERE type=? AND id<>? AND votes>=? AND (${overlap})>=? ORDER BY (${overlap}) DESC,(abs(coalesce(start,0)-?)<=12) DESC,votes*coalesce(rating,5) DESC LIMIT ? OFFSET ?`)
      .all(type,source.id,SIMILAR_VOTES,...genres,Math.min(2,genres.length),...genres,source.start??0,PAGE,skip);
  }
  async function catalog(type, id, extras={}, signal) {
    const skip=Math.max(0,Math.floor(Number(extras.skip)||0));
    const rawSearch=String(extras.search ?? '').trim().slice(0,200);
    const query=normalize(rawSearch);
    let index;
    try{index=await ready();}catch(error){
      if (type==='series' && query && skip===0) {
        const savedOnline=searchOnlineSeries(rawSearch);
        const live=await boundedSearch(rawSearch,savedOnline.length ? ONLINE_LOCAL_TIMEOUT_MS : ONLINE_EMPTY_TIMEOUT_MS,signal);
        const merged=[],seen=new Set();
        for (const row of [...savedOnline,...live]) {
          if (seen.has(row.id)) continue;
          seen.add(row.id);
          merged.push(cleanMeta(displayMeta(row,cachedArt(row.id)?.value)));
        }
        if (merged.length) return {metas:merged,hasMore:false};
      }
      throw error;
    }
    if (query) {
      const found=searchLocal(index,dbCaps,type,rawSearch,PAGE,skip);
      const savedOnline=type==='series' && skip===0 ? searchOnlineSeries(rawSearch) : [];
      const shouldSearchOnline=type==='series' && skip===0 && (query.length >= 2 || (!found.length && !savedOnline.length));
      // Search returns cached artwork immediately instead of queuing 50 TVmaze/Wikipedia lookups per
      // keystroke (which previously saturated the TVmaze queue and timed out series searches).
      // The client falls back to Metahub posters immediately, and TVmaze search supplies art for its hits.
      const live=shouldSearchOnline
        ? await boundedSearch(rawSearch,found.length || savedOnline.length ? ONLINE_LOCAL_TIMEOUT_MS : ONLINE_EMPTY_TIMEOUT_MS,signal)
        : [];
      const metas=found.map(row=>cleanMeta(displayMeta(row,cachedArt(row.id)?.value)));
      const seen=new Set(metas.map(meta=>meta.id));
      for (const row of [...savedOnline,...live]) {
        if (seen.has(row.id)) continue;
        seen.add(row.id);
        metas.push(cleanMeta(displayMeta(row,cachedArt(row.id)?.value)));
      }
      return {metas,hasMore:found.length === PAGE,nextSkip:skip+found.length};
    }
    let found;
    // Recent titles that gained the most votes since the previous index, so the list (and the Top 10
    // built from it) follows what people watch now. A first index has nothing to compare with yet,
    // and lists the most rated.
    if (id === 'popular') {
      const trending=index.prepare("SELECT 1 FROM info WHERE key='trendSince'").get();
      found=index.prepare(`SELECT * FROM titles WHERE type=? AND start>=? ORDER BY ${trending ? `votes>=${TREND_VOTES} DESC,votes-coalesce(previous,0) DESC,` : ''}votes DESC,id LIMIT ? OFFSET ?`).all(type,new Date(now()).getFullYear()-2,PAGE,skip);
    }
    // IMDb only gives a start year, so this year's shows come first, most rated first.
    // Movies need more ratings than series to count as a release people are watching.
    else if (id === 'new') { const year=new Date(now()).getFullYear(); found=index.prepare('SELECT * FROM titles WHERE type=? AND start BETWEEN ? AND ? AND votes>=? ORDER BY start DESC,votes DESC LIMIT ? OFFSET ?').all(type,year-1,year,type === 'movie' ? NEW_MOVIE_VOTES : NEW_SERIES_VOTES,PAGE,skip); }
    else if (id === 'romanian') found=index.prepare('SELECT * FROM titles WHERE type=? AND id IN (SELECT value FROM json_each(?)) ORDER BY votes DESC,start DESC LIMIT ? OFFSET ?').all(type,JSON.stringify(romanian.map(show=>show.id)),PAGE,skip);
    else if (id === 'top-rated') found=index.prepare('SELECT * FROM titles WHERE type=? AND votes>=25000 ORDER BY rating DESC,votes DESC LIMIT ? OFFSET ?').all(type,PAGE,skip);
    else if (id === 'similar') found=similarRows(index,type,String(extras.similar??''),skip);
    else if (titleCategory(type,id)) found=categoryRows(index,titleCategory(type,id),now(),skip);
    else throw Object.assign(new Error('Unknown Hasimio catalog.'),{status:404});
    const metas=await withArt(found.map(row=>displayMeta(row)),3000,'low');
    return {metas,hasMore:found.length === PAGE,nextSkip:skip+found.length};
  }
  async function title(id) {
    if (!/^tt\d+$/.test(id)) throw Object.assign(new Error('Invalid IMDb title ID.'),{status:400});
    const saved=()=>{const value=artCache().prepare('SELECT value FROM online_series WHERE id=?').get(id)?.value;return value?JSON.parse(value):undefined;};
    let row;
    try{row=(await ready()).prepare('SELECT * FROM titles WHERE id=?').get(id);}catch(error){row=saved();if(!row)throw error;}
    row??=saved();
    if (!row) throw Object.assign(new Error('This title is not in Hasimio’s index.'),{status:404});
    return row;
  }
  async function meta(type, id) {
    const row=await title(id);
    if (row.type !== type) throw Object.assign(new Error('This title is not in Hasimio’s index.'),{status:404});
    if (type === 'movie') {
      let art=await movieArt([id]).then(found=>found.get(id)).catch(()=>undefined);
      art=await movieSummary(id,art).catch(()=>art);
      return {meta:titleMeta(row,art && {...art,description:art.description || undefined})};
    }
    const cached=seriesMetadata.get(id);
    if(cached&&cached.expires>now())return cached.value;
    const fallback=(await open())?.prepare('SELECT * FROM episodes WHERE parent=? ORDER BY season,episode').all(id).map(e=>({id:`${id}:${e.season}:${e.episode}`,season:e.season,episode:e.episode,title:e.name ?? undefined,...(e.runtime>0?{runtime:e.runtime}:{})}))??[];
    let pending=seriesPending.get(id);
    if(!pending){
      pending=(async()=>{
        const info=await seriesArt(id,'high');
        // Only ask for alternate names on a detail lookup, never for a shelf
        // full of shows. The request shares the artwork cache and rate limit.
        const translated=info?.language&&info.language!=='English'&&info.englishName===undefined
          ?tvmaze('/shows/'+info.tvmaze+'/akas','high').then(akas=>{
            if(!Array.isArray(akas))return;
            const name=['US','GB','CA','AU'].map(code=>akas.find(aka=>aka?.country?.code===code&&typeof aka.name==='string'&&aka.name.trim())?.name).find(Boolean);
            info.englishName=name?.trim()||null;
            saveArt(id,info,7);
          }).catch(()=>{}):undefined;
        const episodes=info?tvmazeEpisodes(id,await tvmaze(`/shows/${info.tvmaze}/episodes`,'high')):[];
        await translated;
        const value={meta:{...displayMeta(row,info),videos:episodes.length?episodes:fallback}};
        seriesMetadata.delete(id);seriesMetadata.set(id,{value,expires:now()+60*60*1000});
        if(seriesMetadata.size>100)seriesMetadata.delete(seriesMetadata.keys().next().value);
        return value;
      })().catch(()=>({meta:{...displayMeta(row,cachedArt(id)?.value),videos:fallback,metadataPartial:true}})).finally(()=>seriesPending.delete(id));
      seriesPending.set(id,pending);
    }
    // Episode IDs are already in IMDb. Slow optional enrichment must not block
    // selecting an episode and starting source searches; keep enriching for the next refresh.
    if(!fallback.length)return pending;
    let timer;
    try{return await Promise.race([pending,new Promise(resolve=>{timer=setTimeout(()=>resolve({meta:{...displayMeta(row,cachedArt(id)?.value),videos:fallback,metadataPartial:true}}),1200);})]);}
    finally{clearTimeout(timer);}
  }
  async function close() { closed=true; controller.abort(); if (pumpTimer) { clearTimeout(pumpTimer); pumpTimer=undefined; pumpAt=Infinity; } await building?.catch(()=>{});
    // Release queued lookups at once; their requests fail immediately instead of waiting their turn.
    const closedError=new Error('Title index is closed.');
    for (const entry of [...queues.high.splice(0),...queues.low.splice(0)]) entry.reject(closedError);
    for (const entry of searchPending.values()) entry.controller.abort();
    await Promise.allSettled([...artPending.values()].map(pending=>pending.promise).concat([...seriesPending.values()],[...searchPending.values()].map(entry=>entry.promise))); db?.close(); db=undefined; dbCaps=undefined; artDb?.close(); artDb=undefined; }
  return {catalog,meta,title,peopleRows:async()=> (await ready()).prepare('SELECT * FROM titles').all(),status:()=>status,refresh,close};
}
