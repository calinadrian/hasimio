import {englishMeta,matchesTitle} from './english-meta';
import {currentProfile,requestProfilePicker,profileStorage} from './profile-storage';
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {version as appVersion} from '../package.json';
import {editionLabel} from './webos/samsung-edition';

import { Compass, Bookmark, CalendarDays, Puzzle, Plus, ChevronRight, ArrowUp, ArrowUpRight, Film, ExternalLink, Trash2, LoaderCircle, MonitorSmartphone, BarChart3, Trophy, Tv, Settings as SettingsIcon } from 'lucide-react';
import { type Meta, type Addon, demo, openFilms, getJson, manifestUrl, validateManifest, supports, safeHttp, datedVideos, releaseTime, episodeLabel } from './media';
import {groupAnimeSeries, mergeImdbAnime, sameTitle, updateTitle} from './anime-series';
import {cachedHomeRows,cachedRow,mergeRows,offlineRows,storeHomeRows} from './home-cache';
import {removeBundledTitle, topResults, defaultAddons, migrateAnimeSource, addDefaultCatalogs, updatePlaybackAddon, type CatalogRow, catalogSelection, loadCatalog, loadMetadata, completeMetadata, refreshInBatches, needsMetadata, titles, replaceCinemeta, sourceMigrations} from './catalogs';
import {featuredCandidates,popularRow,useFeatured} from './featured';
import {discoverLayout,genreAffinity,REPEAT_WINDOW,SECTION_TITLES,withoutRepeats,type DiscoverRow} from './discover-layout';
import {BrandMark,DesktopRail} from './TopNavigation';
import {ActorSearch,ActorTitles,type Person} from './People';
import {cachedProgressTitles,storeProgressTitles,progressTitleSeeds,unknownTitleName} from './progress-titles';
import {usePlayerSettings} from './use-player-settings';
import {seriesCardWatchPlan} from './episode-watch';
import DesktopTitleBar from './DesktopTitleBar';
import {runtimeSeconds} from './watch-time';
import { useEngine } from './EngineStatus';
import { UpdateBanner, useUpdates } from './DesktopUpdates';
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
import {indexHistory,canonicalHistory,upgradeCreditsBookmarks,progressKey,subscribeProgress,progressSnapshot,playbackHistory,titleProgress,isFinishedProgress,continueWatching,continueHidden,hideFromContinue,saveContinueHidden,savedProgress,setWatched,restoreProgress,type WatchTarget} from './playback-progress';
import Poster,{mediaKind as mediaLabel,PosterTitlesBelow,WideCard} from './Poster';
import Hero from './Hero';
import SearchKeyboard from './webos/SearchKeyboard';
import MediaShelf from './MediaShelf';
import ProgressiveList from './ProgressiveList';
import {freshPicks,recentlyWatched,similarSource,similarTitles} from './recommendations';
import {BrowseControls,BrowseEmpty,DesktopBrowseHeading,DesktopBrowseTools,SearchBox,type LibrarySort,type LibraryStatus} from './BrowseControls';
import {useCardSize} from './card-size';
import PagedCollection from './PagedCollection';
import {deviceSync,useDeviceSync} from './device-sync';
import {receiveProgress} from './webos/companion-progress';
import {forgetStreams} from './stream-cache';
import {peerMode,peerAddon,isWebOS,isTizenStandalone,standaloneAddonAvailable} from './webos/platform';
import StandaloneDirect from './webos/StandaloneDirect';
import {isAndroid,isAndroidArm32,isAndroidTV} from './android/platform';
import TVStoragePanel from './webos/StoragePanel';
import MobileNavigation from './android/MobileNavigation';
import DetailDialog, {type BrowseRowState, type DetailDialogHandle} from './DetailDialog';
import ToastHost, {notify,watchSaveError} from './Toast';
import './android/mobile.css';
import './home.css';
import './appearance.css';
import './custom-appearance.css';
import './ui-page-consistency.css';
import './panel-corners.css';
import './desktop.css';
import {applyInterfaceTheme} from './interface-palette';

