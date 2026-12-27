import {englishMeta,matchesTitle} from './english-meta';
import {currentProfile,requestProfilePicker,profileStorage} from './profile-storage';
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {version as appVersion} from '../package.json';

import { Compass, Library, CalendarDays, Puzzle, Search, Play, Plus, ChevronRight, X, ArrowUp, ArrowUpRight, Film, RefreshCw, ExternalLink, Trash2, LoaderCircle, Download, Upload, MonitorSmartphone, BarChart3, Trophy, Tv, Settings as SettingsIcon } from 'lucide-react';
import { type Meta, type Addon, demo, openFilms, getJson, manifestUrl, validateManifest, supports, safeHttp, datedVideos, episodeLabel, releasedEpisodes } from './media';
import {groupAnimeSeries, mergeImdbAnime, sameTitle, updateTitle} from './anime-series';
import {cachedHomeRows,cachedRow,mergeRows,storeHomeRows} from './home-cache';
import {removeBundledTitle, topResults, defaultAddons, migrateAnimeSource, addDefaultCatalogs, updatePlaybackAddon, type CatalogRow, catalogSelection, loadCatalog, loadMetadata, completeMetadata, refreshInBatches, needsMetadata, titles, replaceCinemeta, sourceMigrations} from './catalogs';
import {featuredCandidates,popularRow,useFeatured} from './featured';
import {discoverLayout,genreAffinity,REPEAT_WINDOW,SECTION_TITLES,withoutRepeats,type DiscoverRow} from './discover-layout';
import {ProfileMenu,TopNavigation} from './TopNavigation';
import {ActorSearch,ActorTitles,type Person} from './People';
import {cachedProgressTitles,storeProgressTitles,progressTitleSeeds,unknownTitleName} from './progress-titles';
import {usePlayerSettings} from './use-player-settings';
import DesktopTitleBar from './DesktopTitleBar';
import {runtimeSeconds} from './watch-time';
import { EnginePanel, useEngine } from './EngineStatus';
import { UpdateBanner, UpdatePanel, useUpdates } from './DesktopUpdates';
import { exportLibrary, mergeLibrary, mergeTitleList, parseLibrary } from './library-transfer';
import { achievementTitleMetas, newlyUnlockedAchievements } from './achievement-series';
import './styles.css';
// Secondary tabs load on first use so startup parses far less JavaScript.
const Calendar = React.lazy(() => import('./Calendar'));
const Progress = React.lazy(() => import('./Progress'));
const Achievements = React.lazy(() => import('./Achievements'));
const LiveTV = React.lazy(() => import('./LiveTV'));
const Settings = React.lazy(() => import('./Settings'));
const SyncDevices = React.lazy(() => import('./SyncDevices'));
import './shell.css';
import {indexHistory,canonicalHistory,upgradeCreditsBookmarks,progressKey,subscribeProgress,progressSnapshot,playbackHistory,titleProgress,isFinishedProgress,continueWatching,continueHidden,hideFromContinue,saveContinueHidden,savedProgress,setWatched,restoreProgress,episodeOrder,type WatchTarget} from './playback-progress';
import Poster,{WideCard} from './Poster';
import Hero from './Hero';
import SearchKeyboard from './webos/SearchKeyboard';
import MediaShelf from './MediaShelf';
import ProgressiveList from './ProgressiveList';
import {freshPicks,recentlyWatched,similarSource,similarTitles} from './recommendations';
import CardSizeControl from './CardSizeControl';
import {useCardSize} from './card-size';
import {deviceSync,useDeviceSync} from './device-sync';
import {isWebOS} from './webos/platform';
import {isAndroid,isAndroidArm32} from './android/platform';
import TVStoragePanel from './webos/StoragePanel';
import MobileNavigation from './android/MobileNavigation';
import DetailDialog, {type BrowseRowState, type DetailDialogHandle} from './DetailDialog';
import ToastHost, {notify} from './Toast';
import './android/mobile.css';
import './home.css';
import './appearance.css';
import './custom-appearance.css';
import './ui-page-consistency.css';
import './panel-corners.css';
import {ink} from './custom-colors';

