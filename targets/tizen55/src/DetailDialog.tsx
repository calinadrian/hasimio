import {useIdleScrollbar} from './use-idle-scrollbar';
import React,{forwardRef,useCallback,useEffect,useImperativeHandle,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {ArrowLeft,Bookmark,Check,ChevronLeft,ChevronRight,CircleCheck,Clapperboard,ListVideo,LoaderCircle,Play,Sparkles,Star,Tv,X} from 'lucide-react';
import type {PlayerEpisode} from './Player';
import type {EngineState} from './engine';
import type {PlayerSettings} from './preferences';
import {episodeHeading} from './player-utils';
import {type Addon,type Meta,type Stream,defaultEpisode,demoStreams,episodeLabel,releaseLabel,supports} from './media';
import {imdbAnimeCandidate,sameTitle} from './anime-series';
import {completeMetadata,findImdbAnime,kitsu,loadMetadata,needsMetadata} from './catalogs';
import {searchStreams,SOURCE_TIMEOUT_MS} from './stream-search';
import {playsThroughEngine,debridSnapshot,subscribeDebrid} from './debrid';
import {cachedStreams,forgetStreams,storeStreams,streamCacheKey,isCurrentStreamCacheKey} from './stream-cache';
import {backdropSources,posterSources,useImage} from './poster-artwork';
import {preferredQualityFor,qualityKind} from './preferences';
import {type CardProgress,type ProgressMap,type WatchTarget,episodesBefore,nextEpisodeToWatch,playbackHistory,progressKey,restoreProgress,savedProgress,setWatched} from './playback-progress';
import {rankSources,usableSource} from './stream-options';
import {subscribeTrackChanges,trackRevision} from './playback-tracks';
import {useQuickTrackInspection} from './source-inspection';
import {QUICK_PLAY_GRACE_MS,type PlaybackAttempt,type PlaybackStartup,playbackSourceKey,quickPlayDecision,recoverPlayback,nextRecoveryCandidate,beginPlayback,playbackStartupEvent,seederWaitBudget,type SeederWait} from './quick-play';
import {adjacentEpisodes} from './next-episode';
import {similarSource,similarTitles} from './recommendations';
import {playPeer} from './webos/companion-progress';
import {peerMode,isWebOS,isTizenStandalone} from './webos/platform';
import {isAndroidArm32,isAndroidTV} from './android/platform';
import {prefetchLiveSeeders,useLiveSeeders,withLiveSeeders} from './webos/live-seeders';
import Poster,{FeatureHorizon} from './Poster';
import {posterTitles} from './poster-registry';
import PosterImage from './PosterImage';
import MediaShelf from './MediaShelf';
import Description from './Description';
import EpisodeList from './EpisodeList';
import {isUpcomingEpisode,watchableEpisodes,hasWatchProgress} from './episode-watch';
import PlaybackLoading from './PlaybackLoading';
import StreamPicker,{type EpisodeWait} from './StreamPicker';
import {TitleCast,type Person} from './People';
import {notify,watchSaveError,setToastContainer} from './Toast';

const Player=React.lazy(()=>import('./Player'));
const TorrentPlayer=React.lazy(()=>import('./TorrentPlayer'));

function episodeRuntimeLabel(value:string|number|undefined){
  const n=typeof value==='number'?value:Number.parseInt(value??'',10);
  return Number.isFinite(n)&&n>0?`${n} min`:undefined;
}
function mediaLabel(meta:Meta){return meta.category==='anime'||meta.type==='anime'?'Anime':meta.type==='series'?'Series':'Movie';}

export type OpenTitleOptions={videoId?:string;play?:boolean;rowKey?:string};
export type DetailDialogHandle={
  open:(meta:Meta,options?:OpenTitleOptions)=>void;
  close:()=>void;
  isOpen:()=>boolean;
};
export type BrowseRowState={
  items:Meta[];
  hasMore:boolean;
  loadNext:(currentItems:Meta[])=>Promise<Meta|undefined>;
};
type Props={
  addons:Addon[];
  library:Meta[];
  history:ProgressMap;
  preferences:PlayerSettings;
  engine:EngineState;
  saved:(meta:Meta)=>boolean;
  keepImdbTitle:(meta:Meta)=>boolean;
  cardProgress:(meta:Meta)=>CardProgress|undefined;
  continueItems?:Meta[];
  onRemoveFromContinue?:(meta:Meta)=>void;
  onToggleSave:(meta:Meta)=>void;
  onToggleWatched:(meta:Meta)=>void;
  onUpdateMeta:(original:Meta,updated:Meta)=>void;
  onRememberProgressMetadata:(meta:Meta)=>void;
  onOpenActor:(person:Person)=>void;
  onManageExtensions:()=>void;
  getBrowseRow:(rowKey:string|undefined)=>BrowseRowState|undefined;
};

const DetailDialog=React.memo(forwardRef<DetailDialogHandle,Props>(function DetailDialog({
  addons,library,history,preferences,engine,
  saved,keepImdbTitle,cardProgress,continueItems,onRemoveFromContinue,
  onToggleSave,onToggleWatched,onUpdateMeta,onRememberProgressMetadata,
  onOpenActor,onManageExtensions,getBrowseRow,
},ref){
  const [selected,setSelected]=useState<Meta>();
  const [detailLoading,setDetailLoading]=useState(false);
  const [streams,setStreams]=useState<Stream[]>([]);
  const [streamLoading,setStreamLoading]=useState(false);
  const [streamsFor,setStreamsFor]=useState('');
  const [streamError,setStreamError]=useState('');
  const [streamRefresh,setStreamRefresh]=useState(0);
  const [episode,setEpisode]=useState<string>();
  const [queuedEpisode,setQueuedEpisode]=useState<string>();
  const [quickPlay,setQuickPlay]=useState<string>();
  const [queueTick,setQueueTick]=useState(0);
  const [sourcesOpen,setSourcesOpen]=useState(false);
  const sourceReturnScroll=useRef(0),sourceWasOpen=useRef(false);
  const sourceReturnQuality=useRef<string|undefined>(undefined);
  const actionThreshold=useRef(160);
  const [playback,setPlayback]=useState<PlaybackAttempt>();
  const [moreLike,setMoreLike]=useState<Meta[]>([]);
  const [browseRow,setBrowseRow]=useState<string>();
  const [browsing,setBrowsing]=useState(false);

  const dialog=useRef<HTMLDialogElement>(null);
  const playOnly=useRef(false);
  const opener=useRef<HTMLElement|null>(null);
  const fallbackOpener=useRef<HTMLElement|null>(null);
  const continueFocus=useRef<{original:Meta;adjacent?:Meta}|undefined>(undefined);
  const detailAbort=useRef<AbortController>(undefined);
  const detailCache=useRef(new Map<string,Meta>());
  const moreLikeCache=useRef(new Map<string,Meta[]>());
  const detailRequest=useRef(0);
  const provisionalEpisode=useRef<string>(undefined);
  const pinnedEpisode=useRef<string>(undefined);
  const streamRequest=useRef(0);
  const queuedSince=useRef<{id:string;at:number}>(undefined);
  const swarmWait=useRef<SeederWait|undefined>(undefined);
  const prefetched=useRef('');
  const prefetchWork=useRef<{controller:AbortController;timer:ReturnType<typeof setTimeout>}|undefined>(undefined);
  const sourceAccount=useSyncExternalStore(subscribeDebrid,debridSnapshot);
  const cancelPrefetch=useCallback(()=>{const work=prefetchWork.current;if(work){work.controller.abort();clearTimeout(work.timer);prefetchWork.current=undefined;}prefetched.current='';},[]);

  // Keep latest props in a ref so the imperative open() always sees fresh data without stale closures.
  const latest=useRef({addons,library,history,keepImdbTitle,onUpdateMeta,getBrowseRow});
  latest.current={addons,library,history,keepImdbTitle,onUpdateMeta,getBrowseRow};

  const playing=playback?.stream;

  const retryStreams=useCallback(()=>{cancelPrefetch();forgetStreams();setStreamRefresh(n=>n+1);},[cancelPrefetch]);

  // Open/close synchronously before paint so clicking a card shows the modal on the very first frame.
  useLayoutEffect(()=>{
    const element=dialog.current;
    if(!element)return;
    if(selected){
      if(!element.open)element.showModal();
      setToastContainer(element);
    }else{
      setToastContainer(null);
      if(element.open){
        element.close();
        // Samsung may recycle the originating poster after a shelf mutation.
        // Restore only after the actual modal closes, when the rest of the DOM
        // is no longer inert. Never accept BODY or an invisible old opener.
        if(isTizenStandalone){
          const original=opener.current,neighbour=fallbackOpener.current,identity=continueFocus.current;
          continueFocus.current=undefined;
          opener.current=null;fallbackOpener.current=null;
          const restore=()=>{
            if(dialog.current?.open||document.querySelector('dialog[open]'))return;
            const onScreen=(node:HTMLElement|null)=>!!node?.isConnected&&node.matches('button:not(:disabled),a[href],input:not(:disabled),[tabindex]')&&!!node.getClientRects().length;
            const first=(selector:string)=>Array.from(document.querySelectorAll<HTMLElement>(selector)).find(node=>onScreen(node))??null;
            // Continuing rows are virtualized: a node can be retained or recycled
            // for a different title. Resolve original / next by actual title as well.
            const resumeCards=identity?Array.from(document.querySelectorAll<HTMLElement>('main .poster-card.wide-card')).filter(onScreen):[];
            const match=(meta:Meta|undefined)=>meta?resumeCards.find(button=>{const title=posterTitles.get(button);return !!title&&sameTitle(meta,title);})??null:null;
            // No surviving card in its own row? Return to the stable current
            // sidebar item before considering a recommendation that can recycle.
            const navigation=first('.sidebar .nav-item[aria-current="page"]')??first('nav button[aria-current="page"]');
            for(const candidate of [identity?match(identity.original):original,identity?match(identity.adjacent):neighbour,navigation,first('main .poster-card'),first('main .hero button'),first('main button')]){
              if(!candidate||!onScreen(candidate))continue;
              candidate.focus({preventScroll:true});
              if(document.activeElement===candidate)return;
            }
          };
          restore();
          // A disappearing final Resume card can cause one late shelf commit
          // after modal close. Retry briefly only when focus was actually lost
          // in this same view, and stop on ANY subsequent user interaction.
          const page=document.querySelector('main')?.getAttribute('data-page');
          let interacted=false;
          const cancelRestore=()=>{interacted=true;};
          document.addEventListener('keydown',cancelRestore,true);
          document.addEventListener('pointerdown',cancelRestore,true);
          const retry=()=>{
            if(interacted||document.querySelector('main')?.getAttribute('data-page')!==page||dialog.current?.open||document.querySelector('dialog[open]'))return;
            if(document.activeElement===document.body||!document.activeElement?.isConnected)restore();
          };
          requestAnimationFrame(retry);
          setTimeout(retry,120);
          setTimeout(retry,270);
          setTimeout(()=>{document.removeEventListener('keydown',cancelRestore,true);document.removeEventListener('pointerdown',cancelRestore,true);},320);
        }
      }
    }
  },[Boolean(selected)]);
  useEffect(()=>()=>setToastContainer(null),[]);

  // Reset scroll position and header scroll state when opening a title or switching titles.
  const selectedKey=selected?selected.type+':'+selected.id:'';
  useLayoutEffect(()=>{
    const element=dialog.current;
    if(!element||!selectedKey)return;
    element.scrollTop=0;
    element.classList.remove('scrolled');
  },[selectedKey]);

  const closeDetail=useCallback(()=>{
    cancelPrefetch();detailAbort.current?.abort();
    detailRequest.current++;
    streamRequest.current++;
    setSelected(undefined);
    setPlayback(undefined);
    setQueuedEpisode(undefined);
    setQuickPlay(undefined);
    setBrowseRow(undefined);
    playOnly.current=false;
    setStreamsFor('');
    setToastContainer(null);
    // Other TV platforms retain their existing opener restoration behavior.
    if(!isTizenStandalone&&(isWebOS||isAndroidTV)){
      const back=opener.current;opener.current=null;
      requestAnimationFrame(()=>{if(back?.isConnected&&!dialog.current?.open)back.focus({preventScroll:true});});
    }
  },[]);

  const open=useCallback(async(meta:Meta,options?:OpenTitleOptions)=>{
    const {videoId,play=false,rowKey}=options??{};
    if(options&&'rowKey' in options)setBrowseRow(rowKey);
    const {addons:currentAddons,library:currentLibrary,history:currentHistory,keepImdbTitle:keepImdb,onUpdateMeta:updateMeta}=latest.current;
    cancelPrefetch();const request=++detailRequest.current;provisionalEpisode.current=undefined;pinnedEpisode.current=undefined;
    if(!dialog.current?.open){
      const origin=document.activeElement instanceof HTMLElement?document.activeElement:null;
      opener.current=origin;fallbackOpener.current=null;continueFocus.current=undefined;
      if(isTizenStandalone&&rowKey==='continue'&&origin?.matches('.poster-card.wide-card')){
        const shelf=origin.closest('.media-shelf,.paged-collection')??origin.parentElement;
        const cards=Array.from(shelf?.querySelectorAll<HTMLElement>('.poster-card.wide-card')??[]),i=cards.indexOf(origin);
        const adjacent=i>=0?(cards[i+1]??cards[i-1]):undefined;
        continueFocus.current={original:meta,adjacent:adjacent?posterTitles.get(adjacent):undefined};
      }
    }
    detailAbort.current?.abort();
    const controller=new AbortController();detailAbort.current=controller;
    const cacheKey=JSON.stringify([meta.type,meta.id,currentAddons.filter(a=>a.enabled).map(a=>[a.url,a.manifest.version])]);
    const savedMeta=currentLibrary.find(m=>sameTitle(m,meta));
    const cached=detailCache.current.get(cacheKey);
    const initial=cached??(savedMeta&&(!needsMetadata(savedMeta)||(savedMeta.videos?.length??0)>(meta.videos?.length??0))?savedMeta:meta);
    const initialEpisode=(videoId&&initial.videos?.some(v=>v.id===videoId)?videoId:undefined)??nextEpisodeToWatch(initial,currentHistory)??defaultEpisode(initial)?.id;
    setSelected(initial);setEpisode(initialEpisode);setQueuedEpisode(undefined);setQuickPlay(undefined);setPlayback(undefined);queuedSince.current=undefined;sourceReturnScroll.current=0;sourceWasOpen.current=false;setSourcesOpen(false);
    playOnly.current=play;if(play)pinnedEpisode.current=initialEpisode;
    const known=initial.type==='movie'||!!initialEpisode;
    if(play&&known)setQuickPlay(initialEpisode??initial.id);
    if(dialog.current){dialog.current.scrollTop=0;dialog.current.classList.remove('scrolled');}
    const refreshNeeded=needsMetadata(initial)||initial.type!=='movie'&&!initial.videos?.length;
    setDetailLoading(refreshNeeded);
    if(imdbAnimeCandidate(initial)&&!keepImdb(initial)&&currentAddons.some(a=>a.enabled&&a.manifest.id===kitsu.manifest.id)){
      setDetailLoading(true);
      const anime=await findImdbAnime(initial,controller.signal).catch(()=>undefined);
      if(request!==detailRequest.current)return;
      if(anime)return open({...anime,imdbIds:[initial.id]},{play});
      setDetailLoading(refreshNeeded);
    }
    if(!refreshNeeded)return;
    // An anime's opened season arrives before its other seasons. When no episode is chosen yet, its pick is
    // provisional: sources are searched at once, and the full list may still choose another (S1 E1, or where
    // you left off) unless you press Play or pick an episode first (confirmEpisode).
    const partial=(early:Meta)=>{
      if(request!==detailRequest.current)return;
      setSelected(early);
      const chosen=nextEpisodeToWatch(early,latest.current.history)??defaultEpisode(early)?.id;
      setEpisode(current=>{if(current)return current;provisionalEpisode.current=chosen;return chosen;});
    };
    const apply=(updated:Meta,first:boolean)=>{
      if(!updated.metadataError){
        detailCache.current.delete(cacheKey);detailCache.current.set(cacheKey,updated);
        if(detailCache.current.size>(isWebOS||isAndroidArm32?10:50))detailCache.current.delete(detailCache.current.keys().next().value!);
      }
      setSelected(updated);
      // A person may have chosen an episode from the partial list while the
      // complete metadata was in flight. Never replace or auto-start over it.
      const suggested=nextEpisodeToWatch(updated,latest.current.history)??defaultEpisode(updated)?.id;
      const autoResume=first&&play&&!known&&pinnedEpisode.current===undefined?suggested:undefined;
      if(autoResume)pinnedEpisode.current=autoResume;
      const pinned=pinnedEpisode.current,provisional=provisionalEpisode.current;
      setEpisode(current=>pinned??(current&&current!==provisional&&updated.videos?.some(v=>v.id===current)?current:suggested));
      if(autoResume)setQuickPlay(autoResume);
      updateMeta(meta,updated);
    };
    try{
      const updated=await loadMetadata(initial,currentAddons,controller.signal,partial);
      if(request!==detailRequest.current)return;
      apply(updated,true);
      // A quick, undated episode list: the page is usable now, and the dated list replaces it when it arrives.
      if(updated.metadataPartial){
        setDetailLoading(false);
        const complete=await completeMetadata(updated,currentAddons,controller.signal);
        if(request===detailRequest.current&&!complete.metadataPartial&&!complete.metadataError)apply(complete,false);
      }
    }catch(error){if(!controller.signal.aborted)notify(error instanceof Error?error.message:'Could not load details. Try again.',undefined,'error');}
    finally{if(request===detailRequest.current)setDetailLoading(false);}
  },[]);

  useImperativeHandle(ref,()=>({
    open:(meta,options)=>{void open(meta,options);},
    close:closeDetail,
    isOpen:()=>!!dialog.current?.open,
  }),[open,closeDetail]);

  useEffect(()=>{
    if(selected?.videos?.length&&!selected.metadataPartial)onRememberProgressMetadata(selected);
  },[selected,onRememberProgressMetadata]);

  useEffect(()=>{
    if(!selected)return;
    const request=++streamRequest.current;setStreams([]);setStreamError('');setStreamLoading(true);
    const id=episode||selected.id;setStreamsFor(id);
    if(selected.type!=='movie'&&!episode){setStreamLoading(false);return;}
    if(selected.id.startsWith('open:')){setStreams(addons.some(a=>a.builtin&&a.enabled)?demoStreams(selected.id):[]);setStreamLoading(false);return;}
    const sources=addons.filter(a=>!a.builtin&&supports(a,'stream',selected.type,id));
    // TV: sources found earlier (the next episode is looked up before it starts) apply at once.
    const cacheKey=streamCacheKey(selected.type,id,sources);const known=cachedStreams(cacheKey);
    if(known){setStreams(known);setStreamLoading(false);return;}
    const controller=new AbortController();
    void searchStreams(sources,selected.type,id,controller.signal,state=>{
      if(request!==streamRequest.current||!isCurrentStreamCacheKey(cacheKey))return;
      setStreams(state.streams);setStreamLoading(state.pending>0);
      if(state.pending===0&&!state.failed.length)storeStreams(cacheKey,state.streams);
      setStreamError(state.pending===0&&state.failed.length?`Couldn’t load sources from ${state.failed.join(', ')}.`:'');
    });
    return()=>controller.abort();
    // Keyed by what is searched: when an anime's seasons merge, the title's ID can change while the episode
    // (and any playback already started from these sources) stays the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[selected?.type,episode||selected?.id,addons,streamRefresh,sourceAccount]);

  const videoId=episode||selected?.id||'';
  const automatic=!!selected&&!playing&&(quickPlay===videoId||!!queuedEpisode&&queuedEpisode===episode);
  // Play opens the start screen at once, while a source is still being chosen.
  const starting=automatic;
  useLayoutEffect(()=>{
    const element=dialog.current;
    if(!element)return;
    const actions=element.querySelector<HTMLElement>('.detail-actions');
    const header=element.querySelector<HTMLElement>('.detail-heading');
    if(!actions||!header){element.classList.remove('scrolled');return;}
    // Measure after wrapping or expanding the synopsis, never during scrolling.
    const measure=()=>{
      actionThreshold.current=actions.offsetTop+actions.offsetHeight-(element.querySelector<HTMLElement>('.dialog-bar')?.offsetHeight??60);
      element.classList.toggle('scrolled',element.scrollTop>=actionThreshold.current);
    };
    measure();
    const resize=new ResizeObserver(measure);
    resize.observe(header);resize.observe(actions);
    return ()=>resize.disconnect();
  },[selectedKey,Boolean(playing),Boolean(queuedEpisode),starting,sourcesOpen]);
  const trackCacheRevision=useSyncExternalStore(subscribeTrackChanges,trackRevision);
  // TV: rank by live tracker counts, not the indexes' stale ones (webos/live-seeders.ts).
  const liveCounts=!isTizenStandalone&&(isWebOS||import.meta.env.VITE_ANDROID==='true'||engine.state==='ready');
  const liveSwarm=useLiveSeeders(streams,liveCounts&&!!selected);
  // Movies, series and anime can each have their own preferred quality (Settings > Playback).
  const qualityFor=qualityKind(selected);
  const sourcePreferences=useMemo(()=>({...preferences,preferredQuality:preferredQualityFor(preferences,qualityFor)}),[preferences,qualityFor]);
  const rankedSources=useMemo(()=>rankSources(liveCounts?withLiveSeeders(streams,liveSwarm.counts):streams,sourcePreferences,videoId),[streams,sourcePreferences,videoId,trackCacheRevision,liveSwarm.counts,liveCounts]);
  const quickSource=rankedSources.find(stream=>stream.debrid!=='uncached'&&(!isTizenStandalone||usableSource(stream)||(peerMode()&&!!stream.infoHash)));
  const nativeLookup=!!selected&&peerMode()&&addons.some(a=>a.enabled&&a.url==='/api/extensions/torrentio/manifest.json')&&
    (selected.type==='movie'?/^tt\d{5,12}$/:/^tt\d{5,12}:\d{1,4}:\d{1,5}$/).test(videoId);
  // A generation identifies the actual player, rather than a mutable ranked
  // list. A provider finishing, a track inspection and a late error from a
  // destroyed player cannot replay the same failed callback or change episodes.
  const attemptId=playback?.attemptId,attemptKind=playback?.kind;
  // While another provider is still answering, or an untried playable source
  // exists, keep the start screen instead of flashing a terminal error.
  const waitingForAlternatives=!!playback&&(!playback.failed||streamLoading||streamsFor!==videoId||!!nextRecoveryCandidate(playback,rankedSources));
  const startup=useMemo<PlaybackStartup|undefined>(()=>{
    if(!attemptId||attemptKind==='started')return;
    return {
      switched:attemptKind==='fallback',waitingForAlternatives,
      started:()=>setPlayback(current=>playbackStartupEvent(current,attemptId,'started')),
      failed:()=>setPlayback(current=>playbackStartupEvent(current,attemptId,'failed')),
      retrying:()=>setPlayback(current=>playbackStartupEvent(current,attemptId,'retrying')),
    };
  },[attemptId,attemptKind,waitingForAlternatives]);
  useEffect(()=>{
    // Recover only from a failed, not-yet-started attempt using the same
    // episode's candidates. Late providers may still supply a genuinely new
    // source, but a failed candidate is never counted a second time.
    if(!playback?.failed||playback.kind==='started'||playback.videoId!==videoId||streamsFor!==videoId)return;
    setPlayback(current=>current===playback?recoverPlayback(current,rankedSources,!streamLoading):current);
  },[playback,rankedSources,streamsFor,videoId,streamLoading]);
  const inspecting=useQuickTrackInspection(videoId,automatic&&engine.state==='ready'&&
    !!(preferences.audioLanguage||preferences.autoSubtitles),rankedSources.filter(usableSource));
  useEffect(()=>{
    if(!automatic){swarmWait.current=undefined;return;}
    // Until the source search for this episode has begun, the list on screen is
    // the previous title's (or empty): starting from it could play the wrong
    // title, or give up with "No playable source".
    if(streamsFor!==videoId)return;
    const usable=!!quickSource&&usableSource(quickSource);
    if((usable||quickPlay&&quickSource)&&queuedSince.current?.id!==videoId)queuedSince.current={id:videoId,at:Date.now()};
    const waitedMs=queuedSince.current?Date.now()-queuedSince.current.at:0;
    const remaining=QUICK_PLAY_GRACE_MS-waitedMs;
    // Wait briefly for live seeder counts so Play does not start on a dead swarm.
    const swarm=seederWaitBudget(swarmWait.current,videoId);swarmWait.current=swarm.state;
    if(liveSwarm.pending&&swarm.remainingMs>0){const timer=setTimeout(()=>setQueueTick(value=>value+1),Math.min(300,swarm.remainingMs));return()=>clearTimeout(timer);}
    const decision=quickPlayDecision({loading:streamLoading&&!(quickPlay&&remaining<=0),found:!!quickSource,usable,waitedMs});
    const retryInMs=remaining>0&&inspecting?remaining:decision.action==='wait'?(decision.retryInMs??(quickPlay&&remaining>0?remaining:undefined)):undefined;
    if(retryInMs!==undefined){const timer=setTimeout(()=>setQueueTick(value=>value+1),retryInMs);return()=>clearTimeout(timer);}
    if(decision.action==='wait')return;
    setQueuedEpisode(undefined);setQuickPlay(undefined);queuedSince.current=undefined;
    if(decision.action==='play'&&quickSource){
      confirmEpisode();
      if(isTizenStandalone&&quickSource.infoHash&&selected){
        if(peerMode())playPeer(quickSource.infoHash.toLowerCase()+'/'+(quickSource.fileIdx??-1),selected.type,selected.id,videoId);
        else setSourcesOpen(true);
      }else setPlayback(beginPlayback(quickSource,'automatic',videoId));
    }else if(nativeLookup&&selected){
      confirmEpisode();playPeer(videoId,selected.type,selected.id,videoId,true);
    }
    else if(isTizenStandalone&&rankedSources.some(s=>s.infoHash))setSourcesOpen(true);
    else notify('No playable source was found. Choose another source.',undefined,'warning');
  },[automatic,videoId,streamsFor,quickPlay,quickSource,streamLoading,inspecting,queueTick,liveSwarm.pending,nativeLookup]);

  // More like this in the details, from the title's genres. Cached per title so reopening is instant.
  useEffect(()=>{
    if(!selected||!similarSource(addons,selected)){setMoreLike([]);return;}
    const cached=moreLikeCache.current.get(selectedKey);
    if(cached){setMoreLike(cached);return;}
    setMoreLike([]);
    const controller=new AbortController();
    void similarTitles(addons,selected,controller.signal).then(items=>{
      if(controller.signal.aborted)return;
      const list=items.slice(0,20);
      moreLikeCache.current.delete(selectedKey);
      moreLikeCache.current.set(selectedKey,list);
      if(moreLikeCache.current.size>30)moreLikeCache.current.delete(moreLikeCache.current.keys().next().value!);
      setMoreLike(list);
    },()=>{});
    return()=>controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[selectedKey,addons]);

  useEffect(()=>{
    if(!isWebOS||!selected||playing)return;
    const frame=requestAnimationFrame(()=>{
      const element=dialog.current;if(!element)return;
      const primary=element.querySelector<HTMLButtonElement>('.detail-actions .primary,.queued-episode .button');
      const target=isTizenStandalone&&primary?.getAttribute('aria-disabled')==='true'?element.querySelector<HTMLButtonElement>('.detail-actions .detail-source-action'):primary;
      target?.focus({preventScroll:true});
      if(isTizenStandalone&&target){const box=target.getBoundingClientRect(),bounds=element.getBoundingClientRect(),bar=element.querySelector('.dialog-bar')?.getBoundingClientRect();const top=Math.max(bounds.top,bar?.bottom??bounds.top)+8;if(box.top<top)element.scrollTop+=box.top-top;else if(box.bottom>bounds.bottom-8)element.scrollTop+=box.bottom-bounds.bottom+8;}
    });
    return()=>cancelAnimationFrame(frame);
  },[selected?.id,selected?.type,Boolean(playing),Boolean(queuedEpisode),automatic]);


  const activeRow=selected&&browseRow?getBrowseRow(browseRow):undefined;
  const browseItems=activeRow?.items??[];
  const browseIndex=selected?browseItems.findIndex(m=>sameTitle(m,selected)):-1;

  async function browseTitle(direction:number){
    if(browsing)return;
    const target=browseItems[browseIndex+direction];
    if(target){void open(target);return;}
    if(direction>0&&activeRow?.hasMore){
      setBrowsing(true);const request=detailRequest.current;
      try{
        const next=await activeRow.loadNext(browseItems);
        if(request===detailRequest.current&&dialog.current?.open){
          if(next)void open(next);
          else notify('Could not load the next titles. Try again.',undefined,'error');
        }
      }finally{setBrowsing(false);}
    }
  }

  function leavePlayback(){cancelPrefetch();if(playOnly.current)closeDetail();else setPlayback(undefined);}
  function openSourceSheet(quality?:string){
    if(!sourcesOpen)sourceReturnScroll.current=dialog.current?.scrollTop??0;
    sourceReturnQuality.current=quality;
    setSourcesOpen(true);
  }
  function chooseOtherSource(){cancelPrefetch();playOnly.current=false;sourceReturnScroll.current=0;setSourcesOpen(true);setPlayback(undefined);}
  function confirmEpisode(id=episode){provisionalEpisode.current=undefined;pinnedEpisode.current=id;}
  function chooseEpisode(id:string){confirmEpisode(id);setQueuedEpisode(undefined);setQuickPlay(undefined);setEpisode(id);}
  function watchTarget(id?:string):WatchTarget|undefined{if(!selected)return;const video=id?selected.videos?.find(v=>v.id===id):undefined;return {key:progressKey(selected.type,id||selected.id),titleKey:progressKey(selected.type,selected.id),videoId:id||selected.id,episodeLabel:video?episodeLabel(selected,video):undefined};}
  function toggleWatched(id:string|undefined,watched:boolean){
    if(!selected)return;
    const video=id?selected.videos?.find(v=>v.id===id):undefined;
    if(id&&(!video||isUpcomingEpisode(video)))return;
    const target=watchTarget(id);if(!target)return;
    const before={[target.key]:savedProgress(target.key)},label=id?target.episodeLabel:selected.name;
    if(!setWatched([target],watched))return watchSaveError();
    if(isTizenStandalone&&watched&&selected.type==='movie')onRememberProgressMetadata(selected);
    notify(`${label} marked as ${watched?'watched':'unwatched'}`,()=>{if(!restoreProgress(before))watchSaveError();});
  }
  function changeEpisodesWatched(videos:NonNullable<Meta['videos']>,watched:boolean,scope?:string){
    const meta=selected;if(!meta)return;
    const targets=watchableEpisodes(videos).map(v=>({key:progressKey(meta.type,v.id),titleKey:progressKey(meta.type,meta.id),videoId:v.id,episodeLabel:episodeLabel(meta,v)}));
    const current=playbackHistory();
    const entries=targets.map(target=>({target,previous:current[target.key]})).filter(({previous})=>watched?!previous?.completed:hasWatchProgress(previous));
    if(!entries.length)return;
    const before=Object.fromEntries(entries.map(({target,previous})=>[target.key,previous]));
    if(!setWatched(entries.map(({target})=>target),watched))return watchSaveError();
    const count=entries.length,label=scope?scope+': ':'';
    notify(`${label}${count} ${count===1?'episode':'episodes'} marked as ${watched?'watched':'unwatched'}`,()=>{if(!restoreProgress(before))watchSaveError();});
  }
  function markPreviousWatched(id?:string){if(selected)changeEpisodesWatched(id?episodesBefore(selected,id):selected.videos??[],true,id?'Earlier episodes':'Entire series');}
  function markAllUnwatched(){if(selected)changeEpisodesWatched(selected.videos??[],false,'Entire series');}
  function markSeasonWatched(season:number|undefined,watched:boolean){
    if(!selected)return;
    const episodes=(selected.videos??[]).filter(v=>v.episode!=null&&v.season===season);
    const label=season==null?'Episodes':season===0?'Specials':episodes[0]?.seasonName??'Season '+season;
    changeEpisodesWatched(episodes,watched,label);
  }

  function startPlayback(stream:Stream){if(streamsFor!==videoId)return;
    if(isTizenStandalone&&stream.infoHash){
      if(peerMode()&&selected)playPeer(stream.infoHash.toLowerCase()+'/'+(stream.fileIdx??-1),selected.type,selected.id,videoId);
      return;
    }
    confirmEpisode();setQueuedEpisode(undefined);setQuickPlay(undefined);setPlayback(beginPlayback(stream,'manual',videoId));}
  function playEpisode(id:string){if(!selected||id===episode)return;cancelPrefetch();confirmEpisode(id);queuedSince.current=undefined;setQuickPlay(undefined);streamRequest.current++;setQueuedEpisode(id);setPlayback(undefined);setStreams([]);setStreamError('');setStreamLoading(true);setEpisode(id);}

  const currentProgress=selected&&history[progressKey(selected.type,episode||selected.id)];
  const currentVideo=selected?.videos?.find(v=>v.id===episode);
  const currentEpisodeLabel=selected&&currentVideo?episodeLabel(selected,currentVideo):undefined;
  const currentEpisodeTitle=currentVideo?.title||currentVideo?.name;
  const selectedBackdrops=selected?backdropSources(selected):[];
  const detailBackdrop=useImage(selectedBackdrops);
  const startArtwork=selected?detailBackdrop.src??posterSources(selected)[0]:undefined;
  const {previous:prior,next:upcoming}=useMemo(()=>adjacentEpisodes(selected,episode),[selected,episode]);
  const previousEpisode=selected&&prior?{label:episodeLabel(selected,prior),onPlay:()=>playEpisode(prior.id)}:undefined;
  useEffect(()=>cancelPrefetch,[cancelPrefetch,selectedKey,episode,sourceAccount,addons]);
  const prefetchEpisode=useCallback(()=>{
    if(!selected||!upcoming)return;
    const id=upcoming.id,type=selected.type;
    const sources=addons.filter(a=>!a.builtin&&supports(a,'stream',type,id));
    const key=streamCacheKey(type,id,sources);
    if(prefetched.current===key)return;
    cancelPrefetch();prefetched.current=key;
    const known=cachedStreams(key);if(known){void prefetchLiveSeeders(known);return;}
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),SOURCE_TIMEOUT_MS+5000);
    prefetchWork.current={controller,timer};
    void searchStreams(sources,type,id,controller.signal,state=>{
      if(state.pending>0||controller.signal.aborted||!isCurrentStreamCacheKey(key))return;
      if(!state.failed.length)storeStreams(key,state.streams);
      void prefetchLiveSeeders(state.streams);
    }).catch(()=>{}).finally(()=>{
      clearTimeout(timer);
      if(prefetchWork.current?.controller===controller)prefetchWork.current=undefined;
    });
  },[selected,upcoming,addons,cancelPrefetch]);
  const nextUp=selected&&upcoming?{label:episodeLabel(selected,upcoming),title:upcoming.title||upcoming.name,thumbnail:upcoming.thumbnail||detailBackdrop.src,onPlay:()=>playEpisode(upcoming.id)}:undefined;
  const playerEpisodes=useMemo<PlayerEpisode[]>(()=>{
    if(!selected||selected.type==='movie'||!selected.videos?.length)return [];
    return selected.videos
      .filter(v=>v.episode!=null)
      .map(v=>({
        id:v.id,
        season:v.season??1,
        seasonLabel:v.season===0?'Specials':v.seasonName??`Season ${v.season??1}`,
        number:v.episode!,
        label:episodeLabel(selected,v),
        title:v.title||v.name,
        durationLabel:episodeRuntimeLabel(v.runtime),upcoming:isUpcomingEpisode(v),
        watched:!!history[progressKey(selected.type,v.id)]?.completed,
      }));
  },[selected,history]);

  const playEarly=streamLoading&&!quickSource;
  const episodeWait:EpisodeWait|undefined=selected&&selected.type!=='movie'&&!episode?detailLoading?'loading':selected.metadataError?'failed':'none':undefined;
  const reloadDetails=()=>{if(!selected||detailLoading)return;const keep=sourcesOpen;void open(selected);setSourcesOpen(keep);};
  const playLabel=`${currentProgress&&!currentProgress.completed&&currentProgress.position>0?'Resume':'Play'}${selected&&currentVideo?` ${episodeLabel(selected,currentVideo)}`:''}`;
  const inLibrary=selected?saved(selected):false;
  const sourceSheetActive=Boolean(selected)&&sourcesOpen&&!playing&&!queuedEpisode&&!starting;
  const detailActive=Boolean(selected);
  const titleSurface=detailActive&&!playing&&!queuedEpisode&&!starting;
  // A single native modal owns scrolling in both title and Sources views.
  // Leaving the title restores the invoking page without a second scrollbar.
  useLayoutEffect(()=>{
    if(!detailActive)return;
    const root=document.documentElement;
    root.classList.add('hasimio-detail-open');
    return()=>{root.classList.remove('hasimio-detail-open');};
  },[detailActive]);
  // React changes the dialog class when Title Details switches to Sources.
  // Reattach the native scrollbar state before paint on either surface.
  useIdleScrollbar(dialog,titleSurface,undefined,sourceSheetActive);

  const episodeArt=useImage(sourceSheetActive&&currentVideo?.thumbnail&&/^https:\/\//i.test(currentVideo.thumbnail)?[currentVideo.thumbnail]:[]);
  const sourceArt=episodeArt.src??detailBackdrop.src;
  const sourceRemaining=currentProgress&&!currentProgress.completed&&currentProgress.position>0&&currentProgress.duration>currentProgress.position?`${Math.ceil((currentProgress.duration-currentProgress.position)/60)} min left`:undefined;
  const sourceContext=selected?.type==='movie'?[mediaLabel(selected),releaseLabel(selected.releaseInfo),selected.runtime,sourceRemaining]
    :[currentEpisodeTitle?selected?.name:undefined,currentEpisodeLabel,episodeRuntimeLabel(currentVideo?.runtime),sourceRemaining];
  const KindIcon=selected&&mediaLabel(selected)==='Anime'?Sparkles:selected?.type==='movie'?Clapperboard:Tv;
  useLayoutEffect(()=>{
    const element=dialog.current;if(!element||!selectedKey||playing||queuedEpisode||starting)return;
    if(sourceSheetActive){
      sourceWasOpen.current=true;element.scrollTop=0;element.classList.remove('scrolled');
      element.querySelector<HTMLElement>('.source-title-back')?.focus({preventScroll:true});
    }else if(sourceWasOpen.current){
      sourceWasOpen.current=false;element.scrollTop=sourceReturnScroll.current;
      const scrolled=element.scrollTop>=actionThreshold.current;
      element.classList.toggle('scrolled',scrolled);
      const shortcut=sourceReturnQuality.current&&Array.from(element.querySelectorAll<HTMLButtonElement>('[data-source-shortcut]'))
        .find(button=>button.dataset.sourceShortcut===sourceReturnQuality.current);
      sourceReturnQuality.current=undefined;
      const trigger=element.querySelector<HTMLElement>(scrolled&&!isWebOS&&!isAndroidTV?'.detail-follow .detail-source-action':'.sources-toggle');
      (shortcut||trigger)?.focus({preventScroll:true});
    }
  },[sourceSheetActive,selectedKey,Boolean(playing),Boolean(queuedEpisode),starting]);


  const searching=(automatic||streamLoading&&!quickSource)&&!playEarly;
  const unavailable=(!quickSource&&!playEarly&&!nativeLookup)||automatic;
  const actionLabel=episodeWait==='loading'?'Loading episodes…'
    :episodeWait==='failed'?'Episodes unavailable'
    :episodeWait==='none'?'No episodes yet'
    :searching?'Finding sources…'
    :unavailable?'No playable source'
    :sourceSheetActive?'Auto-select & play':playLabel;
  const primaryPlay=<button className={sourceSheetActive?'button primary source-compact-play':'button primary'}
    disabled={unavailable&&!isWebOS} aria-disabled={unavailable}
    title={sourceSheetActive&&!unavailable?'Choose a source automatically using your playback settings':undefined}
    onClick={()=>{if(!unavailable){confirmEpisode();queuedSince.current=undefined;setQuickPlay(videoId);}}}>
    {episodeWait==='loading'||searching?<LoaderCircle className="spin" size={17}/>:<Play size={17} fill="currentColor"/>}
    {actionLabel}
  </button>;

  const sourceAction=(compact:boolean)=><button type="button" className={'button secondary detail-source-action'+(compact?'':' sources-toggle')}
    aria-label="Choose quality and source" onClick={()=>openSourceSheet()} title="Choose quality and source">
    <ListVideo size={18} aria-hidden="true"/>Sources
    {!compact&&streams.length>0&&<small>{streams.length.toLocaleString()}</small>}
    {!compact&&streamLoading&&<LoaderCircle className="spin" size={14} aria-hidden="true"/>}
  </button>;
  const resumeEntry=isTizenStandalone&&selected?continueItems?.find(meta=>sameTitle(meta,selected)):undefined;
  const removeResumeEntry=()=>{
    if(!resumeEntry||!onRemoveFromContinue)return;
    const origin=opener.current;
    if(origin?.classList.contains('wide-card')){
      const shelf=origin.closest('.media-shelf,.paged-collection')??origin.parentElement;
      const cards=Array.from(shelf?.querySelectorAll<HTMLElement>('.poster-card')??[]),i=cards.indexOf(origin);
      if(i>=0)fallbackOpener.current=cards[i+1]??cards[i-1]??null;
    }
    onRemoveFromContinue(resumeEntry);
    requestAnimationFrame(()=>{if(dialog.current?.open){
      const target=dialog.current.querySelector<HTMLElement>('.detail-actions button.primary:not([aria-disabled="true"]),.detail-actions .sources-toggle');
      target?.focus({preventScroll:true});
    }});
  };
  const titleActions=selected&&(<div className="detail-actions">
                    {primaryPlay}
                    {sourceAction(false)}
                    <button className={`button secondary${inLibrary?' is-saved':''}`} aria-pressed={inLibrary} aria-label={inLibrary?'Remove from Watch later':'Add to Watch later'} title={inLibrary?'Remove from Watch later':'Add to Watch later'} onClick={()=>onToggleSave(selected)}>{inLibrary?<Check size={18}/>:<Bookmark size={18}/>} {inLibrary?'Saved':'Watch later'}</button>
                    {selected.type==='movie'&&<button className={`button secondary ${currentProgress?.completed?'is-saved':''}`} aria-pressed={!!currentProgress?.completed} onClick={()=>toggleWatched(undefined,!currentProgress?.completed)}>{currentProgress?.completed?<Check size={18}/>:<CircleCheck size={18}/>} {currentProgress?.completed?'Watched':'Mark as watched'}</button>}
                    {resumeEntry&&onRemoveFromContinue&&<button type="button" className="button secondary continue-hide-action" onClick={removeResumeEntry}><X size={18} aria-hidden="true"/> Remove from Continue Watching</button>}
                  </div>);
  return <dialog
    aria-label={sourceSheetActive?`Sources for ${selected?.name}`:selected?.name||'Media details'}
    data-sources-empty={sourceSheetActive&&!streams.length||undefined}
    ref={dialog}
    onKeyDown={event=>{
      // Repeated native dismissals can send a non-cancelable dialog event.
      // Sources is a view in this dialog, so go back before closing the title.
      if(sourceSheetActive&&event.key==='Escape'&&!event.defaultPrevented){
        event.preventDefault();event.stopPropagation();setSourcesOpen(false);
      }
    }}
    onCancel={event=>{event.preventDefault();if(sourceSheetActive)setSourcesOpen(false);else closeDetail();}}
    onClick={e=>{if(e.target===e.currentTarget)closeDetail();}}
    onScroll={e=>{
      if(playing||queuedEpisode||starting||sourceSheetActive)return;
        e.currentTarget.classList.toggle('scrolled',e.currentTarget.scrollTop>=actionThreshold.current);
    }}
    data-source-palette={titleSurface?preferences.sourcePalette:undefined} className={`detail-dialog${isTizenStandalone&&titleSurface&&!sourceSheetActive?' samsung-title-detail':''}${selected?.type==='movie'?' movie-detail':''}${playing||queuedEpisode||starting?' playback-dialog':''}${sourceSheetActive?' source-sheet-dialog':''}`}>
    {selected&&<>
      {!playing&&!queuedEpisode&&!starting&&<div className="dialog-bar">
        {sourceSheetActive&&<button type="button" className="source-title-back" onClick={()=>setSourcesOpen(false)}><ArrowLeft size={18}/> Title details</button>}
        {isTizenStandalone&&!sourceSheetActive&&<span className="tv-detail-bar-tag" aria-hidden="true">More info</span>}
        <strong aria-hidden="true">{sourceSheetActive?'Sources':selected.name}</strong>
        {!sourceSheetActive&&!isWebOS&&!isAndroidTV&&<div className="detail-follow">{primaryPlay}{sourceAction(true)}</div>}
        {!sourceSheetActive&&browseIndex>=0&&(browseItems.length>1||activeRow?.hasMore)&&<div className="detail-browse" aria-label="Browse titles">
          <button className="icon-button" aria-label="Previous title" disabled={browsing||browseIndex===0} onClick={()=>void browseTitle(-1)}><ChevronLeft size={20}/></button>
          <button className="icon-button" aria-label="Next title" disabled={browsing||browseIndex===browseItems.length-1&&!activeRow?.hasMore} onClick={()=>void browseTitle(1)}>{browsing?<LoaderCircle size={18} className="spin"/>:<ChevronRight size={20}/>}</button>
        </div>}
        <button className="icon-button close-dialog" onClick={closeDetail} aria-label="Close details"><X/></button>
      </div>}
      {playing
        ?<React.Suspense fallback={<PlaybackLoading progressKey={videoId} title={selected.name} detail={episodeHeading(currentEpisodeLabel,currentEpisodeTitle)} backdrop={startArtwork} cap={90} message="Starting…" onChoose={chooseOtherSource} onCancel={leavePlayback}/>}>
          {playing.infoHash||playsThroughEngine(playing)
            ?<TorrentPlayer episodeLabel={currentEpisodeLabel} episodeTitle={currentEpisodeTitle} episodes={playerEpisodes} onSelectEpisode={playEpisode} startup={startup} key={JSON.stringify([progressKey(selected.type,episode||selected.id),playbackSourceKey(playing)])} progressKey={progressKey(selected.type,episode||selected.id)} titleKey={progressKey(selected.type,selected.id)} title={selected.name} stream={playing} videoId={episode||selected.id} previous={previousEpisode} next={nextUp} backdrop={startArtwork} description={selected.description} onClose={leavePlayback} onSources={chooseOtherSource} onNearEnd={prefetchEpisode}/>
            :<Player backdrop={startArtwork} description={selected.description} episodeLabel={currentEpisodeLabel} episodeTitle={currentEpisodeTitle} episodes={playerEpisodes} onSelectEpisode={playEpisode} startup={startup} key={JSON.stringify([progressKey(selected.type,episode||selected.id),playbackSourceKey(playing)])} progressKey={progressKey(selected.type,episode||selected.id)} titleKey={progressKey(selected.type,selected.id)} videoId={episode||selected.id} title={selected.name} stream={playing} previous={previousEpisode} next={nextUp} onClose={leavePlayback} onSources={chooseOtherSource} onNearEnd={prefetchEpisode}/>}
        </React.Suspense>
        :starting
          ?<PlaybackLoading progressKey={videoId} title={selected.name} detail={episodeHeading(currentEpisodeLabel,currentEpisodeTitle)} backdrop={startArtwork} cap={30} message="Finding the best source…" onChoose={()=>{playOnly.current=false;setQuickPlay(undefined);setQueuedEpisode(undefined);queuedSince.current=undefined;setSourcesOpen(true);}} onCancel={()=>{if(playOnly.current){closeDetail();return;}setQuickPlay(undefined);setQueuedEpisode(undefined);queuedSince.current=undefined;}}/>
          :queuedEpisode
            ?<div className="torrent-buffering queued-episode"><div className="player-bar"><strong>{selected.name}</strong><button className="icon-button" onClick={()=>{setQueuedEpisode(undefined);setSourcesOpen(true);}} aria-label="Cancel and show sources"><X/></button></div><div className="buffering-body" role="status"><LoaderCircle className="spin" size={40}/><h2>Finding {currentVideo?episodeLabel(selected,currentVideo):'the episode'}</h2><p>Checking your sources. Playback starts as soon as a good one answers.</p><button className="button secondary" onClick={()=>{setQueuedEpisode(undefined);setSourcesOpen(true);}}>Choose a source yourself</button></div></div>
            :<>
              <div className="detail-content">
                {sourceSheetActive?<div className={`source-compact-title${sourceArt?'':' no-art'}`}>
                  {sourceArt&&<span className="source-compact-art"><img src={sourceArt} alt="" decoding="async"/></span>}
                  <div className="source-compact-copy">
                    <h2>{currentEpisodeTitle||selected.name}</h2>
                    <p>{sourceContext.filter(Boolean).join(' · ')}</p>
                  </div>
                  {isTizenStandalone?<div className="tv-source-title-actions">
                    {(streams.length>0||nativeLookup)&&primaryPlay}
                    {!!streams.length&&nativeLookup&&<button type="button" className="button secondary tv-source-native-lookup" aria-label="Play via Torrentio · Public peers" onClick={()=>playPeer(videoId,selected.type,selected.id,videoId,true)}>Torrentio</button>}
                  </div>:streams.length>0&&primaryPlay}
                </div>:<>
                {(()=>{
                  const art=<div className="detail-art" aria-hidden="true">
                    {detailBackdrop.src
                      ?<img key={detailBackdrop.src} className="detail-art-img" src={detailBackdrop.src} alt="" decoding="async" ref={img=>{if(img?.complete&&img.naturalWidth>0)img.classList.add('loaded');}} onLoad={e=>e.currentTarget.classList.add('loaded')}/>
                      :<><FeatureHorizon meta={selected}/>{detailBackdrop.settled&&posterSources(selected).length>0&&<div className="detail-poster"><PosterImage meta={selected} loading="eager"/></div>}</>}
                    <div className="detail-art-shade"/>
                  </div>;
                  const title=<div className="detail-title">
                    <div className="detail-kind"><KindIcon size={16} aria-hidden="true"/>{mediaLabel(selected)}</div>
                    <h2>{selected.name}</h2>
                    <p className="detail-meta-line">
                      {Number(selected.imdbRating)>0&&<span className="rating" aria-label={'IMDb rating '+selected.imdbRating}><Star size={15} fill="currentColor" aria-hidden="true"/>{selected.imdbRating}</span>}
                      {selected.releaseInfo&&<span>{releaseLabel(selected.releaseInfo)}</span>}
                      {selected.runtime&&<span>{selected.runtime}</span>}
                      {!!selected.genres?.length&&<span className="detail-genres">{selected.genres.join(' · ')}</span>}
                      {detailLoading&&<span className="loading detail-loading-inline" role="status"><LoaderCircle className="spin" size={14}/> Loading details…</span>}
                    </p>
                  </div>;
                  const description=detailLoading&&!selected.description
                    ?<div className="description-block description-skeleton" aria-hidden="true"><span/><span/><span/></div>
                    :selected.description&&<Description text={selected.description}/>;
                  const progress=sourceRemaining&&currentProgress&&<div className="detail-resume">
                    <span><i style={{width:Math.min(100,currentProgress.position/currentProgress.duration*100)+'%'}}/></span>
                    {currentEpisodeTitle&&<b>{currentEpisodeTitle}</b>}{sourceRemaining}
                  </div>;
                  return <header className="detail-heading">
                    {isTizenStandalone?<><div className="tv-detail-intro"><div className="tv-detail-copy">{title}{description}{progress}</div>{art}</div>{titleActions}</>
                      :<>{art}{title}{description}{progress}{titleActions}</>}
                  </header>;
                })()}

                {selected.type!=='movie'&&<EpisodeList meta={selected} episode={episode} history={history} onSelect={chooseEpisode} onToggleWatched={toggleWatched} onMarkPrevious={markPreviousWatched} onMarkAll={()=>markPreviousWatched()} onMarkAllUnwatched={markAllUnwatched} onMarkSeason={markSeasonWatched}/>}
                </>}

                {(!isWebOS||sourcesOpen)&&<StreamPicker videoId={episode||selected.id} kind={qualityFor} key={`${selected.type}:${episode||selected.id}`} streams={streams} loading={streamLoading} error={streamError} automatic={automatic} episodes={episodeWait} expanded={sourcesOpen} onChooseQuality={selected.type==='movie'?openSourceSheet:undefined} recommended={quickSource&&usableSource(quickSource)?quickSource:undefined} onPlay={startPlayback} onRetry={episodeWait?reloadDetails:retryStreams} onManage={()=>{closeDetail();onManageExtensions();}}/>}
                {!isTizenStandalone&&!sourceSheetActive&&<TitleCast meta={selected} onSelect={person=>{closeDetail();onOpenActor(person);}}/>}
                {!sourceSheetActive&&moreLike.length>0&&<MediaShelf title="More like this" source="Similar genres">{moreLike.map(meta=><Poster key={meta.type+':'+meta.id} progress={cardProgress(meta)} meta={meta} saved={saved(meta)} onToggleSave={()=>onToggleSave(meta)} onToggleWatched={()=>onToggleWatched(meta)} onClick={()=>void open(meta,{rowKey:undefined})}/>)}</MediaShelf>}
              </div>
            </>}
    </>}
  </dialog>;
}));

export default DetailDialog;