import {useAddons,useLibrary} from './use-saved-list';
import {createRomanianScope,isRomanianRow,prepareRomanianRow,scanRomanianRow} from './romanian-availability';
import {debridSnapshot,subscribeDebrid} from './debrid';
import {engineBase} from './engine';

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
  const [peers,setPeers]=useState(peerMode);
  useEffect(()=>{
    if(!isTizenStandalone||!window.hasimioPlayer)return;
    receiveProgress();
    window.addEventListener('hasimio-player-return',receiveProgress);
    return ()=>window.removeEventListener('hasimio-player-return',receiveProgress);
  },[]);
  function togglePeerMode(){
    try{
      localStorage.setItem('hasimio-device:single-play-peer-v2',peers?'0':'1');
      forgetStreams();setPeers(peerMode());
    }catch{notify('Unable to save the TV source preference.',undefined,'warning');}
  }
  const preferences=usePlayerSettings();
  const [desktop,setDesktop]=useState(()=>topNavigation&&matchMedia('(min-width:761px)').matches);
  useEffect(()=>{
    if(!topNavigation)return;
    const screen=matchMedia('(min-width:761px)');
    const update=()=>setDesktop(screen.matches);
    screen.addEventListener('change',update);
    return()=>screen.removeEventListener('change',update);
  },[]);
  React.useLayoutEffect(()=>{
    document.documentElement.dataset.panelCorners=preferences.panelCorners;
    return ()=>{delete document.documentElement.dataset.panelCorners;};
  },[preferences.panelCorners]);
  React.useLayoutEffect(()=>applyInterfaceTheme(preferences),[preferences]);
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
  const collectionFocus=useRef<{mode:'open'|'return';key:string;focus:Element|null;scroll:number}|undefined>(undefined);
  const [hiddenContinue,setHiddenContinue]=useState(continueHidden);
  useEffect(()=>{const update=()=>setHiddenContinue(continueHidden());window.addEventListener('hasimio:remote-data',update);return()=>window.removeEventListener('hasimio:remote-data',update);},[]);
  const [becauseResults,setBecauseResults]=useState<{source:Meta;items:Meta[]}[]>([]);
  const morePending=useRef(new Set<string>());
  const [liveQuery,setLiveQuery]=useState('');
  const [progressQuery,setProgressQuery]=useState('');
  const [achievementsQuery,setAchievementsQuery]=useState('');
  const [resumeOnly,setResumeOnly]=useState(false);
  const libraryPosition=useRef({key:'',offset:0});
  const [librarySort,setLibrarySort]=useState<LibrarySort>('added');
  const [libraryStatus,setLibraryStatus]=useState<LibraryStatus>('all');
  const [page,setPage] = useState(()=>location.hash.startsWith('#sync-link=')||/^\/connect(?:\.html)?\/?$/.test(location.pathname)?'Sync devices':'Discover'); const [query,setQuery] = useState(''); const [filter,setFilter] = useState('All'); const [genre,setGenre] = useState('All genres');
  const [savedAddons,setAddons,addonsIssue,retryAddons] = useAddons(defaultAddons);
  const addons = useMemo(()=>migrateAnimeSource(isTizenStandalone?savedAddons.map(a=>a.url===titles.url&&a.manifest.id===titles.manifest.id?{...a,manifest:titles.manifest}:a):savedAddons),[savedAddons,peers]);
  const [storedLibrary,setLibrary,libraryIssue,retryLibrary] = useLibrary();
  const library=useMemo(()=>storedLibrary.map(englishMeta),[storedLibrary]);
  useEffect(() => {setAddons(previous => updatePlaybackAddon(migrateAnimeSource(previous)));},[setAddons]);
  const [catalogRows,setCatalogs] = useState<CatalogRow[]>(()=>cachedHomeRows(addons)); const [loading,setLoading] = useState(true); const [settledQuery,setSettledQuery] = useState(''); const [catalogError,setCatalogError] = useState(''); const [refresh,setRefresh] = useState(0); const [catalogsStale,setCatalogsStale] = useState(false);
  const [calendarLoading,setCalendarLoading] = useState(false); const [calendarRefresh,setCalendarRefresh] = useState(0); const [clockTick,setClockTick] = useState(0);
  // An availability result is valid only for this exact profile, extension
  // configuration, local engine and account. A fresh scope rechecks after
  // 30 minutes; no private URLs, account keys or results are saved to disk.
  const sourceAccount=useSyncExternalStore(subscribeDebrid,debridSnapshot);
  const scopeProfile=currentProfile()?.id??'default',scopeEngine=engineBase();
  const scopeEpoch=Math.floor(Date.now()/(30*60_000));
  const scopeConfig=JSON.stringify(addons);
  const romanianScope=useMemo(()=>createRomanianScope(),[scopeProfile,scopeEngine,scopeConfig,sourceAccount,scopeEpoch]);
  const catalogs=useMemo(()=>catalogRows.filter(row=>isTizenStandalone||!isRomanianRow(row)||row.romanian?.scope===romanianScope.id),[catalogRows,romanianScope]);
  const romanianLifecycle=useRef<AbortController|undefined>(undefined);
  useEffect(()=>{
    const controller=new AbortController();romanianLifecycle.current=controller;
    return ()=>controller.abort();
  },[page,romanianScope]);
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
  const engine = useEngine(); const update = useUpdates();
  const catalogRequest = useRef(0); const catalogSearching = useRef(false); const staleRows = useRef(false); const engineDown = useRef(false);
  const catalogSignal=useRef<AbortSignal>(undefined);
  // Catalogs that failed while the local engine was still starting load by themselves once it answers.
  useEffect(() => { if (engine.state === 'missing' || engine.state === 'outdated') engineDown.current = true; else if (engine.state === 'ready' && engineDown.current) { engineDown.current = false; setRefresh(n => n+1); } },[engine.state]);
  // Earlier versions saved a bundled Insula Iubirii entry into every library; take it back out once.
  useEffect(() => {try {if(profileStorage.getItem('hasimio:manual-insula-iubirii-v1') === 'done'){setLibrary(removeBundledTitle);profileStorage.setItem('hasimio:manual-insula-iubirii-v1','removed');}}catch{/* Storage is blocked; nothing was added either. */}},[setLibrary]);
  useEffect(() => {for (const [flag,apply] of sourceMigrations) {try {if(profileStorage.getItem(flag) !== 'done'){setAddons(apply);profileStorage.setItem(flag,'done');}}catch{/* New sessions still receive the default sources. */}}},[setAddons]);
  const pageScroll = useRef<Record<string,number>>({});
  const visibleCounts=useRef<Record<string,number>>({});
  const [navigating,startNavigation]=React.useTransition();
  // Only Discover changes the remote request. Library filtering stays local.
  const catalogQuery=page==='Discover'?query.trim():'';
  const catalogFilter=page==='Discover'?filter:'All';
  const historyIndex=useMemo(()=>indexHistory(history),[history]);
  useEffect(() => {
    const savedY = pageScroll.current[page] ?? 0;
    const frame = requestAnimationFrame(() => window.scrollTo({top:savedY,behavior:'instant'}));
    return () => cancelAnimationFrame(frame);
  },[page]);
  const searchPage = (!isTizenStandalone&&page === 'Live TV') || page === 'Discover' || page === 'Library' || page === 'Progress' || page === 'Achievements';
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
  useEffect(()=>{
    // Slash is a browsing shortcut, not a reason to interrupt editing a URL,
    // a recovery key, or text in an open dialog.
    const onKey=(event:KeyboardEvent)=>{
      if(event.key!=='/'||event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||
        document.querySelector('dialog[open]')||event.target instanceof HTMLElement&&
        (event.target.isContentEditable||event.target.closest('input,textarea,select,[role=textbox]')))return;
      const field=document.querySelector<HTMLInputElement>('.search input');
      if(field&&field.getClientRects().length){event.preventDefault();field.focus();field.select();}
    };
    document.addEventListener('keydown',onKey);return()=>document.removeEventListener('keydown',onKey);
  },[]);
  useEffect(() => {
    const query=catalogQuery,filter=catalogFilter;
    const controller = new AbortController(); let live = true; catalogRequest.current++; setLoading(true); setCatalogError('');
    catalogSignal.current=controller.signal;
    // Rows stay on screen while the same view reloads (typing, filters, refresh); moving between browsing and search starts clean.
    const searching = Boolean(query.trim()); if (searching !== catalogSearching.current) { catalogSearching.current = searching; setCatalogs([]); }
    // Until the first new row lands, the rows on screen belong to the previous request and must not load further pages.
    const fresh: CatalogRow[] = []; staleRows.current = true; setCatalogsStale(true);
    const current = () => { if (staleRows.current) { staleRows.current = false; setCatalogsStale(false); } };
    const selection = catalogSelection(addons,query.trim(),filter);
    if(isTizenStandalone)selection.sort((a,b)=>Number(b.catalog.id==='popular')-Number(a.catalog.id==='popular'));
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
    const timer = setTimeout(async () => { const results = await Promise.allSettled(selection.map(async ({addon,catalog},index) => {
      if(isTizenStandalone&&!searching&&catalog.id!=='popular'){
        await new Promise(resolve=>setTimeout(resolve,filter!=='All'?Math.floor(index/3)*400: addon.manifest.id===titles.manifest.id?300:900));
        if(!live)return;
      }
      const raw = await loadCatalog(addon,catalog,query.trim(),0,controller.signal);
      const row = !isTizenStandalone&&!searching&&isRomanianRow(raw)?prepareRomanianRow(raw,romanianScope,addons):raw;
      if (live) { fresh.push(row); if (!searching) answered.set(row.key,row); scheduleFlush(); }
    })); if (!live) return; if (flush) { clearTimeout(flush); flush = undefined; } current();
      // Nothing answered (offline, or the TV service still starting): keep last visit's rows rather than an empty home.
      if (!fresh.length) {
        const saved=searching||!keys.length?[]:cachedHomeRows(addons);
        setCatalogs(previous=>searching?[]:offlineRows(keys,previous,saved));
      }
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
  },[addons,catalogQuery,catalogFilter,refresh,romanianScope]);

  const searchText=page==='Live TV'?liveQuery:page==='Progress'?progressQuery:page==='Achievements'?achievementsQuery:query;
  function changeSearch(value:string){
    if(value.trim()!==searchText.trim())window.scrollTo({top:0,behavior:'instant'});
    setCollectionKey(undefined);
    if(page==='Live TV'){setLiveQuery(value);return;}
    if(page==='Progress'){setProgressQuery(value);return;}
    if(page==='Achievements'){setAchievementsQuery(value);return;}
    setQuery(value);
    if(page==='Library')return;
    if(value.trim()){
      if(page!=='Discover')pageScroll.current.Discover=0;
      setPage('Discover');
      if(!query.trim()||page!=='Discover'){setFilter('All');setGenre('All genres');}
    }
  }
  function resetBrowse(){
    setCollectionKey(undefined);
    setFilter('All');
    setGenre('All genres');
    setQuery('');
    if(page==='Library'){setLibraryStatus('all');setResumeOnly(false);}
    window.scrollTo({top:0,behavior:'instant'});
  }
  function closeKeyboard() {setTvKeyboard(false);requestAnimationFrame(()=>{const typed=searchText;(typed.trim()?document.querySelector<HTMLElement>('.page-content .poster-card,.live-tv-channel-select,.progress-row,.progress-movie,.ach-next-title')??document.querySelector<HTMLElement>('.page-content button'):document.querySelector<HTMLElement>('nav button.active'))?.focus();});}
  const toggleSave=useCallback((meta:Meta) => {
    const index=storedLibrary.findIndex(m=>sameTitle(m,meta));
    if(index<0){
      setLibrary(previous=>previous.some(m=>sameTitle(m,meta))?previous:[...previous,meta]);
      notify(`${meta.name} added to Watch later`);
      return;
    }
    const removed=storedLibrary.filter(m=>sameTitle(m,meta));
    setLibrary(previous=>previous.filter(m=>!sameTitle(m,meta)));
    notify(`${meta.name} removed from Watch later`,()=>setLibrary(current=>{
      const restore=removed.filter(item=>!current.some(m=>sameTitle(m,item)));
      return [...current.slice(0,index),...restore,...current.slice(index)];
    }));
  },[setLibrary,storedLibrary]);
  const updateSavedMetadata=useCallback((original:Meta,updated:Meta) => {
    setLibrary(previous => previous.some(m => sameTitle(m,original) || sameTitle(m,updated))
      ? updateTitle(previous.map(m => m.id === original.id && m.type === original.type ? updated : m),updated)
      : previous);
  },[setLibrary]);
  const rememberProgressMetadata=useCallback((meta:Meta) => {
    if (!(isTizenStandalone&&meta.type==='movie')&&(!meta.videos?.length || meta.metadataPartial)) return;
    setProgressMetadata(previous => {
      const existing = previous.find(item => sameTitle(item,meta));
      if (existing && existing.id === meta.id && existing.metadataFetchedAt === meta.metadataFetchedAt && (existing.videos?.length ?? 0) === (meta.videos?.length??0)) return previous;
      return [...previous.filter(item => !sameTitle(item,meta)),meta];
    });
  },[]);
  const cardActions=(rowKey:string|undefined,meta:Meta)=>rowKey==='continue'&&!isTizenStandalone
    ?{onRemove:()=>removeFromContinue(meta),removeLabel:'Remove '+meta.name+' from Continue watching',onInfo:()=>{detailRef.current?.open(meta,{rowKey});},onToggleSave:()=>toggleSave(meta),onToggleWatched:()=>void toggleCardWatched(meta)}
    :{onToggleSave:()=>toggleSave(meta),onToggleWatched:()=>void toggleCardWatched(meta)};
  function removeAddon(addon:Addon) { const index = addons.findIndex(a => a.manifest.id === addon.manifest.id); setAddons(previous => previous.filter(a => a.manifest.id !== addon.manifest.id)); notify(`${addon.manifest.name} removed`,() => setAddons(previous => previous.some(a => a.manifest.id === addon.manifest.id) ? previous : [...previous.slice(0,index),addon,...previous.slice(index)])); }
  async function install(input = installUrl) { setInstalling(true); setInstallError(''); try { const url = manifestUrl(input); const manifest = validateManifest(await getJson(url)); if (addons.some(a => a.manifest.id === manifest.id)) throw new Error('This extension is already installed.'); setAddons(previous => [...previous,{url,manifest,enabled:true}]); setInstallUrl(''); notify(`${manifest.name} installed`); } catch (e) { setInstallError(e instanceof Error ? e.message : 'Installation failed. Check the URL and CORS support.'); } finally { setInstalling(false); } }
  function exportFile() { const blob = new Blob([JSON.stringify(exportLibrary(library,addons),null,2)],{type:'application/json'}); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = `hasimio-library-${new Date().toLocaleDateString('sv-SE')}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(link.href),1000); notify(`Exported ${library.length} saved title${library.length === 1 ? '' : 's'}`); }
  async function importFile(file?: File) { if (!file) return; try { if (file.size > 10*1024*1024) throw new Error('Choose a Hasimio library export smaller than 10 MB.'); const parsed = parseLibrary(await file.text()); const incomingTitles = mergeTitleList(parsed.library,parsed.watchLater).items; const merged = mergeLibrary({library,addons},{library:incomingTitles,addons:parsed.addons}); setLibrary(previous => mergeLibrary({library:previous,addons:[]},{library:merged.library,addons:[]}).library); setAddons(previous => mergeLibrary({library:[],addons:previous},{library:[],addons:merged.addons}).addons); notify(`Imported ${merged.added.titles} title${merged.added.titles === 1 ? '' : 's'} and ${merged.added.addons} extension${merged.added.addons === 1 ? '' : 's'}`); } catch (e) { notify(e instanceof Error ? e.message : 'Could not import this library.'); } }
  function refreshCalendar() {setCalendarRefresh(Date.now());}
  // A page for rows that have since been replaced is dropped as "nothing new", not as a failed load.
  const more=useCallback(async (row:CatalogRow,browseSignal?:AbortSignal)=>{
    if(staleRows.current||cachedRow(row))return [];
    const request=catalogRequest.current;
    const pending=request+':'+row.key;
    if(morePending.current.has(pending))return undefined;
    morePending.current.add(pending);
    const signal=catalogSignal.current;
    try{
      if(isRomanianRow(row)&&row.romanian){
        const lifecycle=romanianLifecycle.current;
        if(!signal||!lifecycle||lifecycle.signal.aborted||row.romanian.scope!==romanianScope.id)return [];
        const bounded=AbortSignal.any([signal,lifecycle.signal,...(browseSignal?[browseSignal]:[])]);
        const next=await scanRomanianRow(row,romanianScope,addons,bounded);
        if(bounded.aborted||request!==catalogRequest.current)return [];
        const known=new Set(row.items.map(item=>item.id));
        const added=next.items.filter(item=>!known.has(item.id));
        setCatalogs(previous=>previous.map(current=>current===row?next:current));
        return added;
      }
      const next=await loadCatalog(row.addon,row.catalog,catalogQuery,row.skip,signal);
      if(signal?.aborted||request!==catalogRequest.current)return [];
      const known=new Set(row.items.map(item=>progressKey(item.type,item.id)));
      const added=next.items.filter(item=>!known.has(progressKey(item.type,item.id)));
      setCatalogs(previous=>previous.map(current=>{
        if(current.key!==row.key||current.skip!==row.skip)return current;
        const items=isWebOS&&!isTizenStandalone?next.items.slice(0,30):isAndroidArm32?next.items:
          [...new Map([...current.items,...next.items].map(item=>[progressKey(item.type,item.id),item])).values()];
        return {...next,items,hasMore:next.hasMore&&added.length>0};
      }));
      return added;
    }catch{
      return !signal?.aborted&&request===catalogRequest.current?undefined:[];
    }finally{
      morePending.current.delete(pending);
    }
  },[catalogQuery,addons,romanianScope]);
  // IMDb numbers anime differently, so a saved or started IMDb entry stays as it is rather than losing that progress.
  const startedTitles=useMemo(()=>new Set(Object.entries(history).map(([key,entry])=>entry.titleKey??key)),[history]);
  const savedKeys=useMemo(()=>titleKeySet(library),[library]);
  const saved=useCallback((meta:Meta)=>hasTitleKey(savedKeys,meta),[savedKeys]);
  const keepImdbTitle=useCallback((meta:Meta)=>startedTitles.has(progressKey(meta.type,meta.id))||savedKeys.has(`${meta.type}:${meta.id}`),[startedTitles,savedKeys]);
  const knownAnime=useMemo(()=>[...progressMetadata,...library,...catalogs.flatMap(c=>c.items)].filter(m=>m.category==='anime'&&m.seriesKeys),[progressMetadata,library,catalogs]);
  const shelfTitles=useCallback((items:Meta[])=>groupAnimeSeries(mergeImdbAnime(items,knownAnime,keepImdbTitle)),[knownAnime,keepImdbTitle]);
  const allGenres=useMemo(()=>{
    const titles=page==='Library'?library:[...library,...(catalogs.length?catalogs.flatMap(c=>c.items):demo),...openFilms];
    return [...new Set(titles.flatMap(m=>m.genres??[]))].sort();
  },[page,catalogs,library]);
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
      if(!setWatched([target],!finished))return watchSaveError();
      if(isTizenStandalone&&!finished)rememberProgressMetadata(meta);
      if(unlockedNow.length){
        const earned=unlockedNow[0];
        const extra=unlockedNow.length>1?` (+${unlockedNow.length-1} more)`:'';
        notify(`${earned.isGrand?'Grand Achievement':'Achievement'} unlocked · ${earned.achievementName} (${earned.title})${extra}`,()=>{if(!restoreProgress(before))watchSaveError();});
      }else{
        notify(`${meta.name} marked as ${!finished?'watched':'unwatched'}`,()=>{if(!restoreProgress(before))watchSaveError();});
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
      if(!setWatched(targets,false))return watchSaveError();
      notify(`${meta.name} marked as unwatched`,()=>{if(!restoreProgress(before))watchSaveError();});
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
    const plan=seriesCardWatchPlan(full);
    if(plan.kind==='unreleased'){
      notify('No released episodes are known for '+meta.name+'. Try again when an episode is available.',undefined,'info');return;
    }
    const current=playbackHistory();
    const targets:WatchTarget[]=plan.kind==='episodes'
      ?plan.episodes.map(v=>({key:progressKey(full.type,v.id),titleKey:progressKey(full.type,full.id),videoId:v.id,episodeLabel:episodeLabel(full,v)})).filter(target=>!current[target.key]?.completed)
      :[{key,titleKey:key,videoId:meta.id}];
    if(!targets.length)return;
    const before=Object.fromEntries(targets.map(target=>[target.key,current[target.key]]));
    const unlockedNow=newlyUnlockedAchievements(current,[meta.id],knownTitles);
    if(!setWatched(targets,true))return watchSaveError();
    if(unlockedNow.length){
      const earned=unlockedNow[0];
      const extra=unlockedNow.length>1?` (+${unlockedNow.length-1} more)`:'';
      notify(`${earned.isGrand?'Grand Achievement':'Achievement'} unlocked · ${earned.achievementName} (${earned.title})${extra}`,()=>{if(!restoreProgress(before))watchSaveError();});
    }else{
      notify(`${meta.name} marked as watched`,()=>{if(!restoreProgress(before))watchSaveError();});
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
  const fittedLibrary=page==='Library'&&!isWebOS&&!isAndroidTV;
  const continueItems = useMemo(() => continueWatching(history,knownTitles,fittedLibrary?knownTitles.length:20,hiddenContinue),[history,knownTitles,hiddenContinue,fittedLibrary]);
  const continueRow = useMemo(() => query.trim() || (page==='Library'&&!fittedLibrary&&libraryStatus!=='all') ? [] : [{title:'Continue watching',key:'continue',items:page === 'Library' ? continueItems.filter(saved) : continueItems}].filter(row => row.items.length),[query,page,continueItems,saved,libraryStatus,fittedLibrary]);
  const watchLaterRow = useMemo(() => {
    if (query.trim() || page !== 'Discover' || !library.length) return [];
    const items = [...library].reverse().filter(meta => !continueItems.some(c => sameTitle(c,meta)) && (preferences.showWatchedInDiscover || !isFinishedProgress(cardProgress(meta))));
    return items.length ? [{title:'Watch later',key:'watch-later',items}] : [];
  },[query,page,library,continueItems,preferences.showWatchedInDiscover,cardProgress]);
  const newThisWeekRow = useMemo(() => {
    if (query.trim() || page !== 'Discover') return [];
    const now = Date.now(), weekAgo = now - 7 * 86400 * 1000;
    const recent = library
      .map(meta => ({meta:cardMetadata.get(progressKey(meta.type,meta.id))??meta, latest:Math.max(0,...datedVideos(cardMetadata.get(progressKey(meta.type,meta.id))??meta).map(v => releaseTime(v.released)??0).filter(t => t >= weekAgo && t <= now))}))
      .filter(entry => entry.latest > 0 && !continueItems.some(c => sameTitle(c,entry.meta)))
      .sort((a,b) => b.latest - a.latest)
      .map(entry => entry.meta);
    return recent.length ? [{title:'New this week',key:'new-this-week',source:'In your library',items:recent}] : [];
  },[query,page,library,cardMetadata,continueItems,clockTick]);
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
  const home = page === 'Discover' && !query.trim() && filter === 'All' && genre==='All genres';
  const allRows:DiscoverRow[] = useMemo(() => page === 'Library' ? [...continueRow,...localRows] : home ? discoverLayout([...continueRow,...watchLaterRow,...newThisWeekRow,...topTenRow,...becauseRows,...catalogs,...localRows],affinity) : [...continueRow,...watchLaterRow,...newThisWeekRow,...becauseRows.slice(0,1),...topTenRow,...becauseRows.slice(1),...topRow,...catalogs,...localRows],[page,home,continueRow,watchLaterRow,localRows,newThisWeekRow,topTenRow,becauseRows,catalogs,affinity,topRow]);
  const collectionRow=(page==='Discover'||page==='Library')?allRows.find(row=>(row.key||row.title)===collectionKey):undefined;
  const rows=useMemo(()=>collectionRow?[collectionRow]:allRows,[collectionRow,allRows]);
  // The billboard features a popular title with wide artwork (featured.ts); the starter pick only covers offline use.
  // Search results and filtered catalogs are not candidates, so the pick survives a search.
  const featuredRows = useMemo(() => !catalogQuery && catalogFilter === 'All' ? catalogs : [],[catalogs,catalogQuery,catalogFilter]);
  const rawFeatured = useMemo(() => featuredCandidates(featuredRows),[featuredRows]);
  const eligibleFeatured = useMemo(() => {
    if (preferences.showWatchedInDiscover) return rawFeatured;
    const unwatched = rawFeatured.filter(meta => !isFinishedProgress(cardProgress(meta)));
    return unwatched;
  },[rawFeatured,preferences.showWatchedInDiscover,cardProgress]);
  const starterFeature = !loading && !catalogs.some(row=>row.items.length) && !catalogQuery && catalogFilter==='All';
  const featuredChoice = useFeatured(starterFeature?demo:eligibleFeatured);
  const chosenFeature = featuredChoice.featured;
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
  const showHero = page === 'Discover' && !collectionRow && !query.trim() && filter === 'All' && genre==='All genres' && !tvKeyboard;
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
  const heroElement = featured ? <Hero desktop={desktop} slides={featuredChoice} featured={featured} progressOf={cardProgress} label={starterFeature?()=> 'Starter pick':mediaLabel} saved={saved} onPlay={meta => detailRef.current?.open(meta,{play:preferences.directPlay,rowKey:undefined})} onInfo={meta => detailRef.current?.open(meta,{rowKey:undefined})} onToggleSave={toggleSave}/> : <section className={`hero hero-placeholder${isWebOS ? '' : ' billboard'}`} aria-hidden="true"/>;
  const spotlightKey = showHero && featured ? `${featured.type}:${featured.id}` : '';
  const filtered = useCallback((items:Meta[]) => shelfTitles(items).filter(meta =>
    progressKey(meta.type,meta.id)!==spotlightKey &&
    (filter==='All'||mediaLabel(meta)===(filter==='Movies'?'Movie':filter)) &&
    (genre==='All genres'||meta.genres?.includes(genre))
  ),[shelfTitles,spotlightKey,filter,genre]);
  // The rows as shown. Top 10 keeps its ranking (the billboard's title stays in it); the spotlight title and, in
  // Popular movies, the Top 10 are not repeated in the shelves below. On Discover's browse rows a title shows once,
  // in the first row that has it near the start, while Continue watching, Watch later and Top 10 keep theirs.
  const rowItems = useCallback((row:DiscoverRow,items = row.items) => row.key === 'top-10' ? items
    : (row.key==='continue'&&showHero?shelfTitles(items):filtered(items)).filter(m =>
        (!(popularMovies && row.key === popularMovies.key && !collectionRow) || !topTenKeys.has(m.type+':'+m.id)) &&
        (!hideWatchedInDiscover || row.key === 'continue' || row.key === 'watch-later' || !isFinishedProgress(cardProgress(m)))
      ),[filtered,popularMovies,collectionRow,topTenKeys,hideWatchedInDiscover,cardProgress,showHero,shelfTitles]);
  const keepRepeats = useCallback(({row}:{row:DiscoverRow}) => row.key === 'top-10' || row.key === 'continue' || isRomanianRow(row) || page !== 'Discover' || !!query.trim() || !!collectionRow,[page,query,collectionRow]);
  const ignoreRepeats = useCallback(({row}:{row:DiscoverRow}) => row.key === 'watch-later',[]);
  const browsing=page==='Library'||page==='Discover';
  const shownRows = useMemo(() => !browsing?[]:withoutRepeats(rows.map(row => ({row,ranked:row.key === 'top-10',items:rowItems(row)})),{keep:keepRepeats,ignore:ignoreRepeats}).filter(({row,items}) => items.length || (page==='Discover'&&!query.trim()&&isRomanianRow(row))),[browsing,rows,rowItems,keepRepeats,ignoreRepeats,page,query]);
  // React remounts the shelves when the collection key changes. The TV
  // remote needs a real focused control immediately, not a BODY between
  // screens. Retain the exact source row key (titles can repeat).
  React.useLayoutEffect(()=>{
    const request=collectionFocus.current;
    if(!isTizenStandalone||!request)return;
    collectionFocus.current=undefined;
    if(page!=='Discover'||(request.mode==='open'?collectionKey!==request.key:!!collectionKey))return;
    const active=document.activeElement;
    if(active&&active!==document.body&&active!==document.documentElement&&active!==request.focus&&active.isConnected)return;
    const shelf=Array.from(document.querySelectorAll<HTMLElement>('.media-shelf[data-shelf-key]'))
      .find(element=>element.dataset.shelfKey===request.key);
    const target=shelf?.querySelector<HTMLElement>(request.mode==='open'?'.shelf-back':'.shelf-heading-button')
      ??document.querySelector<HTMLElement>('.sidebar button.nav-item.active');
    // Keep the original browsing scroll when the same shelf is still there.
    // If remote metadata rearranged it, reveal the control rather than leave
    // the focus offscreen. Do not steal focus on later catalog refreshes.
    window.scrollTo({top:request.mode==='open'?0:request.scroll,behavior:'instant'});
    target?.focus({preventScroll:true});
    if(target&&shelf){
      const rect=target.getBoundingClientRect();
      const pinned=document.querySelector<HTMLElement>('.hero.tv-spotlight');
      const top=request.mode==='return'&&pinned?Math.max(0,pinned.getBoundingClientRect().bottom+8):8;
      if(rect.top<top)window.scrollBy(0,rect.top-top);
      else if(rect.bottom>innerHeight-8)window.scrollBy(0,rect.bottom-innerHeight+8);
    }
  },[page,collectionKey]);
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
    if(!navigating && name===page && (page==='Discover'||page==='Library') && (collectionKey||query||filter!=='All'||genre!=='All genres'||(page==='Library'&&(libraryStatus!=='all'||resumeOnly)))){resetBrowse();return;}
    if (!navigating && name === page && !collectionKey && !query && !progressQuery && !liveQuery && !achievementsQuery && filter === 'All' && genre === 'All genres') {
      window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
      return;
    }
    pageScroll.current[page]=collectionKey||query||filter!=='All'||genre!=='All genres'?0:window.scrollY;
    if(!pageScroll.current[page]){
      delete visibleCounts.current[page];
      if(page==='Library')delete visibleCounts.current.libraryGrid;
    }
    startNavigation(()=>{
      setPage(name);setResumeOnly(false);setCollectionKey(undefined);setQuery('');setLiveQuery('');setProgressQuery('');setAchievementsQuery('');setFilter('All');setGenre('All genres');setLibraryStatus('all');
    });
  };
  const collection=shownRows.find(item=>item.row.key==='library')?.items??[];
  const toResume=shownRows.find(item=>item.row.key==='continue')?.items??[];
  const resuming=resumeOnly&&toResume.length>0;
  const libraryView=resuming?toResume:collection;
  const browseTools={
    query:query.trim(),filter,genre,genres:allGenres,loading,
    onFilter:(name:string)=>{setCollectionKey(undefined);setFilter(name);window.scrollTo({top:0,behavior:'instant'});},
    onGenre:(name:string)=>{setGenre(name);window.scrollTo({top:0,behavior:'instant'});},
    cardSize:topNavigation?cardSize:undefined,onRefresh:()=>setRefresh(n=>n+1),
    library:page==='Library'?{
      count:library.length,sort:librarySort,status:libraryStatus,
      resumeCount:fittedLibrary?toResume.length:0,resuming,onResume:()=>{setLibraryStatus('all');setResumeOnly(!resuming);},
      onSort:setLibrarySort,onStatus:(status:LibraryStatus)=>{setResumeOnly(false);setLibraryStatus(status);},onExport:exportFile,onImport:importFile,
    }:undefined,
  };
  return <PosterTitlesBelow.Provider value={preferences.showTitlesBelowPosters}><div className={`app-shell${topNavigation ? ' top-nav-layout' : ''}${billboard ? ' has-billboard' : ''}${desktop?' desktop-layout':''}`}><DesktopTitleBar/>
    <MobileNavigation page={page} onNavigate={navigate}/>
    {desktop&&<DesktopRail count={library.length} page={page}
      onNavigate={navigate} syncLabel={syncLabel} syncState={sync.state} version={appVersion}/>}
    {!topNavigation && <aside className="sidebar"><a className="brand" href="#" onClick={e => {e.preventDefault();setPage('Discover');}}><BrandMark/>hasimio</a><nav aria-label="Main">{[{name:'Discover',icon:Compass},{name:'Live TV',icon:Tv,short:'Live'},{name:'Library',icon:Bookmark},{name:'Progress',icon:BarChart3,short:'Stats'},{name:'Achievements',icon:Trophy,short:'Awards'},{name:'Calendar',icon:CalendarDays},{name:'Extensions',icon:Puzzle,short:'Add-ons'},{name:'Sync devices',icon:MonitorSmartphone,short:'Sync'},{name:'Settings',icon:SettingsIcon}].map(({name,icon:Icon,short}) => <button key={name} aria-label={name} aria-current={page===name||page==='Actor'&&name==='Discover'?'page':undefined} className={`nav-item ${(page === name||page==='Actor'&&name==='Discover') ? 'active' : ''}`} onClick={()=>navigate(name)}><Icon size={20}/><span data-short={short}>{isTizenStandalone&&name==='Live TV'?'Direct playback':name}</span>{name === 'Library' && library.length > 0 && <small>{library.length}</small>}</button>)}</nav><div className="sidebar-bottom"><button className="profile-switch" aria-label="Switch profile" onClick={()=>{deviceSync.capture();requestProfilePicker();location.reload();}}><span className={"profile-avatar profile-color-"+(currentProfile()?.color??0)} aria-hidden="true">{currentProfile()?.name.slice(0,1).toUpperCase()}</span><span className="profile-switch-label">{currentProfile()?.name??"My profile"}<small>Switch profile</small></span></button><button className={`sync-status ${sync.state}`} onClick={() => setPage('Sync devices')}><i aria-hidden="true"/>{syncLabel}</button><div className="version">HASIMIO <span>{editionLabel(isTizenStandalone,appVersion)}</span></div></div></aside>}
    <main data-page={page} aria-busy={navigating}>{navigating&&<div className="navigation-progress" role="status" aria-label="Opening page"/>}<header ref={topbarRef} className={`topbar${billboard ? ' over-art' : ''}`}>
      {!desktop&&<a className="topbar-brand" href="#" aria-label="Hasimio home" onClick={e=>{e.preventDefault();navigate('Discover');pageScroll.current.Discover=0;window.scrollTo({top:0,behavior:'instant'});}}>
        <BrandMark/>
      </a>}
      {desktop&&browsing&&<DesktopBrowseTools key={page} {...browseTools}/>}
      {!(isTizenStandalone&&(page==='Live TV'||page==='Settings'))&&<SearchBox page={page} value={searchText} onChange={changeSearch}/>}
      {desktop&&!browsing&&page!=='Sync devices'&&<button className="desktop-sync" title={syncLabel} onClick={()=>navigate('Sync devices')}><MonitorSmartphone size={17}/>Sync devices</button>}
    </header>
    {billboard && heroElement}
    <div className={`page-content${billboard ? ' after-billboard' : ''}${page==='Live TV'?' guide-page':''}`}>
      {page!=='Settings'&&page!=='Extensions'&&page!=='Calendar'&&page!=='Progress'&&page!=='Library'&&<UpdateBanner state={update}/>}
      {libraryIssue&&<div role="alert" className="storage-warning">{libraryIssue}{retryLibrary&&<button className="button secondary" onClick={retryLibrary}>Retry</button>}</div>}
      {addonsIssue&&<div role="alert" className="storage-warning">{addonsIssue}{retryAddons&&<button className="button secondary" onClick={retryAddons}>Retry</button>}</div>}
      {isWebOS && tvKeyboard && searchPage && <SearchKeyboard value={searchText} onChange={changeSearch} onDone={closeKeyboard}/>}
      {isWebOS && showHero && (featured || loading) && heroElement}
      {(page === 'Discover' || page === 'Library') && <>
      {desktop?<DesktopBrowseHeading {...browseTools}/>:<BrowseControls key={page} {...browseTools}/>}
      {!addons.some(a => a.manifest.id === titles.manifest.id) && page === 'Discover' && <div className="source-banner"><span className="small-puzzle"><Puzzle size={18}/></span><p><strong>Make room for more.</strong> Add Hasimio Titles for live movie and series catalogs. Featured picks below are a starter selection.</p><button onClick={() => setAddons(previous => replaceCinemeta(previous))}>Add catalog<ArrowUpRight size={15}/></button></div>}{installError && page === 'Discover' && <p className="error" role="alert">{installError}</p>}{catalogError && page === 'Discover' && <p className="error" role="alert">{catalogError}</p>}
      {loading && page === 'Discover' && !shownRows.length && <div className="shelf-placeholder" role="status" aria-label={query.trim()?'Searching titles':'Loading catalogs'}><i/><i/><i/><i/><i/><i/></div>}
      {/* Actors follow the best title matches; once the search settles with no such row (an actor's name, say), they lead.
          Until then they wait, so they never show first and then jump below Top results as it lands. */}
      {page==='Discover'&&query.trim()&&!topShown&&!loading&&settledQuery===query.trim()&&<ActorSearch query={query.trim()} onSelect={openActor}/>}
      {fittedLibrary?<section className="library-workspace" aria-label="Saved titles">
        {desktop&&library.length>0&&<div className="collection-tools">
          <div className="collection-tabs" role="group" aria-label="Watch status">
            {([['all','All saved'],['watching','Watching'],['unstarted','Not started'],['finished','Finished']] as const).map(([id,label])=>
              <button type="button" key={id} aria-pressed={!resuming&&libraryStatus===id} onClick={()=>browseTools.library?.onStatus(id)}>{label}</button>)}
          </div>
          {resuming?<span className="library-resuming">Last watched first</span>:
            <select aria-label="Library order" value={librarySort} onChange={event=>setLibrarySort(event.target.value as LibrarySort)}>
              <option value="added">Recently added</option><option value="watched">Last watched</option>
              <option value="name">Title A–Z</option><option value="year">Release year</option>
            </select>}
        </div>}
        {libraryView.length>0?<PagedCollection items={libraryView} position={libraryPosition.current} size={cardSize} wide={resuming} captions={preferences.showTitlesBelowPosters}
          label="titles" className="shelf-grid" viewKey={JSON.stringify([resuming,query,filter,genre,librarySort,libraryStatus])}>
          {meta=>resuming
            ?<WideCard key={meta.type+':'+meta.id} meta={meta} saved plays={!isTizenStandalone&&preferences.directPlay} progress={cardProgress(meta)} still={episodeStill(meta)}
              onClick={()=>detailRef.current?.open(meta,{rowKey:'continue',play:!isTizenStandalone&&preferences.directPlay})} {...cardActions('continue',meta)}/>
            :<Poster key={meta.type+':'+meta.id} meta={meta} saved hideSavedMark progress={cardProgress(meta)}
              onClick={()=>detailRef.current?.open(meta,{rowKey:'library'})} {...cardActions('library',meta)}/>}
        </PagedCollection>:<BrowseEmpty emptyLibrary={!library.length} failed={false} onDiscover={()=>navigate('Discover')} onReset={resetBrowse} onRetry={()=>setRefresh(n=>n+1)}/>}
      </section>:<ProgressiveList key={page+':'+(collectionKey??'')+':'+filter+':'+genre+':'+!!query.trim()} items={shownRows} step={3} label="Show more shelves"
        initial={!query&&!collectionKey&&filter==='All'?visibleCounts.current[page]:0}
        onExpand={count=>{if(!query&&!collectionKey&&filter==='All')visibleCounts.current[page]=count;}}>
      {({row,ranked,items},index,shown) => {
        // The “All” home groups its rows under Movies, Series and Anime headings, each leading to its tab.
        const section = !collectionRow && row.section && row.section !== shown[index-1]?.row.section ? SECTION_TITLES[row.section] : undefined;
        const wrap = !!(collectionRow || (page === 'Library' && row.key !== 'continue') || query.trim());
        const wide = row.key === 'continue' && !wrap;
        const canBrowse = !collectionRow && !ranked && page === 'Discover';
        const choose = (meta:Meta) => {detailRef.current?.open(meta,{rowKey:row.key||row.title,play:row.key==='continue'&&!isTizenStandalone&&preferences.directPlay});};
        const romanian=isRomanianRow(row)?catalogs.find(c=>c.key===row.key)?.romanian:undefined;
        return <React.Fragment key={row.key || row.title}>{section && <div className="discover-section"><h2>{section.title}</h2>{section.tab && <button onClick={() => {browseTools.onFilter(section.tab!);}}>All {section.title.toLowerCase()}<ChevronRight size={16}/></button>}</div>}<MediaShelf key={romanian?romanian.scope:undefined} shelfKey={isTizenStandalone?(row.key||row.title):undefined} initialCount={row.key==='library'?visibleCounts.current.libraryGrid:undefined} onExpand={row.key==='library'?count=>{visibleCounts.current.libraryGrid=count;}:undefined} title={row.title} source={row.source===titles.manifest.name?undefined:row.source} expanded={!!collectionRow} variant={wide?'wide':ranked?'ranked':undefined} onBrowse={canBrowse?()=>{collectionScroll.current=window.scrollY;const key=row.key||row.title;if(isTizenStandalone)collectionFocus.current={mode:'open',key,focus:document.activeElement,scroll:collectionScroll.current};setCollectionKey(key);window.scrollTo({top:0,behavior:'instant'});}:undefined} onBack={collectionRow?()=>{if(isTizenStandalone)collectionFocus.current={mode:'return',key:row.key||row.title,focus:document.activeElement,scroll:collectionScroll.current};setCollectionKey(undefined);if(!isTizenStandalone)requestAnimationFrame(()=>window.scrollTo({top:collectionScroll.current,behavior:'instant'}));}:undefined} backLabel={page==='Library'?'Back to Library':'Back to Discover'} wrap={wrap} hasMore={row.hasMore&&!catalogsStale} availabilityMode={!!romanian}
          initialScan={!!romanian&&!catalogsStale&&romanian.checked===0}
          emptyMessage={romanian?!romanian.hasProviders?'No series sources enabled. Enable a series extension to check availability.':romanian.checked===0?(row.hasMore?'Checking which titles have sources.':'No titles currently available.'):romanian.unknown?(row.hasMore?'No sources found yet; some checks were unavailable.':'No sources found. Some checks were unavailable; refresh to try again.'):row.hasMore?'No sources found yet.':'No sources found for the titles checked. Try refreshing later.':undefined}
          onMore={async signal=>{const catalog=catalogs.find(c=>c.key===row.key);return catalog?!!await more(catalog,signal):false;}}>
          {items.map((meta,index) => wide
            ? <WideCard plays={!isTizenStandalone&&preferences.directPlay} key={meta.type+':'+meta.id} meta={meta} saved={saved(meta)} progress={cardProgress(meta)} still={episodeStill(meta)} onClick={() => choose(meta)} {...cardActions(row.key,meta)}/>
            : <Poster key={meta.type+':'+meta.id} rank={ranked ? index+1 : undefined} progress={cardProgress(meta)} meta={meta} saved={saved(meta)} hideSavedMark={row.key === 'library' || row.key === 'watch-later'} keepCaption={row.key === 'continue'} plays={row.key === 'continue' && !isTizenStandalone && preferences.directPlay} onClick={() => choose(meta)} {...cardActions(row.key,meta)}/>)}
        </MediaShelf>{row.key === 'top' && page === 'Discover' && !collectionRow && <ActorSearch query={query.trim()} onSelect={openActor}/>}</React.Fragment>;
      }}
      </ProgressiveList>}
      {!fittedLibrary&&(page==='Library'||!loading)&&!shownRows.length&&!(showHero&&featured)&&<BrowseEmpty
        emptyLibrary={page==='Library'&&!library.length} failed={page==='Discover'&&!!catalogError}
        onDiscover={()=>navigate('Discover')} onReset={resetBrowse} onRetry={()=>setRefresh(n=>n+1)}/>}
      </>}
      {page==='Actor'&&actor&&<ActorTitles person={actor} saved={saved} progressOf={cardProgress} onOpen={openTitle} onToggleSave={toggleSave} onToggleWatched={toggleCardWatched} onBack={()=>setPage('Discover')}/>}
      <React.Suspense fallback={<div className="loading" role="status"><LoaderCircle className="spin" size={17}/> Loading…</div>}>
      {page === 'Live TV' && (isTizenStandalone?<StandaloneDirect/>:<LiveTV query={liveQuery} setQuery={setLiveQuery}/>)}
      {page === 'Settings' && <Settings updateState={update}/>}
      {page === 'Sync devices' && (isTizenStandalone&&!globalThis.crypto?.subtle?<section className="settings-card"><h2>Sync unavailable on this TV</h2><p>The TV does not expose the secure cryptography required to pair your profile safely. Your library stays on this TV.</p></section>:<SyncDevices/>)}
      {page === 'Progress' && <Progress onImported={(items,message)=>{setProgressMetadata(previous=>[...previous,...items.map(englishMeta).filter(item=>!previous.some(meta=>meta.id===item.id&&meta.type===item.type))]);notify(message);}} searchQuery={progressQuery} onSearchChange={setProgressQuery} loading={progressLoading} onRefresh={()=>setProgressRefresh(value=>value+1)} history={history} titles={knownTitles} onOpen={openTitle} onDiscover={() => setPage('Discover')}/>}
      {page === 'Achievements' && <Achievements initialCount={visibleCounts.current.Achievements} onExpand={count=>{visibleCounts.current.Achievements=count;}} history={history} titles={knownTitles} onOpen={openTitle} onToggleWatched={toggleCardWatched} searchQuery={achievementsQuery} onSearchChange={setAchievementsQuery}/>}
      {page === 'Calendar' && <Calendar library={library} syncing={calendarLoading} onRefresh={refreshCalendar} onOpen={openTitle} onDiscover={() => setPage('Discover')}/>}
      </React.Suspense>
      {page === 'Extensions' && <><div className="section-intro"><h1>Extensions</h1><span className="count-label">{addons.filter(a => a.enabled&&standaloneAddonAvailable(a.url)).length} of {addons.length} active</span></div>{isTizenStandalone&&window.hasimioPlayer&&<section className="settings-card">
        <h2>TV peer search · Experimental</h2>
        <p>Search enabled extensions for public torrents. Providers receive title requests. When you press Play or Resume, Hasimio can connect immediately. Trackers and peers can see your IP address and the requested content hash. Only use media you have permission to access.</p>
        <button className="button secondary" type="button" aria-pressed={peers} onClick={togglePeerMode}>{peers?'Turn off peer search':'Turn on peer search'}</button>
        <p>Live providers are unverified. Browser access, available peers, file selection and TV codecs can limit playback.</p>
      </section>}{isWebOS&&<TVStoragePanel/>}{[['Catalogs & metadata',addons.filter(a=>a.manifest.resources.some(r=>(typeof r==='string'?r:r.name)==='catalog'||(typeof r==='string'?r:r.name)==='meta'))] as const,['Playback sources',addons.filter(a=>!a.manifest.resources.some(r=>(typeof r==='string'?r:r.name)==='catalog'||(typeof r==='string'?r:r.name)==='meta'))] as const].filter(([,items])=>items.length).map(([groupTitle,items])=><section className="extension-group" key={groupTitle}><h2 className="extension-group-heading">{groupTitle}</h2><div className="extension-list">{items.map(addon => {const logo=safeHttp(addon.manifest.logo);return <article className="extension-item" key={addon.manifest.id}><div className={`extension-logo ${addon.builtin ? 'orange' : ''}`}>{addon.builtin?<Film size={25}/>:<Puzzle size={25}/>}{logo&&<img key={logo} src={logo} alt="" loading="lazy" onError={e=>{e.currentTarget.style.display='none';}}/>}</div><div className="extension-info"><h3>{addon.manifest.name}<span>v{addon.manifest.version}</span></h3><p>{isTizenStandalone&&peerAddon(addon.url)?'Experimental peer search with Hasimio Player. Live availability unverified.':isTizenStandalone&&addon.url==='/api/extensions/torrentio/manifest.json'?'Direct links with an eligible account, or experimental peer search.':addon.manifest.description}</p><div className="resource-tags">{addon.manifest.resources.map(r => typeof r === 'string' ? r : r.name).map(r => <span key={r}>{r==='catalog'?'Catalogs':r==='meta'?'Details':r==='stream'?'Streams':r==='subtitles'?'Subtitles':r}</span>)}</div></div><div className="extension-controls"><span className="extension-state" aria-hidden="true">{isTizenStandalone&&peerAddon(addon.url)?(!peers?'Peer search off':addon.enabled?'Experimental':'Disabled'):!standaloneAddonAvailable(addon.url)?'Unavailable on Samsung':addon.enabled?'Enabled':'Disabled'}</span><button role="switch" disabled={!standaloneAddonAvailable(addon.url)} aria-checked={standaloneAddonAvailable(addon.url)&&addon.enabled} aria-label={`Enable ${addon.manifest.name}`} className={`switch ${standaloneAddonAvailable(addon.url)&&addon.enabled ? 'on' : ''}`} onClick={() => setAddons(previous => previous.map(a => a.manifest.id === addon.manifest.id ? {...a,enabled:!a.enabled} : a))}><span/></button>{!addon.builtin && <button className="icon-button" aria-label={`Remove ${addon.manifest.name}`} onClick={() => removeAddon(addon)}><Trash2 size={17}/></button>}</div></article>;})}</div></section>)}<section className="install-panel"><div className="extension-intro-icon"><Puzzle size={28}/></div><div><h3>Add an extension</h3><p>Paste a Stremio-compatible manifest URL. Only install sources you trust. They receive your catalog and playback requests.</p><form className="install-form" onSubmit={e => {e.preventDefault();install();}}><input type="url" required aria-label="Extension manifest URL" placeholder="https://your-extension.com/manifest.json" value={installUrl} onChange={e => setInstallUrl(e.target.value)}/><button className="button primary" disabled={installing}>{installing ? <LoaderCircle className="spin" size={17}/> : <Plus size={17}/>} Install extension</button></form>{installError && <p className="error" role="alert">{installError} The source must allow browser requests (CORS).</p>}</div></section>{!addons.some(a => a.manifest.id === titles.manifest.id) && <section className="recommended-extension"><div><h3>Hasimio Titles</h3><p>Hasimio’s own movie and series catalogs, built locally from IMDb’s public datasets, with Wikipedia movie posters and TVmaze series artwork and air dates.</p><a href="https://developer.imdb.com/non-commercial-datasets/" target="_blank" rel="noreferrer">About the IMDb datasets <ExternalLink size={13}/></a></div><button className="button secondary" onClick={() => setAddons(previous => replaceCinemeta(previous))}><Plus size={17}/> Add Hasimio Titles</button></section>}<p className="extension-footnote">{isTizenStandalone?'HTTPS playback uses the TV directly. Peer playback requires the separate Hasimio Player. Sources requiring browser challenges, private API keys or a channel proxy remain unavailable.':'Extensions connect to external services. Availability, content, and stream quality are managed by each provider. Torrent playback depends on available peers and codec support.'}</p></>}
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
      continueItems={isTizenStandalone?continueItems:undefined}
      onRemoveFromContinue={removeFromContinue}
      onUpdateMeta={updateSavedMetadata}
      onRememberProgressMetadata={rememberProgressMetadata}
      onOpenActor={openActor}
      onManageExtensions={manageExtensions}
      getBrowseRow={getBrowseRow}
    />
    <ToastHost/>
  </div></PosterTitlesBelow.Provider>;
}