function read<T,>(key: string, fallback: T): T { try { const data = JSON.parse(profileStorage.getItem(key) ?? 'null'); return Array.isArray(data) ? data as T : fallback; } catch { return fallback; } }
function useSaved<T,>(key: string, initial: T) { const [value, set] = useState<T>(() => read(key, initial)); useEffect(() => { try { const text=JSON.stringify(value);if(profileStorage.getItem(key)!==text){profileStorage.setItem(key,text);window.dispatchEvent(new Event('hasimio:local-data'));} } catch { /* UI continues when storage is full or blocked. */ } }, [value,key]); useEffect(()=>{const update=()=>set(previous=>{const next=read(key,initial);return JSON.stringify(next)===JSON.stringify(previous)?previous:next;});window.addEventListener('hasimio:remote-data',update);return()=>window.removeEventListener('hasimio:remote-data',update);},[key]); return [value,set] as const; }
function mediaLabel(meta:Meta) { return meta.category === 'anime' || meta.type === 'anime' ? 'Anime' : meta.type === 'series' ? 'Series' : 'Movie'; }
function titleKeySet(list:Meta[]) {
  const keys = new Set<string>();
  for (const m of list) {
    keys.add(`${m.type}:${m.id}`);
    for (const id of m.seasonIds ?? []) keys.add(`${m.type}:${id}`);
    for (const id of m.imdbIds ?? []) keys.add(`${m.type}:${id}`);
  }
  return keys;
}
function hasTitleKey(keys:Set<string>, meta:Meta) {
  return keys.has(`${meta.type}:${meta.id}`) || !!meta.seasonIds?.some(id => keys.has(`${meta.type}:${id}`)) || !!meta.imdbIds?.some(id => keys.has(`${meta.type}:${id}`));
}
// Computers get a top bar; the TV keeps its rail, Android its own navigation.
const topNavigation = !isWebOS && !isAndroid;
/** Past this scroll position the top bar turns solid over the billboard. */
const SOLID_TOPBAR_AT = 40;
export default function App() {
  const preferences=usePlayerSettings();
  React.useLayoutEffect(()=>{
    document.documentElement.dataset.panelCorners=preferences.panelCorners;
    return ()=>{delete document.documentElement.dataset.panelCorners;};
  },[preferences.panelCorners]);
  React.useLayoutEffect(()=>{
    document.documentElement.dataset.appearance=isWebOS?'oled':preferences.appearance;
    return ()=>{delete document.documentElement.dataset.appearance;};
  },[preferences.appearance]);
  React.useLayoutEffect(()=>{
    const root=document.documentElement;
    const set=(role:'selection'|'hover',value?:string)=>{
      const flag=role==='selection'?'data-custom-selection':'data-custom-hover',token=role==='selection'?'--user-select':'--user-hover';
      if(value){root.setAttribute(flag,'true');root.style.setProperty(token,value);root.style.setProperty(token+'-ink',ink(value));}
      else{root.removeAttribute(flag);root.style.removeProperty(token);root.style.removeProperty(token+'-ink');}
    };
    set('selection',preferences.customColors?.selection);set('hover',preferences.customColors?.hover);
    return ()=>{set('selection');set('hover');};
  },[preferences.customColors?.selection,preferences.customColors?.hover]);
  const progressVersion=useSyncExternalStore(subscribeProgress,progressSnapshot);
  const storedHistory=useMemo(()=>playbackHistory(progressVersion),[progressVersion]);
  useEffect(()=>{upgradeCreditsBookmarks();deviceSync.start();},[]);
  const cardSize=useCardSize();
  useEffect(()=>{if(!isWebOS)return;const frame=requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('nav button.active')?.focus({preventScroll:true}));return()=>cancelAnimationFrame(frame);},[]);
  const detailRef=useRef<DetailDialogHandle>(null);
  const [actor,setActor]=useState<Person>();
  const openActor=useCallback((person:Person)=>{detailRef.current?.close();setActor(person);setCollectionKey(undefined);setPage('Actor');setQuery('');window.scrollTo({top:0,behavior:'instant'});},[]);
  const [collectionKey,setCollectionKey]=useState<string>();
  const collectionScroll=useRef(0);
  const [hiddenContinue,setHiddenContinue]=useState(continueHidden);
  useEffect(()=>{const update=()=>setHiddenContinue(continueHidden());window.addEventListener('hasimio:remote-data',update);return()=>window.removeEventListener('hasimio:remote-data',update);},[]);
  const [becauseResults,setBecauseResults]=useState<{source:Meta;items:Meta[]}[]>([]);
  const morePending=useRef(new Set<string>());
  const [progressQuery,setProgressQuery]=useState('');
  const [achievementsQuery,setAchievementsQuery]=useState('');
  const [librarySort,setLibrarySort]=useState<'added'|'watched'|'name'|'year'>('added');
  const [libraryStatus,setLibraryStatus]=useState<'all'|'watching'|'unstarted'|'finished'>('all');
  const [page,setPage] = useState(()=>location.hash.startsWith('#sync-link=')||/^\/connect(?:\.html)?\/?$/.test(location.pathname)?'Sync devices':'Discover'); const [query,setQuery] = useState(''); const [filter,setFilter] = useState('All'); const [genre,setGenre] = useState('All genres');
  const [savedAddons,setAddons] = useSaved<Addon[]>('hasimio:addons', defaultAddons);
  const addons = useMemo(()=>migrateAnimeSource(savedAddons),[savedAddons]);
  const [storedLibrary,setLibrary] = useSaved<Meta[]>('hasimio:library', []);
  const library=useMemo(()=>storedLibrary.map(englishMeta),[storedLibrary]);
  // Merge any titles saved to the separate Watch later key in 0.1.117 into the unified list so nothing is lost.
  useEffect(() => {
    const migrate = () => {
      const legacy = read<Meta[]>('hasimio:watch-later', []);
      if (!legacy.length) return;
      setLibrary(previous => {
        const added = legacy.filter(item => item && typeof item.id === 'string' && typeof item.type === 'string' && typeof item.name === 'string' && !previous.some(existing => sameTitle(existing, item)));
        return added.length ? [...previous, ...added] : previous;
      });
      try { profileStorage.removeItem('hasimio:watch-later'); } catch { /* Storage blocked; read remains harmless. */ }
    };
    migrate();
    window.addEventListener('hasimio:remote-data', migrate);
    return () => window.removeEventListener('hasimio:remote-data', migrate);
  },[setLibrary]);
  useEffect(() => {setAddons(previous => updatePlaybackAddon(migrateAnimeSource(previous)));},[setAddons]);
  const [catalogs,setCatalogs] = useState<CatalogRow[]>(()=>cachedHomeRows(addons)); const [loading,setLoading] = useState(false); const [settledQuery,setSettledQuery] = useState(''); const [catalogError,setCatalogError] = useState(''); const [refresh,setRefresh] = useState(0); const [catalogsStale,setCatalogsStale] = useState(false);
  const [calendarLoading,setCalendarLoading] = useState(false); const [calendarRefresh,setCalendarRefresh] = useState(0); const [clockTick,setClockTick] = useState(0);
  const progressRefreshApplied=useRef(0);
  const [progressMetadata,setProgressMetadata]=useState<Meta[]>(cachedProgressTitles);const history=useMemo(()=>canonicalHistory(storedHistory,[...progressMetadata,...library]),[storedHistory,progressMetadata,library]);const [progressLoading,setProgressLoading]=useState(false);const [progressRefresh,setProgressRefresh]=useState(0);
  // TV: OK on the search bar opens Hasimio's own keyboard (webos/SearchKeyboard.tsx).
  const [tvKeyboard,setTvKeyboard]=useState(false);
  const [installUrl,setInstallUrl] = useState(''); const [installing,setInstalling] = useState(false); const [installError,setInstallError] = useState('');
  const openTitle=useCallback((meta:Meta,videoId?:string,play=false)=>{detailRef.current?.open(meta,{videoId,play,rowKey:undefined});},[]);
  const removeFromContinue=useCallback((meta:Meta)=>{
    const previous=continueHidden();
    setHiddenContinue(hideFromContinue(history,progressKey(meta.type,meta.id)));
    notify(`Removed ${meta.name} from Continue watching`,()=>setHiddenContinue(saveContinueHidden(previous)));
  },[history]);
  const sync = useDeviceSync(); const syncLabel = sync.state === 'off' ? 'Saved on this device' : sync.state === 'syncing' || (sync.state === 'ready'&&sync.pending) ? 'Syncing…' : sync.state === 'offline' ? 'Sync offline' : sync.state === 'revoked' ? 'Sync disconnected' : `Synced · ${sync.devices.length} device${sync.devices.length === 1 ? '' : 's'}`;
  const engine = useEngine(); const update = useUpdates(); const importInput = useRef<HTMLInputElement>(null);
  const catalogRequest = useRef(0); const catalogSearching = useRef(false); const staleRows = useRef(false); const engineDown = useRef(false);
  // Catalogs that failed while the local engine was still starting load by themselves once it answers.
  useEffect(() => { if (engine.state === 'missing' || engine.state === 'outdated') engineDown.current = true; else if (engine.state === 'ready' && engineDown.current) { engineDown.current = false; setRefresh(n => n+1); } },[engine.state]);
  // Earlier versions saved a bundled Insula Iubirii entry into every library; take it back out once.
  useEffect(() => {try {if(profileStorage.getItem('hasimio:manual-insula-iubirii-v1') === 'done'){setLibrary(removeBundledTitle);profileStorage.setItem('hasimio:manual-insula-iubirii-v1','removed');}}catch{/* Storage is blocked; nothing was added either. */}},[setLibrary]);
  useEffect(() => {for (const [flag,apply] of sourceMigrations) {try {if(profileStorage.getItem(flag) !== 'done'){setAddons(apply);profileStorage.setItem(flag,'done');}}catch{/* New sessions still receive the default sources. */}}},[setAddons]);
  const pageScroll = useRef<Record<string,number>>({});
  const visibleCounts=useRef<Record<string,number>>({});
  const [navigating,startNavigation]=React.useTransition();
  // Only Discover changes the remote request. Library filtering stays local.
  const catalogQuery=page==='Library'?'':query;
  const catalogFilter=page==='Library'?'All':filter;
  const historyIndex=useMemo(()=>indexHistory(history),[history]);
  useEffect(() => {
    const savedY = pageScroll.current[page] ?? 0;
    const frame = requestAnimationFrame(() => window.scrollTo({top:savedY,behavior:'instant'}));
    return () => cancelAnimationFrame(frame);
  },[page]);
  const searchPage = page === 'Discover' || page === 'Library' || page === 'Progress' || page === 'Achievements';
  useEffect(() => {if (!searchPage) setTvKeyboard(false);},[searchPage]);
  useEffect(() => {
    if (!isWebOS) return;
    const show = () => {setTvKeyboard(true);window.scrollTo(0,0);requestAnimationFrame(()=>(document.querySelector<HTMLElement>('.tv-keyboard [data-last]') ?? document.querySelector<HTMLElement>('.tv-keyboard .tv-key'))?.focus());};
    document.addEventListener('hasimio:search-keyboard',show);return () => document.removeEventListener('hasimio:search-keyboard',show);
  },[]);
  const libraryKeys = useMemo(()=>library.map(m => `${m.type}:${m.id}`).sort().join('|'),[library]);
  useEffect(() => { try { if (profileStorage.getItem('hasimio:default-catalogs-v1') !== 'done') { setAddons(previous => addDefaultCatalogs(previous)); profileStorage.setItem('hasimio:default-catalogs-v1','done'); } } catch { /* Defaults are still supplied on a new session when storage is blocked. */ } },[setAddons]);
  useEffect(() => { const update = () => { if (document.visibilityState === 'visible') setClockTick(n => n+1); }; const interval = setInterval(update,15*60*1000); document.addEventListener('visibilitychange',update); return () => {clearInterval(interval);document.removeEventListener('visibilitychange',update);}; },[]);
  useEffect(() => {
    const controller = new AbortController(); let live = true;
    const queue = library.filter(meta => calendarRefresh > (meta.metadataFetchedAt ?? 0) || needsMetadata(meta) || (meta.metadataError && addons.some(a => supports(a,'meta',meta.type,meta.id))));
    setCalendarLoading(queue.length > 0);
    // Bound concurrency so restoring a large library does not flood metadata providers.
    void refreshInBatches(queue,addons,controller.signal,batch=>{
      setLibrary(previous=>batch.reduce((items,[updated,meta])=>{
        if(!items.some(m=>sameTitle(m,meta)||sameTitle(m,updated)))return items;
        return updateTitle(items.map(m=>m.id===meta.id&&m.type===meta.type?updated:m),updated);
      },previous));
    }).then(()=>{if(live)setCalendarLoading(false);});
    return () => {live=false;controller.abort();};
    // Metadata writes do not restart synchronization; changes to membership do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[libraryKeys,addons,calendarRefresh,clockTick]);
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === '/' && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLSelectElement) && !detailRef.current?.isOpen()) { event.preventDefault(); document.querySelector<HTMLInputElement>('.search input')?.focus(); } }; document.addEventListener('keydown',onKey); return () => document.removeEventListener('keydown',onKey); },[]);
  useEffect(() => {
    const query=catalogQuery,filter=catalogFilter;
    const controller = new AbortController(); let live = true; catalogRequest.current++; setLoading(true); setCatalogError('');
    // Rows stay on screen while the same view reloads (typing, filters, refresh); moving between browsing and search starts clean.
    const searching = Boolean(query.trim()); if (searching !== catalogSearching.current) { catalogSearching.current = searching; setCatalogs([]); }
    // Until the first new row lands, the rows on screen belong to the previous request and must not load further pages.
    const fresh: CatalogRow[] = []; staleRows.current = true; setCatalogsStale(true);
    const current = () => { if (staleRows.current) { staleRows.current = false; setCatalogsStale(false); } };
    const selection = catalogSelection(addons,query.trim(),filter);
    const order = (row:CatalogRow) => selection.findIndex(s => s.addon.url === row.addon.url && s.catalog.id === row.catalog.id && s.catalog.type === row.catalog.type);
    // Browsing keeps each shelf on screen until its catalog answers (home-cache.ts), so rows neither vanish nor jump.
    const keys = selection.map(({addon,catalog}) => `${addon.manifest.id}:${catalog.type}:${catalog.id}`); const answered = new Map<string,CatalogRow>(); const placed = new Set<string>(); let store: ReturnType<typeof setTimeout> | undefined; let flush: ReturnType<typeof setTimeout> | undefined;
    const commitRows = () => {
      flush = undefined;
      if (!live) return;
      current();
      if (searching) setCatalogs([...fresh].sort((a,b) => order(a)-order(b)));
      else {
        const before = new Set(placed);
        for (const key of answered.keys()) placed.add(key);
        setCatalogs(previous => mergeRows(keys,answered,previous,before,false));
      }
    };
    const scheduleFlush = () => { if (!flush) flush = setTimeout(commitRows, searching ? 40 : 80); };
    const timer = setTimeout(async () => { const results = await Promise.allSettled(selection.map(async ({addon,catalog}) => {
      const row = await loadCatalog(addon,catalog,query.trim(),0,controller.signal);
      if (live) { fresh.push(row); if (!searching) answered.set(row.key,row); scheduleFlush(); }
    })); if (!live) return; if (flush) { clearTimeout(flush); flush = undefined; } current();
      // Nothing answered (offline, or the TV service still starting): keep last visit's rows rather than an empty home.
      if (!fresh.length) setCatalogs(previous => searching ? [] : previous.filter(cachedRow));
      else if (searching) setCatalogs([...fresh].sort((a,b) => order(a)-order(b)));
      else { const shown = new Set(placed); setCatalogs(previous => mergeRows(keys,answered,previous,shown,true));
        // Saved a moment later, so writing the copy never competes with the first frames of a fresh home.
        if (filter === 'All') store = setTimeout(() => storeHomeRows(keys.flatMap(key => answered.get(key) ?? [])),2000); } const reasons = results.flatMap(r => r.status === 'rejected' && r.reason instanceof Error ? [r.reason.message] : []); const failures = results.filter(r => r.status === 'rejected').length;
      // Hasimio Titles explains a first-time index build; say so and check again shortly instead of asking for a manual refresh.
      const building = reasons.find(reason => reason.startsWith('Building Hasimio’s title index'));
      if (building) { setCatalogError(building); retry = setTimeout(() => setRefresh(n => n+1),15000); }
      // One unreachable source is not worth a warning while others still show titles.
      else if (failures && failures === results.length) setCatalogError(`Catalogs could not load. ${[...new Set(reasons)].slice(0,2).join(' ')} Try refreshing.`.replace(/\s+/g,' '));
      setLoading(false); setSettledQuery(query.trim()); },searching ? 180 : 0);
    let retry: ReturnType<typeof setTimeout> | undefined;
    return () => { live = false; controller.abort(); clearTimeout(timer); clearTimeout(flush); clearTimeout(retry); clearTimeout(store); };
  },[addons,catalogQuery,catalogFilter,refresh]);

  function changeSearch(value:string) {setCollectionKey(undefined);if(page==='Progress'){setProgressQuery(value);return;}if(page==='Achievements'){setAchievementsQuery(value);return;}setQuery(value);if(page==='Library')return;if(value.trim()){setPage('Discover');if(!query.trim() || page !== 'Discover'){setFilter('All');setGenre('All genres');}}}
  // TV search keyboard: Back leaves it for the results, or the menu when nothing was typed.
  function closeKeyboard() {setTvKeyboard(false);requestAnimationFrame(()=>{const typed=page==='Progress'?progressQuery:page==='Achievements'?achievementsQuery:query;(typed.trim()?document.querySelector<HTMLElement>('.page-content .poster-card')??document.querySelector<HTMLElement>('.page-content button'):document.querySelector<HTMLElement>('nav button.active'))?.focus();});}
  const toggleSave=useCallback((meta:Meta) => {
    setLibrary(previous => {
      const index = previous.findIndex(m => sameTitle(m,meta));
      if (index < 0) { notify(`${meta.name} added to Watch later`); return [...previous,meta]; }
      const removed = previous[index];
      notify(`${meta.name} removed from Watch later`,() => setLibrary(current => current.some(m => m.id === removed.id && m.type === removed.type) ? current : [...current.slice(0,index),removed,...current.slice(index)]));
      return previous.filter(m => !sameTitle(m,meta));
    });
  },[setLibrary]);
  const updateSavedMetadata=useCallback((original:Meta,updated:Meta) => {
    setLibrary(previous => previous.some(m => sameTitle(m,original) || sameTitle(m,updated))
      ? updateTitle(previous.map(m => m.id === original.id && m.type === original.type ? updated : m),updated)
      : previous);
  },[setLibrary]);
  const rememberProgressMetadata=useCallback((meta:Meta) => {
    if (!meta.videos?.length || meta.metadataPartial) return;
    setProgressMetadata(previous => {
      const existing = previous.find(item => sameTitle(item,meta));
      if (existing && existing.id === meta.id && existing.metadataFetchedAt === meta.metadataFetchedAt && (existing.videos?.length ?? 0) === meta.videos!.length) return previous;
      return [...previous.filter(item => !sameTitle(item,meta)),meta];
    });
  },[]);
  const cardActions=(rowKey:string|undefined,meta:Meta)=>rowKey==='continue'
    ?{onRemove:()=>removeFromContinue(meta),removeLabel:'Remove '+meta.name+' from Continue watching',onInfo:()=>{detailRef.current?.open(meta,{rowKey});},onToggleSave:()=>toggleSave(meta),onToggleWatched:()=>void toggleCardWatched(meta)}
    :{onToggleSave:()=>toggleSave(meta),onToggleWatched:()=>void toggleCardWatched(meta)};
  function removeAddon(addon:Addon) { const index = addons.findIndex(a => a.manifest.id === addon.manifest.id); setAddons(previous => previous.filter(a => a.manifest.id !== addon.manifest.id)); notify(`${addon.manifest.name} removed`,() => setAddons(previous => previous.some(a => a.manifest.id === addon.manifest.id) ? previous : [...previous.slice(0,index),addon,...previous.slice(index)])); }
  async function install(input = installUrl) { setInstalling(true); setInstallError(''); try { const url = manifestUrl(input); const manifest = validateManifest(await getJson(url)); if (addons.some(a => a.manifest.id === manifest.id)) throw new Error('This extension is already installed.'); setAddons(previous => [...previous,{url,manifest,enabled:true}]); setInstallUrl(''); notify(`${manifest.name} installed`); } catch (e) { setInstallError(e instanceof Error ? e.message : 'Installation failed. Check the URL and CORS support.'); } finally { setInstalling(false); } }
  function exportFile() { const blob = new Blob([JSON.stringify(exportLibrary(library,addons),null,2)],{type:'application/json'}); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `hasimio-library-${new Date().toLocaleDateString('sv-SE')}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href),1000); notify(`Exported ${library.length} saved title${library.length === 1 ? '' : 's'}`); }
  async function importFile(file?: File) { if (!file) return; try { if (file.size > 10*1024*1024) throw new Error('Choose a Hasimio library export smaller than 10 MB.'); const parsed = parseLibrary(await file.text()); const incomingTitles = mergeTitleList(parsed.library,parsed.watchLater).items; const merged = mergeLibrary({library,addons},{library:incomingTitles,addons:parsed.addons}); setLibrary(previous => mergeLibrary({library:previous,addons:[]},{library:merged.library,addons:[]}).library); setAddons(previous => mergeLibrary({library:[],addons:previous},{library:[],addons:merged.addons}).addons); notify(`Imported ${merged.added.titles} title${merged.added.titles === 1 ? '' : 's'} and ${merged.added.addons} extension${merged.added.addons === 1 ? '' : 's'}`); } catch (e) { notify(e instanceof Error ? e.message : 'Could not import this library.'); } }
  function refreshCalendar() {setCalendarRefresh(Date.now());}
  // A page for rows that have since been replaced is dropped as "nothing new", not as a failed load.
  const more=useCallback(async (row:CatalogRow) => {if(staleRows.current||cachedRow(row))return [];const request=catalogRequest.current,pending=request+':'+row.key;if(morePending.current.has(pending))return undefined;morePending.current.add(pending); try {const next = await loadCatalog(row.addon,row.catalog,query.trim(),row.skip); if (request !== catalogRequest.current) return []; setCatalogs(previous => previous.map(c => c.key !== row.key ? c : {...next,items:isWebOS?next.items.slice(0,30):isAndroidArm32?next.items:[...new Map([...c.items,...next.items].map(m => [`${m.type}:${m.id}`,m])).values()],hasMore:next.hasMore && next.items.some(m => !c.items.some(old => old.id === m.id && old.type === m.type))}));return next.items.filter(m=>!row.items.some(old=>old.id===m.id&&old.type===m.type));} catch {return request === catalogRequest.current ? undefined : [];} finally {morePending.current.delete(pending);}},[query]);
  // IMDb numbers anime differently, so a saved or started IMDb entry stays as it is rather than losing that progress.
  const startedTitles=useMemo(()=>new Set(Object.entries(history).map(([key,entry])=>entry.titleKey??key)),[history]);
  const savedKeys=useMemo(()=>titleKeySet(library),[library]);
  const saved=useCallback((meta:Meta)=>hasTitleKey(savedKeys,meta),[savedKeys]);
  const keepImdbTitle=useCallback((meta:Meta)=>startedTitles.has(progressKey(meta.type,meta.id))||savedKeys.has(`${meta.type}:${meta.id}`),[startedTitles,savedKeys]);
  const knownAnime=useMemo(()=>[...progressMetadata,...library,...catalogs.flatMap(c=>c.items)].filter(m=>m.category==='anime'&&m.seriesKeys),[progressMetadata,library,catalogs]);
  const shelfTitles=useCallback((items:Meta[])=>groupAnimeSeries(mergeImdbAnime(items,knownAnime,keepImdbTitle)),[knownAnime,keepImdbTitle]);
  const allGenres=useMemo(()=>[...new Set([...demo,...catalogs.flatMap(c => c.items),...library].flatMap(m => m.genres ?? []))].sort(),[catalogs,library]);
  const progressMetaMounted=useRef(false);
  useEffect(()=>{if(!progressMetaMounted.current){progressMetaMounted.current=true;return;}storeProgressTitles(progressMetadata);},[progressMetadata]);
  const knownTitles = useMemo(() => {const known=[...progressMetadata,...library,...catalogs.flatMap(c => c.items),...demo,...openFilms,...achievementTitleMetas];return [...known,...progressTitleSeeds(history,known)];},[progressMetadata,catalogs,library,history]);
  const cardMetadata=useMemo(()=>{const result=new Map<string,Meta>();for(const meta of knownTitles)for(const id of new Set([meta.id,...(meta.seasonIds??[])])){const key=progressKey(meta.type,id),previous=result.get(key);if(!previous||(meta.videos?.length??0)>(previous.videos?.length??0))result.set(key,meta);}return result;},[knownTitles]);
  const cardProgressCache=useMemo(()=>new Map<string,ReturnType<typeof titleProgress>>(),[cardMetadata,history]);
  const cardProgress=useCallback((meta:Meta)=>{const key=progressKey(meta.type,meta.id);if(cardProgressCache.has(key))return cardProgressCache.get(key);const value=titleProgress(cardMetadata.get(key)??meta,history,historyIndex);cardProgressCache.set(key,value);return value;},[cardMetadata,history,historyIndex,cardProgressCache]);
  const toggleCardWatched=useCallback(async(meta:Meta)=>{
    const key=progressKey(meta.type,meta.id);
    const finished=isFinishedProgress(cardProgress(meta));
    if(meta.type==='movie'){
      const target:WatchTarget={key,titleKey:key,videoId:meta.id};
      const before={[key]:savedProgress(key)};
      const unlockedNow=!finished?newlyUnlockedAchievements(history,[meta.id],knownTitles):[];
      setWatched([target],!finished);
      if(unlockedNow.length){
        const earned=unlockedNow[0];
        const extra=unlockedNow.length>1?` (+${unlockedNow.length-1} more)`:'';
        notify(`${earned.isGrand?'Grand Achievement':'Achievement'} unlocked · ${earned.achievementName} (${earned.title})${extra}`,()=>restoreProgress(before));
      }else{
        notify(`${meta.name} marked as ${!finished?'watched':'unwatched'}`,()=>restoreProgress(before));
      }
      return;
    }
    if(finished){
      const targets:WatchTarget[]=[];
      for(const [entryKey,entry] of Object.entries(history)){
        if((entry.titleKey??entryKey)===key&&entry.completed){
          targets.push({key:entryKey,titleKey:key,videoId:entry.videoId,episodeLabel:entry.episodeLabel});
        }
      }
      if(!targets.length)return;
      const before=Object.fromEntries(targets.map(target=>[target.key,history[target.key]]));
      setWatched(targets,false);
      notify(`${meta.name} marked as unwatched`,()=>restoreProgress(before));
      return;
    }
    let full=cardMetadata.get(key)??meta;
    if(!full.videos?.some(v=>v.episode!=null)){
      notify(`Marking ${meta.name} as watched…`);
      try{
        const loaded=await loadMetadata(full,addons);
        if(!loaded.metadataError){
          full=loaded;
          updateSavedMetadata(meta,loaded);
          rememberProgressMetadata(loaded);
          if(loaded.metadataPartial){
            void completeMetadata(loaded,addons).then(complete=>{
              if(!complete.metadataPartial&&!complete.metadataError){updateSavedMetadata(meta,complete);rememberProgressMetadata(complete);}
            }).catch(()=>{});
          }
        }
      }catch{/* Fall back to a title-level watched mark when metadata is unavailable. */}
    }
    const episodes=(full.videos??[]).filter(v=>v.episode!=null);
    const regular=episodes.filter(v=>v.season!==0);
    const pool=regular.length?regular:episodes;
    const released=releasedEpisodes([...pool].sort(episodeOrder),Date.now(),full.metadataPartial);
    const list=released.length?released:pool;
    const current=playbackHistory();
    const targets:WatchTarget[]=list.length
      ?list.map(v=>({key:progressKey(full.type,v.id),titleKey:progressKey(full.type,full.id),videoId:v.id,episodeLabel:episodeLabel(full,v)})).filter(target=>!current[target.key]?.completed)
      :[{key,titleKey:key,videoId:meta.id}];
    if(!targets.length)return;
    const before=Object.fromEntries(targets.map(target=>[target.key,current[target.key]]));
    const unlockedNow=newlyUnlockedAchievements(current,[meta.id],knownTitles);
    setWatched(targets,true);
    if(unlockedNow.length){
      const earned=unlockedNow[0];
      const extra=unlockedNow.length>1?` (+${unlockedNow.length-1} more)`:'';
      notify(`${earned.isGrand?'Grand Achievement':'Achievement'} unlocked · ${earned.achievementName} (${earned.title})${extra}`,()=>restoreProgress(before));
    }else{
      notify(`${meta.name} marked as watched`,()=>restoreProgress(before));
    }
  },[cardProgress,cardMetadata,history,addons,knownTitles,updateSavedMetadata,rememberProgressMetadata]);
  const filterLibraryList = useCallback((source:Meta[]) => {
    const matchesStatus = (m:Meta) => {
      if (libraryStatus === 'all') return true;
      const p = cardProgress(m);
      const finished = isFinishedProgress(p);
      if (libraryStatus === 'finished') return finished;
      if (libraryStatus === 'watching') return !!p && !finished;
      return !p;
    };
    const items = [...source].reverse()
      .filter(m => matchesTitle(m,query))
      .filter(matchesStatus);
    if (librarySort === 'name') items.sort((a,b) => a.name.localeCompare(b.name));
    else if (librarySort === 'year') items.sort((a,b) => (parseInt(b.releaseInfo ?? '0') || 0) - (parseInt(a.releaseInfo ?? '0') || 0) || a.name.localeCompare(b.name));
    else if (librarySort === 'watched') items.sort((a,b) => (cardProgress(b)?.updatedAt ?? 0) - (cardProgress(a)?.updatedAt ?? 0));
    return items;
  },[query,libraryStatus,librarySort,cardProgress]);
  const libraryItems = useMemo(() => page==='Library'?filterLibraryList(library):[],[page,library,filterLibraryList]);
  const localRows = useMemo(() => page === 'Library'
    ? [{title:'Your collection',key:'library',items:libraryItems}]
    : [...(!loading && !catalogs.length && filter !== 'Anime' ? [{title:'Starter picks · Offline selection',items:demo.filter(m => matchesTitle(m,query))}] : []),...(addons.some(a => a.builtin && a.enabled) && !query.trim() ? [{title:'Open Cinema · Ready to play',items:openFilms}] : [])],[page,libraryItems,loading,catalogs.length,filter,query,addons]);
  const progressLookupKey=useMemo(()=>JSON.stringify([...new Set(Object.entries(history).map(([key,p])=>p.titleKey??key))].sort()),[history]);
  // Only tracked titles matter here; catalog rows arriving on screen must not restart the batch and re-ask the same titles.
  const progressKnownKey=useMemo(()=>{const tracked=new Set<string>(JSON.parse(progressLookupKey));return JSON.stringify([...new Set(knownTitles.map(meta=>progressKey(meta.type,meta.id)).filter(key=>tracked.has(key)))].sort());},[knownTitles,progressLookupKey]);
  // Finishing the first visit should not cancel and restart metadata requests
  // on every subsequent visit to Progress.
  const [lookupRuntimes,setLookupRuntimes]=useState(false);
  useEffect(()=>{if(page==='Progress')setLookupRuntimes(true);},[page]);
  useEffect(()=>{
    const controller=new AbortController();let live=true;
    const force=progressRefreshApplied.current!==progressRefresh;progressRefreshApplied.current=progressRefresh;
    const tracked=new Set<string>(JSON.parse(progressLookupKey));
    const known=new Map<string,Meta>();
    for(const meta of knownTitles){const key=progressKey(meta.type,meta.id),previous=known.get(key);if(!previous||(meta.videos?.length??0)>(previous.videos?.length??0))known.set(key,meta);}
    const needsRuntime=(key:string,meta:Meta)=>(historyIndex.get(key)??[]).some(([entryKey,p])=>
      (p.titleKey??entryKey)===key&&p.completed&&p.manual&&p.duration<=1&&
      !runtimeSeconds(meta.runtime)&&!runtimeSeconds(meta.videos?.find(video=>video.id===p.videoId||progressKey(meta.type,video.id)===entryKey)?.runtime));
    const queue=[...known].filter(([key,meta])=>tracked.has(key)&&(force||(lookupRuntimes&&needsRuntime(key,meta))||(meta.type!=='movie'&&!meta.videos?.length)||needsMetadata(meta))).map(([,meta])=>meta);
    setProgressLoading(queue.length>0);
    void refreshInBatches(queue,addons,controller.signal,batch=>{
      setProgressMetadata(previous=>batch.reduce((items,[updated])=>[...items.filter(item=>!sameTitle(item,updated)),updated],previous));
    }).then(()=>{if(live)setProgressLoading(false);});
    return()=>{live=false;controller.abort();};
    // Metadata writes do not restart this batch; identity changes and explicit retries do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[lookupRuntimes,addons,progressLookupKey,progressKnownKey,progressRefresh]);
  const continueItems = useMemo(() => continueWatching(history,knownTitles,20,hiddenContinue),[history,knownTitles,hiddenContinue]);
  const continueRow = useMemo(() => query.trim() ? [] : [{title:'Continue watching',key:'continue',items:page === 'Library' ? continueItems.filter(saved) : continueItems}].filter(row => row.items.length),[query,page,continueItems,saved]);
  const watchLaterRow = useMemo(() => {
    if (query.trim() || page !== 'Discover' || !library.length) return [];
    const items = [...library].reverse().filter(meta => !continueItems.some(c => sameTitle(c,meta)) && (preferences.showWatchedInDiscover || !isFinishedProgress(cardProgress(meta))));
    return items.length ? [{title:'Watch later',key:'watch-later',items}] : [];
  },[query,page,library,continueItems,preferences.showWatchedInDiscover,cardProgress]);
  const newThisWeekRow = useMemo(() => {
    if (query.trim() || page !== 'Discover') return [];
    const now = Date.now(), weekAgo = now - 7 * 86400 * 1000;
    const recent = library
      .map(meta => ({meta:cardMetadata.get(progressKey(meta.type,meta.id))??meta, latest:Math.max(0,...datedVideos(cardMetadata.get(progressKey(meta.type,meta.id))??meta).map(v => Date.parse(v.released!)).filter(t => t >= weekAgo && t <= now))}))
      .filter(entry => entry.latest > 0 && !continueItems.some(c => sameTitle(c,entry.meta)))
      .sort((a,b) => b.latest - a.latest)
      .map(entry => entry.meta);
    return recent.length ? [{title:'New this week',key:'new-this-week',source:'In your library',items:recent}] : [];
  },[query,page,library,cardMetadata,continueItems]);
  // Up to two rows of titles like the ones played most recently, skipping finished titles and repeats.
  const becauseSources = useMemo(() => recentlyWatched(history,knownTitles,8).filter(meta => meta.name !== unknownTitleName && similarSource(addons,meta)).slice(0,2),[history,knownTitles,addons]);
  const becauseKey = becauseSources.map(meta => meta.type+':'+meta.id).join('|');
  const becauseFetched = useRef('');
  useEffect(() => {
    if (!becauseKey) {becauseFetched.current='';setBecauseResults([]);return;}
    if (page !== 'Discover') return;
    const requestKey=`${becauseKey}|${addons.map(a=>`${a.url}:${a.enabled}`).join(',')}`;
    if (becauseFetched.current === requestKey) return;
    const controller = new AbortController();
    void Promise.all(becauseSources.map(source => similarTitles(addons,source,controller.signal).then(items => ({source,items}),() => ({source,items:[] as Meta[]})))).then(results => {if (!controller.signal.aborted) {becauseFetched.current=requestKey;setBecauseResults(results);}});
    return () => controller.abort();
    // Only a different set of recent titles or sources refetches; switching tabs reuses the loaded rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[page,becauseKey,addons]);
  const becauseRows = useMemo(() => {
    if (query.trim() || page !== 'Discover') return [];
    const exclude = new Set([...continueItems,...becauseSources].map(meta => progressKey(meta.type,meta.id)));
    return becauseResults.map(({source,items}) => ({title:`Because you watched ${(becauseSources.find(meta => sameTitle(meta,source)) ?? source).name}`,key:`because:${source.type}:${source.id}`,source:'Similar genres',items:freshPicks(items,history,exclude)})).filter(row => row.items.length >= 4);
  },[query,page,becauseResults,becauseSources,continueItems,history]);
  const topRow = useMemo(() => query.trim() && page !== 'Library' ? [{title:'Top results',key:'top',source:'Best matches',items:topResults(catalogs,query,12,{matchesOnly:true})}].filter(row => row.items.length > 1) : [],[query,page,catalogs]);
  // Top 10: the first page of the popular movies catalog, ranked as it comes. Hasimio Titles ranks
  // recent movies by the votes they gained since its previous weekly index (title-index.mjs).
  const hideWatchedInDiscover = page === 'Discover' && !query.trim() && !preferences.showWatchedInDiscover;
  const popularMovies = useMemo(() => page === 'Discover' && !query.trim() && filter === 'All' && genre === 'All genres' ? popularRow(catalogs,'movie') : undefined,[page,query,filter,genre,catalogs]);
  const topTenItems = useMemo(() => popularMovies ? shelfTitles(popularMovies.items).filter(m => m.type === 'movie' && (!hideWatchedInDiscover || !isFinishedProgress(cardProgress(m)))).slice(0,10) : [],[popularMovies,shelfTitles,hideWatchedInDiscover,cardProgress]);
  const topTenRow = useMemo(() => topTenItems.length === 10 ? [{title:'Top 10 movies',key:'top-10',items:topTenItems}] : [],[topTenItems]);
  // The popular movies shelf would otherwise open with the same ten posters; it continues after them.
  const topTenKeys = useMemo(() => new Set(topTenRow.length ? topTenItems.map(m => m.type+':'+m.id) : []),[topTenRow.length,topTenItems]);
  // Category rows lead with the genres of what was watched recently.
  const affinity = useMemo(() => genreAffinity(recentlyWatched(history,knownTitles,30)),[history,knownTitles]);
  const home = page === 'Discover' && !query.trim() && filter === 'All';
  const allRows:DiscoverRow[] = useMemo(() => page === 'Library' ? [...continueRow,...localRows] : home ? discoverLayout([...continueRow,...watchLaterRow,...newThisWeekRow,...topTenRow,...becauseRows,...catalogs,...localRows],affinity) : [...continueRow,...watchLaterRow,...newThisWeekRow,...becauseRows.slice(0,1),...topTenRow,...becauseRows.slice(1),...topRow,...catalogs,...localRows],[page,home,continueRow,watchLaterRow,localRows,newThisWeekRow,topTenRow,becauseRows,catalogs,affinity,topRow]);
  const collectionRow=(page==='Discover'||page==='Library')?allRows.find(row=>(row.key||row.title)===collectionKey):undefined;
  const rows=useMemo(()=>collectionRow?[collectionRow]:allRows,[collectionRow,allRows]);
  // The billboard features a popular title with wide artwork (featured.ts); the starter pick only covers offline use.
  // Search results and filtered catalogs are not candidates, so the pick survives a search.
  const featuredRows = useMemo(() => !query.trim() && filter === 'All' ? catalogs : [],[catalogs,query,filter]);
  const rawFeatured = useMemo(() => featuredCandidates(featuredRows),[featuredRows]);
  const eligibleFeatured = useMemo(() => {
    if (preferences.showWatchedInDiscover) return rawFeatured;
    const unwatched = rawFeatured.filter(meta => !isFinishedProgress(cardProgress(meta)));
    return unwatched.length ? unwatched : rawFeatured;
  },[rawFeatured,preferences.showWatchedInDiscover,cardProgress]);
  const featuredChoice = useFeatured(eligibleFeatured);
  const chosenFeature = featuredChoice.featured ?? (featuredChoice.settled && !loading ? demo.find(m => safeHttp(m.background)) ?? demo[0] : undefined);
  // Catalog entries carry no description; the title's details supply one.
  const [featuredDetails,setFeaturedDetails] = useState<Meta>();
  const chosenFeatureKey = chosenFeature ? `${chosenFeature.type}:${chosenFeature.id}` : '';
  useEffect(() => {
    if (!chosenFeature || chosenFeature.description) return;
    const controller = new AbortController();
    loadMetadata(chosenFeature,addons,controller.signal).then(details => {if (!details.metadataError) setFeaturedDetails(details);}).catch(() => {});
    return () => controller.abort();
    // Loaded once per featured title; later catalog refreshes of the same title need no new request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[chosenFeatureKey]);
  const featured = useMemo(() => chosenFeature && featuredDetails && featuredDetails.id === chosenFeature.id && featuredDetails.type === chosenFeature.type
    ? {...chosenFeature,description:chosenFeature.description ?? featuredDetails.description,runtime:chosenFeature.runtime ?? featuredDetails.runtime,imdbRating:chosenFeature.imdbRating ?? featuredDetails.imdbRating,genres:chosenFeature.genres?.length ? chosenFeature.genres : featuredDetails.genres}
    : chosenFeature,[chosenFeature,featuredDetails]);
  const showHero = page === 'Discover' && !collectionRow && !query && filter === 'All' && !tvKeyboard;
  // Off the TV the billboard spans the window, under a top bar that stays clear until you scroll.
  const billboard = showHero && !isWebOS && (!!featured || loading || !featuredChoice.settled);
  const topbarRef = useRef<HTMLElement>(null);
  const backToTopRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const update = () => {
      const header = topbarRef.current;
      if (header) header.classList.toggle('over-art', billboard && window.scrollY <= SOLID_TOPBAR_AT);
      const topButton = backToTopRef.current;
      if (topButton) topButton.classList.toggle('visible', window.scrollY > 900);
    };
    update();
    window.addEventListener('scroll',update,{passive:true});
    return () => window.removeEventListener('scroll',update);
  },[billboard]);
  const episodeStill = (meta:Meta) => {const progress = cardProgress(meta);return progress?.videoId ? (cardMetadata.get(progressKey(meta.type,meta.id)) ?? meta).videos?.find(v => v.id === progress.videoId)?.thumbnail : undefined;};
  const heroElement = featured ? <Hero slides={featuredChoice} featured={featured} progressOf={cardProgress} label={mediaLabel} saved={saved} onPlay={meta => detailRef.current?.open(meta,{play:preferences.directPlay,rowKey:undefined})} onInfo={meta => detailRef.current?.open(meta,{rowKey:undefined})} onToggleSave={toggleSave}/> : <section className={`hero hero-placeholder${isWebOS ? '' : ' billboard'}`} aria-hidden="true"/>;
  const spotlightKey = page === 'Discover' && !query && filter === 'All' && featured ? `${featured.type}:${featured.id}` : '';
  const filtered = useCallback((items:Meta[]) => shelfTitles(items).filter(m => `${m.type}:${m.id}` !== spotlightKey).filter(m => (filter === 'All' || (filter === 'Anime' ? mediaLabel(m) === 'Anime' : m.type === (filter === 'Movies' ? 'movie' : 'series'))) && (genre === 'All genres' || m.genres?.includes(genre))),[shelfTitles,spotlightKey,filter,genre]);
  // The rows as shown. Top 10 keeps its ranking (the billboard's title stays in it); the spotlight title and, in
  // Popular movies, the Top 10 are not repeated in the shelves below. On Discover's browse rows a title shows once,
  // in the first row that has it near the start, while Continue watching, Watch later and Top 10 keep theirs.
  const rowItems = useCallback((row:DiscoverRow,items = row.items) => row.key === 'top-10' ? items
    : filtered(items).filter(m =>
        (!(popularMovies && row.key === popularMovies.key && !collectionRow) || !topTenKeys.has(m.type+':'+m.id)) &&
        (!hideWatchedInDiscover || row.key === 'continue' || row.key === 'watch-later' || !isFinishedProgress(cardProgress(m)))
      ),[filtered,popularMovies,collectionRow,topTenKeys,hideWatchedInDiscover,cardProgress]);
  const keepRepeats = useCallback(({row}:{row:DiscoverRow}) => row.key === 'top-10' || row.key === 'continue' || page !== 'Discover' || !!query.trim() || !!collectionRow,[page,query,collectionRow]);
  const ignoreRepeats = useCallback(({row}:{row:DiscoverRow}) => row.key === 'watch-later',[]);
  const browsing=page==='Library'||page==='Discover';
  const shownRows = useMemo(() => !browsing?[]:withoutRepeats(rows.map(row => ({row,ranked:row.key === 'top-10',items:rowItems(row)})),{keep:keepRepeats,ignore:ignoreRepeats}).filter(({items}) => items.length),[browsing,rows,rowItems,keepRepeats,ignoreRepeats]);
  const browseContext=useRef({shownRows,catalogs,more,keepRepeats,rowItems});
  browseContext.current={shownRows,catalogs,more,keepRepeats,rowItems};
  const getBrowseRow=useCallback((rowKey:string|undefined):BrowseRowState|undefined => {
    if (!rowKey) return undefined;
    const {shownRows:currentShown,catalogs:currentCatalogs,more:loadMore,keepRepeats:keep,rowItems:filterItems} = browseContext.current;
    const entry = currentShown.find(({row}) => (row.key || row.title) === rowKey);
    if (!entry) return undefined;
    return {
      items: entry.items,
      hasMore: !!entry.row.hasMore,
      loadNext: async (currentItems:Meta[]) => {
        const catalog = currentCatalogs.find(row => row.key === entry.row.key);
        if (!catalog) return undefined;
        // The next page follows the row's own rules, so Next never opens a title the row leaves out.
        const claimed = keep(entry) ? new Set<string>() : new Set(currentShown.slice(0,currentShown.indexOf(entry)).filter(item => !ignoreRepeats(item)).flatMap(({items}) => items.slice(0,REPEAT_WINDOW).map(m => m.type+':'+m.id)));
        const added = await loadMore(catalog);
        if (!added) return undefined;
        return filterItems(entry.row,[...entry.row.items,...added]).find(m => !entry.row.items.some(old => sameTitle(old,m)) && !claimed.has(m.type+':'+m.id) && !currentItems.some(old => sameTitle(old,m) || (old.seriesKeys ?? []).some(key => m.seriesKeys?.includes(key))));
      },
    };
  },[]);
  const topShown = !collectionRow && shownRows.some(({row}) => row.key === 'top');
  const manageExtensions = useCallback(() => setPage('Extensions'),[]);
  const navigate = (name:string) => {
    if (!navigating && name === page && !collectionKey && !query && !progressQuery && !achievementsQuery && filter === 'All' && genre === 'All genres') {
      window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      return;
    }
    pageScroll.current[page]=collectionKey||query||filter!=='All'||genre!=='All genres'?0:window.scrollY;
    if(!pageScroll.current[page]){
      delete visibleCounts.current[page];
      if(page==='Library')delete visibleCounts.current.libraryGrid;
    }
    startNavigation(()=>{
      setPage(name);setCollectionKey(undefined);setQuery('');setProgressQuery('');setAchievementsQuery('');setFilter('All');setGenre('All genres');
    });
  };
  return <div className={`app-shell${topNavigation ? ' top-nav-layout' : ''}${billboard ? ' has-billboard' : ''}`}><DesktopTitleBar/>
    <MobileNavigation page={page} onNavigate={navigate}/>
    {!topNavigation && <aside className="sidebar"><a className="brand" href="#" onClick={e => {e.preventDefault();setPage('Discover');}}><span className="brand-symbol"><Play size={21} fill="currentColor"/></span>hasimio<span className="brand-dot">.</span></a><nav aria-label="Main">{[{name:'Discover',icon:Compass},{name:'Live TV',icon:Tv,short:'Live'},{name:'Library',icon:Library},{name:'Progress',icon:BarChart3,short:'Stats'},{name:'Achievements',icon:Trophy,short:'Awards'},{name:'Calendar',icon:CalendarDays},{name:'Extensions',icon:Puzzle,short:'Add-ons'},{name:'Sync devices',icon:MonitorSmartphone,short:'Sync'},{name:'Settings',icon:SettingsIcon}].map(({name,icon:Icon,short}) => <button key={name} aria-label={name} className={`nav-item ${(page === name||page==='Actor'&&name==='Discover') ? 'active' : ''}`} onClick={()=>navigate(name)}><Icon size={20}/><span data-short={short}>{name}</span>{name === 'Library' && library.length > 0 && <small>{library.length}</small>}</button>)}</nav><div className="sidebar-bottom"><button className="profile-switch" aria-label="Switch profile" onClick={()=>{deviceSync.capture();requestProfilePicker();location.reload();}}><span className={"profile-avatar profile-color-"+(currentProfile()?.color??0)} aria-hidden="true">{currentProfile()?.name.slice(0,1).toUpperCase()}</span><span className="profile-switch-label">{currentProfile()?.name??"My profile"}<small>Switch profile</small></span></button><button className={`sync-status ${sync.state}`} onClick={() => setPage('Sync devices')}><i aria-hidden="true"/>{syncLabel}</button><div className="version">HASIMIO <span>v{appVersion}</span></div></div></aside>}
    <main aria-busy={navigating}>{navigating&&<div className="navigation-progress" role="status" aria-label="Opening page"/>}<header ref={topbarRef} className={`topbar${billboard ? ' over-art' : ''}`}><a className="topbar-brand" href="#" aria-label="Hasimio home" onClick={e => {e.preventDefault();navigate('Discover');window.scrollTo({top:0,behavior:'instant'});}}><span className="brand-symbol"><Play size={19} fill="currentColor"/></span>{topNavigation && <span className="brand-name" aria-hidden="true">hasimio</span>}</a>{topNavigation && <TopNavigation page={page} onNavigate={navigate}/>}<label className="search"><Search size={17}/><input aria-label={page==='Progress'?'Search within Progress':page==='Achievements'?'Search movie series achievements':page==='Library'?'Search your library':'Search titles or actors'} placeholder={page==='Progress'?'Search within Progress…':page==='Achievements'?'Search achievements…':page==='Library'?'Search your library…':'Search titles or actors…'} value={page==='Progress'?progressQuery:page==='Achievements'?achievementsQuery:query} onChange={e => changeSearch(e.target.value)}/>{(page==='Progress'?progressQuery:page==='Achievements'?achievementsQuery:query) && <button onClick={() => page==='Progress'?setProgressQuery(''):page==='Achievements'?setAchievementsQuery(''):setQuery('')} aria-label="Clear search"><X size={15}/></button>}<kbd>/</kbd></label>{topNavigation && <ProfileMenu page={page} onNavigate={navigate} syncLabel={syncLabel} syncState={sync.state} version={appVersion}/>}</header>
    {billboard && heroElement}
    <div className={`page-content${billboard ? ' after-billboard' : ''}`}>
      <UpdateBanner state={update}/>
      {isWebOS && tvKeyboard && searchPage && <SearchKeyboard value={page==='Progress'?progressQuery:page==='Achievements'?achievementsQuery:query} onChange={changeSearch} onDone={closeKeyboard}/>}
      {isWebOS && showHero && (featured || loading) && heroElement}
      {(page === 'Discover' || page === 'Library') && <>{(query || page === 'Library') && <div className="section-intro"><h1>{page === 'Library' ? 'Library' : `Results for “${query}”`}</h1>{page === 'Library' && <div className="library-actions"><span className="count-label">{library.length} saved title{library.length === 1 ? '' : 's'}</span><button className="button secondary" onClick={exportFile} disabled={!library.length}><Download size={16}/> Export</button><button className="button secondary" onClick={() => importInput.current?.click()}><Upload size={16}/> Import</button><input ref={importInput} type="file" accept=".json,application/json" hidden aria-label="Import library file" onChange={e => {void importFile(e.target.files?.[0]);e.currentTarget.value='';}}/></div>}</div>}<div className={'filter-bar'+(page==='Library'?' library-filter-bar':'')}><div className="segmented">{['All','Movies','Series','Anime'].map(item => <button key={item} className={filter === item ? 'selected' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div><div className="filters"><select aria-label="Filter by genre" value={genre} onChange={e => setGenre(e.target.value)}><option>All genres</option>{allGenres.map(g => <option key={g}>{g}</option>)}</select>{page === 'Library' ? <><select aria-label="Filter by watch status" value={libraryStatus} onChange={e => setLibraryStatus(e.target.value as typeof libraryStatus)}><option value="all">All status</option><option value="watching">Watching</option><option value="unstarted">Not started</option><option value="finished">Finished</option></select><select aria-label="Sort library" value={librarySort} onChange={e => setLibrarySort(e.target.value as typeof librarySort)}><option value="added">Recently added</option><option value="watched">Last watched</option><option value="name">Title A–Z</option><option value="year">Release year</option></select></> : <button className="icon-button" onClick={() => setRefresh(n => n+1)} aria-label="Refresh catalogs"><RefreshCw size={16} className={loading ? 'spin' : ''}/></button>}{topNavigation && <CardSizeControl value={cardSize}/>}</div></div>
      {!addons.some(a => a.manifest.id === titles.manifest.id) && page === 'Discover' && <div className="source-banner"><span className="small-puzzle"><Puzzle size={18}/></span><p><strong>Make room for more.</strong> Add Hasimio Titles for live movie and series catalogs. Featured picks below are a starter selection.</p><button onClick={() => setAddons(previous => replaceCinemeta(previous))}>Add catalog<ArrowUpRight size={15}/></button></div>}{installError && page === 'Discover' && <p className="error" role="alert">{installError}</p>}{catalogError && page === 'Discover' && <p className="error" role="alert">{catalogError}</p>}
      {loading && page === 'Discover' && !shownRows.length && <div className="shelf-placeholder" role="status" aria-label={query.trim()?'Searching titles':'Loading catalogs'}><i/><i/><i/><i/><i/><i/></div>}
      {/* Actors follow the best title matches; once the search settles with no such row (an actor's name, say), they lead.
          Until then they wait, so they never show first and then jump below Top results as it lands. */}
      {page==='Discover'&&query.trim()&&!topShown&&!loading&&settledQuery===query.trim()&&<ActorSearch query={query.trim()} onSelect={openActor}/>}
      <ProgressiveList key={page+':'+(collectionKey??'')+':'+filter+':'+genre+':'+!!query} items={shownRows} step={3} label="Show more shelves"
        initial={!query&&!collectionKey&&filter==='All'?visibleCounts.current[page]:0}
        onExpand={count=>{if(!query&&!collectionKey&&filter==='All')visibleCounts.current[page]=count;}}>
      {({row,ranked,items},index,shown) => {
        // The “All” home groups its rows under Movies, Series and Anime headings, each leading to its tab.
        const section = !collectionRow && row.section && row.section !== shown[index-1]?.row.section ? SECTION_TITLES[row.section] : undefined;
        const wrap = !!(collectionRow || (page === 'Library' && row.key !== 'continue') || query);
        const wide = row.key === 'continue' && !wrap;
        const canBrowse = !collectionRow && !ranked && page === 'Discover';
        const choose = (meta:Meta) => {detailRef.current?.open(meta,{rowKey:row.key||row.title,play:row.key==='continue'&&preferences.directPlay});};
        return <React.Fragment key={row.key || row.title}>{section && <div className="discover-section"><h2>{section.title}</h2>{section.tab && <button onClick={() => {setFilter(section.tab!);requestAnimationFrame(() => document.querySelector('.filter-bar')?.scrollIntoView({block:'start',behavior:'instant'}));}}>All {section.title.toLowerCase()}<ChevronRight size={16}/></button>}</div>}<MediaShelf initialCount={row.key==='library'?visibleCounts.current.libraryGrid:undefined} onExpand={row.key==='library'?count=>{visibleCounts.current.libraryGrid=count;}:undefined} title={row.title} source={row.source===titles.manifest.name?undefined:row.source} expanded={!!collectionRow} variant={wide?'wide':ranked?'ranked':undefined} onBrowse={canBrowse?()=>{collectionScroll.current=window.scrollY;setCollectionKey(row.key||row.title);window.scrollTo({top:0,behavior:'instant'});}:undefined} onBack={collectionRow?()=>{setCollectionKey(undefined);requestAnimationFrame(()=>window.scrollTo({top:collectionScroll.current,behavior:'instant'}));}:undefined} backLabel={page==='Library'?'Back to Library':'Back to Discover'} wrap={wrap} hasMore={row.hasMore&&!catalogsStale} onMore={async()=>{const catalog=catalogs.find(c=>c.key===row.key);return catalog?!!await more(catalog):false;}}>
          {items.map((meta,index) => wide
            ? <WideCard key={meta.type+':'+meta.id} meta={meta} saved={saved(meta)} progress={cardProgress(meta)} still={episodeStill(meta)} onClick={() => choose(meta)} {...cardActions(row.key,meta)}/>
            : <Poster key={meta.type+':'+meta.id} rank={ranked ? index+1 : undefined} progress={cardProgress(meta)} meta={meta} saved={saved(meta)} hideSavedMark={row.key === 'library' || row.key === 'watch-later'} plays={row.key === 'continue' && preferences.directPlay} onClick={() => choose(meta)} {...cardActions(row.key,meta)}/>)}
        </MediaShelf>{row.key === 'top' && page === 'Discover' && !collectionRow && <ActorSearch query={query.trim()} onSelect={openActor}/>}</React.Fragment>;
      }}
      </ProgressiveList>
      {!loading && !shownRows.length && <div className="empty-state"><Library size={38}/><h3>{page === 'Library' && !library.length ? 'Your next obsession belongs here' : catalogError ? 'Search could not finish' : 'No titles found'}</h3><p>{page === 'Library' && !library.length ? 'Add a movie or series to Watch later from Discover to start your collection.' : catalogError ? 'The catalog is unavailable. Retry to search again.' : 'Try another title, genre, or media type.'}</p><button className="button primary" onClick={() => {if(catalogError){setRefresh(n=>n+1);return;}setPage('Discover');setQuery('');setFilter('All');setGenre('All genres');}}>{catalogError ? 'Retry search' : 'Explore titles'}</button></div>}</>}
      {page==='Actor'&&actor&&<ActorTitles person={actor} saved={saved} progressOf={cardProgress} onOpen={openTitle} onToggleSave={toggleSave} onToggleWatched={toggleCardWatched} onBack={()=>setPage('Discover')}/>}
      <React.Suspense fallback={<div className="loading" role="status"><LoaderCircle className="spin" size={17}/> Loading…</div>}>
      {page === 'Live TV' && <LiveTV/>}
      {page === 'Settings' && <Settings/>}
      {page === 'Sync devices' && <SyncDevices/>}
      {page === 'Progress' && <Progress onImported={(items,message)=>{setProgressMetadata(previous=>[...previous,...items.map(englishMeta).filter(item=>!previous.some(meta=>meta.id===item.id&&meta.type===item.type))]);notify(message);}} searchQuery={progressQuery} onSearchChange={setProgressQuery} loading={progressLoading} onRefresh={()=>setProgressRefresh(value=>value+1)} history={history} titles={knownTitles} onOpen={openTitle} onDiscover={() => setPage('Discover')}/>}
      {page === 'Achievements' && <Achievements initialCount={visibleCounts.current.Achievements} onExpand={count=>{visibleCounts.current.Achievements=count;}} history={history} titles={knownTitles} onOpen={openTitle} onToggleWatched={toggleCardWatched} searchQuery={achievementsQuery} onSearchChange={setAchievementsQuery}/>}
      {page === 'Calendar' && <Calendar library={library} syncing={calendarLoading} onRefresh={refreshCalendar} onOpen={openTitle} onDiscover={() => setPage('Discover')}/>}
      </React.Suspense>
      {page === 'Extensions' && <><div className="section-intro"><h1>Extensions</h1><span className="count-label">{addons.filter(a => a.enabled).length} of {addons.length} active</span></div><UpdatePanel state={update}/>{isWebOS&&<TVStoragePanel/>}<EnginePanel engine={engine}/>{[['Catalogs & metadata',addons.filter(a=>a.manifest.resources.some(r=>(typeof r==='string'?r:r.name)==='catalog'||(typeof r==='string'?r:r.name)==='meta'))] as const,['Playback sources',addons.filter(a=>!a.manifest.resources.some(r=>(typeof r==='string'?r:r.name)==='catalog'||(typeof r==='string'?r:r.name)==='meta'))] as const].filter(([,items])=>items.length).map(([groupTitle,items])=><section className="extension-group" key={groupTitle}><h2 className="extension-group-heading">{groupTitle}</h2><div className="extension-list">{items.map(addon => {const logo=safeHttp(addon.manifest.logo);return <article className="extension-item" key={addon.manifest.id}><div className={`extension-logo ${addon.builtin ? 'orange' : ''}`}>{logo?<img src={logo} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display='none';}}/>:addon.builtin ? <Film size={25}/> : <Puzzle size={25}/>}</div><div className="extension-info"><h3>{addon.manifest.name}<span>v{addon.manifest.version}</span></h3><p>{addon.manifest.description}</p><div className="resource-tags">{addon.manifest.resources.map(r => typeof r === 'string' ? r : r.name).map(r => <span key={r}>{r==='catalog'?'Catalogs':r==='meta'?'Details':r==='stream'?'Streams':r==='subtitles'?'Subtitles':r}</span>)}</div></div><div className="extension-controls"><button role="switch" aria-checked={addon.enabled} aria-label={`Enable ${addon.manifest.name}`} className={`switch ${addon.enabled ? 'on' : ''}`} onClick={() => setAddons(previous => previous.map(a => a.manifest.id === addon.manifest.id ? {...a,enabled:!a.enabled} : a))}><span/></button>{!addon.builtin && <button className="icon-button" aria-label={`Remove ${addon.manifest.name}`} onClick={() => removeAddon(addon)}><Trash2 size={17}/></button>}</div></article>;})}</div></section>)}<section className="install-panel"><div className="extension-intro-icon"><Puzzle size={28}/></div><div><h3>Add an extension</h3><p>Paste a Stremio-compatible manifest URL. Only install sources you trust: they receive your catalog and playback requests.</p><form className="install-form" onSubmit={e => {e.preventDefault();install();}}><input type="url" required aria-label="Extension manifest URL" placeholder="https://your-extension.com/manifest.json" value={installUrl} onChange={e => setInstallUrl(e.target.value)}/><button className="button primary" disabled={installing}>{installing ? <LoaderCircle className="spin" size={17}/> : <Plus size={17}/>} Install extension</button></form>{installError && <p className="error" role="alert">{installError} The source must allow browser requests (CORS).</p>}</div></section>{!addons.some(a => a.manifest.id === titles.manifest.id) && <section className="recommended-extension"><div><h3>Hasimio Titles</h3><p>Hasimio’s own movie and series catalogs, built locally from IMDb’s public datasets, with Wikipedia movie posters and TVmaze series artwork and air dates.</p><a href="https://developer.imdb.com/non-commercial-datasets/" target="_blank" rel="noreferrer">About the IMDb datasets <ExternalLink size={13}/></a></div><button className="button secondary" onClick={() => setAddons(previous => replaceCinemeta(previous))}><Plus size={17}/> Add Hasimio Titles</button></section>}<p className="extension-footnote">Extensions connect to external services. Availability, content, and stream quality are managed by each provider. The Pirate Bay, YTS, EZTV, TorrentDownloads, TorrentClaw, and Torrentio use Hasimio’s local torrent service. Playback depends on available peers and browser codec support; closing the player stops the torrent and clears temporary data.</p></>}
    </div></main>
    {!isWebOS&&<button ref={backToTopRef} type="button" className="back-to-top" aria-label="Back to top" title="Back to top" onClick={()=>window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})}><ArrowUp size={20}/></button>}
    <DetailDialog
      ref={detailRef}
      addons={addons}
      library={library}
      history={history}
      preferences={preferences}
      engine={engine}
      saved={saved}
      keepImdbTitle={keepImdbTitle}
      cardProgress={cardProgress}
      onToggleSave={toggleSave}
      onToggleWatched={toggleCardWatched}
      onUpdateMeta={updateSavedMetadata}
      onRememberProgressMetadata={rememberProgressMetadata}
      onOpenActor={openActor}
      onManageExtensions={manageExtensions}
      getBrowseRow={getBrowseRow}
    />
    <ToastHost/>
  </div>;
}
