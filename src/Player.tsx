import {createPortal} from 'react-dom';
import {TvIdleClock} from './webos/TvIdleClock';
import {watchDirectStartup} from './first-frame-watchdog';
import type {PlaybackStartup} from './quick-play';
import {useEffect,useMemo,useRef,useState,type CSSProperties,type KeyboardEvent,type ReactNode,type SyntheticEvent} from 'react';
import {ListVideo,ArrowLeft,Tv,Square,RefreshCw,AudioLines,Captions,Cast,Check,Download,ExternalLink,LoaderCircle,Maximize,Minimize,Pause,PictureInPicture2,Play,RotateCcw,RotateCw,Settings2,SkipBack,SkipForward,Timer,Volume2,VolumeX,X} from 'lucide-react';
import {alignSubtitles,negligible,syncReferences,type TimedCue} from './subtitle-sync';
import {NO_TIMING,REMOTE_STEP,detectFrameRateDrift,describeDelay,nudgeTiming,saveTiming,savedTiming,subtitleTimingKey,timedCue,type SubtitleTiming} from './subtitle-timing';
import {type Stream,safeHttp} from './media';
import {languageName,parseVtt,sameLanguage} from './playback-tracks';
import {CaptionOverlay,CaptionStyleControls,OnlineSubtitles,SubtitleTimingControls,loadOnlineSubtitle,subtitleFile,useOnlineSubtitles,type CaptionSettings,type Frame} from './Captions';
import {useSubtitleSelection,type SubtitleFile,type SubtitleSelection} from './subtitle-selection';
import {automaticCandidates} from './online-subtitle-order';
import {bufferedUntil,playbackTime,seekPosition,timelineDuration,preparedHlsConfig,PROGRESS_SAVE_INTERVAL,episodeHeading,playerSourceInfo} from './player-utils';
import {resumePosition,saveProgress} from './playback-progress';
import {playerSettings,savePlayerSettings} from './preferences';
import {useChromecast} from './casting';
import {creditsStart,fetchSkipSegments,introSegmentAt,upNextStart,watchedFrom,type SkipSegments} from './skip-segments';
// With known end credits and autoplay on, the next episode starts this many seconds into the credits.
const NEXT_COUNTDOWN=10;
import type {EpisodeAction} from './next-episode';
import CollectionSeekMarker from './CollectionSeekMarker';
import {collectionSeekCrest,seekCrestOffset,seekCrestPercent} from './collection-seek';
import './player.css';
import {useIdleScrollbar} from './use-idle-scrollbar';
import {usePlayerSettings} from './use-player-settings';
import MediaChoiceMenu from './MediaChoiceMenu';
import PlaybackLoading from './PlaybackLoading';
import {isWebOS,isTizenStandalone,tvVideoBufferBytes} from './webos/platform';
import {tvHlsBufferLimits} from './webos/tv-buffer';
import {AndroidPlaybackHelp} from './android/PlaybackHelp';
import {androidHlsLimits,isAndroid,isAndroidArm32,isAndroidTV} from './android/platform';
import {useNativeTracks,type HlsTracks,type HeaderTracks} from './webos/NativeTracks';
import {usePictureInPicture} from './use-picture-in-picture';
import {DRIFT_EVERY,driftSpot,nextPauseStageIn,pauseStage,type PauseStage} from './pause-stages';

type Panel='audio'|'subtitles'|'timing'|'download'|'cast'|'settings'|'episodes';
export type PlayerEpisode={id:string;season:number;seasonLabel:string;number:number;label:string;title?:string;watched?:boolean;durationLabel?:string;upcoming?:boolean};
type Props={headerTracks?:HeaderTracks;startup?:PlaybackStartup;episodeLabel?:string;episodeTitle?:string;episodes?:PlayerEpisode[];onSelectEpisode?:(id:string)=>void;progressKey?:string;titleKey?:string;videoId?:string;durationHint?:number;preparedStream?:boolean;timeOffset?:number;preparedStart?:number;onSeek?:(time:number)=>void;stream:Stream;title?:string;onClose:()=>void;onRecoverAudio?:()=>void;panels?:{audio?:ReactNode;subtitles?:ReactNode};subtitleSelection?:SubtitleSelection;embeddedSubtitleLanguages?:string[];download?:{url:string;filename:string};status?:ReactNode;loading?:ReactNode;backdrop?:string;description?:string;onSources?:()=>void;onNearEnd?:()=>void;previous?:EpisodeAction;next?:EpisodeAction};
const captionSettings=():CaptionSettings=>{const {appearance:_appearance,sourcePalette:_sourcePalette,customColors:_customColors,interfaceTheme:_interfaceTheme,interfacePalette:_interfacePalette,cinemaPalette:_cinemaPalette,oledPalette:_oledPalette,panelCorners:_panelCorners,showWatchedInDiscover:_showWatched,showTitlesBelowPosters:_showPosterTitles,volume:_v,muted:_m,rate:_r,autoPlayNext:_a,directPlay:_dp,preferredQuality:_q,movieQuality:_mq,seriesQuality:_sq,animeQuality:_aq,audioLanguage:_audio,...captions}=playerSettings();return captions;};
type DesktopPointer={onPlayerPointer?:(listener:(point?:{x:number;y:number})=>void)=>()=>void};
const desktopPointer=(globalThis as {hasimioDesktop?:DesktopPointer}).hasimioDesktop;
const panelNames:Record<Panel,string>={audio:'Audio & dubs',subtitles:'Subtitles',timing:'Subtitle timing',download:'Download',cast:'Cast to TV',settings:'Playback settings',episodes:'Episodes'};
const panelIcons={audio:AudioLines,subtitles:Captions,timing:Timer,download:Download,cast:Cast,settings:Settings2,episodes:ListVideo};

export default function Player({headerTracks,startup,episodeLabel,episodeTitle,episodes,onSelectEpisode,progressKey,titleKey,videoId,durationHint,preparedStream=false,timeOffset=0,preparedStart=timeOffset,onSeek,stream,title,onClose,onRecoverAudio,panels,subtitleSelection,embeddedSubtitleLanguages,download,status,loading,backdrop,description,onSources,onNearEnd,previous,next}:Props){
  // The start screen stays up until the first frame plays, instead of a black
  // player with a spinner and connection details.
  const [started,setStarted]=useState(false);
  const localSelection=useSubtitleSelection(subtitleSelection?undefined:progressKey??videoId);
  const {choice,choose,error:subtitleSaveError}=subtitleSelection??localSelection;
  const root=useRef<HTMLDivElement>(null),seekRef=useRef<HTMLDivElement>(null),topRef=useRef<HTMLDivElement>(null),autoOnline=useRef(''),videoRef=useRef<HTMLVideoElement>(null),menuRef=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement|null>(null);
  const scrubbing=useRef(false),scrubTarget=useRef(0);
  const pip=usePictureInPicture(videoRef);
  const resume=useRef(0),restoring=useRef(false),lastSave=useRef(0);
  const hasPlayed=useRef(false);
  const latestProgress=useRef<{position:number;duration:number;completed:boolean}|undefined>(undefined);
  const completionRequested=useRef(false);
  // Native pause can render before HLS reports the final frame. Keep an
  // immediate guard for callbacks and publish the ended state to the UI too.
  const finished=useRef(false);
  const [ended,setEnded]=useState(false);
  const quietRetry=useRef({count:0,at:0,timer:undefined as number|undefined});
  const [remaining,setRemaining]=useState(false);
  const [jump,setJump]=useState<{seconds:number}>();
  const tap=useRef<{timer:number;side:number}|undefined>(undefined);
  const touch=useRef(false),hiddenAtTap=useRef(false);
  const readyTimer=useRef<number|undefined>(undefined);
  useEffect(()=>{
    if(!jump)return;
    const timeout=setTimeout(()=>setJump(undefined),650);
    return ()=>clearTimeout(timeout);
  },[jump]);
  const [scrubPosition,setScrubPosition]=useState<number>();
  const subtitleRef=useRef<TextTrack|undefined>(undefined),lastActivity=useRef(0),hideAt=useRef(Infinity);
  const [cues,setCues]=useState<string[]>([]),[frame,setFrame]=useState<Frame>(),[chrome,setChrome]=useState({header:0,controls:Infinity,card:Infinity}),[videoSize,setVideoSize]=useState<{width:number;height:number}>();
  const [playing,setPlaying]=useState(false),[buffering,setBuffering]=useState(false),[position,setPosition]=useState(0),[duration,setDuration]=useState(0),[bufferEnd,setBufferEnd]=useState(0);
  const [volume,setVolume]=useState(()=>playerSettings().volume),[muted,setMuted]=useState(()=>playerSettings().muted),[rate,setRate]=useState(()=>playerSettings().rate),[fullscreen,setFullscreen]=useState(false);
  const [autoPlayNext,setAutoPlayNext]=useState(()=>playerSettings().autoPlayNext),[nextDismissed,setNextDismissed]=useState(false);const autoAdvanced=useRef(false);
  const [skipSegments,setSkipSegments]=useState<SkipSegments>();
  const latestSkipSegments=useRef(skipSegments);latestSkipSegments.current=skipSegments;
  const [panel,setPanel]=useState<Panel>(),[visible,setVisible]=useState(true),[activity,setActivity]=useState(0),[focused,setFocused]=useState(false);
  const PanelIcon=panelIcons[panel??'settings'];
  useIdleScrollbar(menuRef,Boolean(panel));
  const {sourcePalette}=usePlayerSettings();
  const [pauseOnLoad,setPauseOnLoad]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[subtitleError,setSubtitleError]=useState(''),[retry,setRetry]=useState(0);
  const [automaticSubtitle,setAutomaticSubtitle]=useState<SubtitleFile&{selectionKey:string}>(),[captions,setCaptions]=useState<CaptionSettings>(()=>captionSettings());
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),2000);return()=>clearTimeout(timer);},[notice]);
  const updateCaptions=(next:Partial<CaptionSettings>)=>setCaptions(previous=>({...previous,...next}));
  useEffect(()=>{savePlayerSettings({...playerSettings(),volume,muted,rate,autoPlayNext,...captions});},[volume,muted,rate,autoPlayNext,captions]);
  useEffect(()=>{const update=()=>{const value=playerSettings();setVolume(value.volume);setMuted(value.muted);setRate(value.rate);setAutoPlayNext(value.autoPlayNext);setCaptions(captionSettings());};window.addEventListener('hasimio:remote-data',update);window.addEventListener('hasimio:settings',update);return()=>{window.removeEventListener('hasimio:remote-data',update);window.removeEventListener('hasimio:settings',update);};},[]);
  useEffect(()=>{setNextDismissed(false);autoAdvanced.current=false;},[next?.label]);
  useEffect(()=>{setSkipSegments(undefined);},[videoId]);
  // Duration helps TheIntroDB pick the matching release. Round it so tiny
  // metadata updates do not repeat the lookup.
  const segmentDuration=duration>=1?Math.max(15,Math.round(duration/15)*15):0;
  useEffect(()=>{
    if(!videoId||!segmentDuration)return;
    const controller=new AbortController();
    void fetchSkipSegments(videoId,{durationMs:segmentDuration*1000,signal:controller.signal}).then(value=>{if(!controller.signal.aborted&&value)setSkipSegments(value);});
    return()=>controller.abort();
  },[videoId,segmentDuration]);
  const url=safeHttp(stream.url),name=title||stream.name||'Now playing';
  const [hlsTracks,setHlsTracks]=useState<HlsTracks>();
  const [audioLanguage]=useState(()=>playerSettings().audioLanguage);
  const nativeTracks=useNativeTracks(videoRef,{
    url,hls:hlsTracks,headerTracks,audioLanguage,subtitleLanguage:captions.subtitleLanguage,autoSubtitles:captions.autoSubtitles,
    selection:subtitleSelection??localSelection,manageAudio:!panels?.audio,manageSubtitles:!panels?.subtitles,overlay:subtitleRef,
  });
  const audioPanel=panels?.audio??nativeTracks.audio;
  const subtitlePanel=panels?.subtitles??nativeTracks.subtitles;
  const attached=stream.subtitleTrack;
  const [failedSubtitleUrl,setFailedSubtitleUrl]=useState<string>();
  const failedAttached=!!attached&&failedSubtitleUrl===attached.url;
  const bundledSubtitle=attached&&!failedAttached&&(subtitleSelection||(!choice&&captions.autoSubtitles&&sameLanguage(attached.language,captions.subtitleLanguage)))?attached:undefined;
  const embeddedLanguages=panels?.subtitles?embeddedSubtitleLanguages:nativeTracks.subtitleLanguages;
  const autoSubtitleKey=JSON.stringify([videoId,stream.infoHash??stream.url,stream.fileIdx,download?.filename,captions.subtitleLanguage,captions.autoSubtitles]);
  const localSubtitle=choice?.kind==='file'?choice.file:(!choice&&!bundledSubtitle&&!nativeTracks.activeSubtitle&&captions.autoSubtitles&&automaticSubtitle?.selectionKey===autoSubtitleKey?automaticSubtitle:undefined);
  const subtitle=choice?.kind==='off'||nativeTracks.activeSubtitle?undefined:localSubtitle??bundledSubtitle;
  const subtitleUrl=subtitle&&'url' in subtitle?subtitle.url:undefined;
  const subtitleText=subtitle&&'text' in subtitle?subtitle.text:undefined;
  // Timing is remembered per video and subtitle version (see subtitle-timing.ts).
  const timingId=subtitleTimingKey(progressKey??videoId??stream.url,subtitle as {online?:string;url?:string;label?:string;language?:string}|undefined);
  const storedTiming=useMemo(()=>timingId?savedTiming(timingId):undefined,[timingId]);
  const [timingOverride,setTimingOverride]=useState<{id:string;value:SubtitleTiming}>();
  const timing=timingId&&timingOverride?.id===timingId?timingOverride.value:storedTiming??NO_TIMING;
  const timingRef=useRef({id:timingId,timing});timingRef.current={id:timingId,timing};
  const [subtitleSpan,setSubtitleSpan]=useState<{id?:string;end:number}>();
  const [switchingVersion,setSwitchingVersion]=useState(false);
  // Parsed lines of the shown subtitle, kept for automatic sync (subtitle-sync.ts).
  const targetCues=useRef<{id?:string;cues:TimedCue[]}>({cues:[]}),syncTried=useRef(new Set<string>());
  const [autoSync,setAutoSync]=useState<{id:string;state:'checking'|'synced'|'fits'|'none';release?:string;matched?:number}>();
  function changeTiming(next:SubtitleTiming,announce=false){const id=timingRef.current.id;if(!id)return;setTimingOverride({id,value:next});saveTiming(id,next);if(announce){setNotice('Subtitles: '+describeDelay(next.delay).replace(/^Shown /,'').replace('In sync with the original timing','original timing'));reveal();}}
  const [castTarget,setCastTarget]=useState<string>();
  const cast=useChromecast({url,title:name,subtitle:episodeLabel,position:Math.max(0,position-timeOffset)});
  // Online backup subtitles are searched when the panel opens, or up front when they may load automatically.
  const needsOnline=!choice&&captions.autoSubtitles&&!subtitle&&!!url&&(failedAttached||embeddedLanguages!==undefined&&!embeddedLanguages.some(language=>sameLanguage(language,captions.subtitleLanguage)));
  useEffect(()=>{autoOnline.current='';setAutomaticSubtitle(undefined);},[autoSubtitleKey]);
  const videoFilename=download?.filename||stream.filename;
  const online=useOnlineSubtitles(videoId,videoFilename,panel==='subtitles'||panel==='timing'||!!localSubtitle?.online||(needsOnline&&autoOnline.current!==autoSubtitleKey),captions.subtitleLanguage);
  function reveal(){const now=performance.now();hideAt.current=now+(isWebOS||isAndroidTV?4000:2500);if(now-lastActivity.current>150){lastActivity.current=now;setVisible(true);setActivity(value=>value+1);}}
  function openPanel(next:Panel,button:HTMLButtonElement){trigger.current=button;setPanel(previous=>previous===next?undefined:next);reveal();}
  function persist(force=false,leaving=false){if(!progressKey||!latestProgress.current||(!force&&Date.now()-lastSave.current<PROGRESS_SAVE_INTERVAL))return;const p=latestProgress.current;if(leaving&&p.duration>0&&p.position>=watchedFrom(latestSkipSegments.current,p.duration))completionRequested.current=true;saveProgress(progressKey,p.position,p.duration,{completed:p.completed||completionRequested.current,titleKey,videoId,episodeLabel,live:!force});lastSave.current=Date.now();}
  function switchEpisode(target?:EpisodeAction,completed=false){
    if(!target)return;
    sync();
    if(completed)completionRequested.current=true;
    persist(true,true);
    target.onPlay();
  }
  function playNext(){switchEpisode(next,true);}
  function finishPlayback(){
    if(finished.current)return;
    window.clearTimeout(quietRetry.current.timer);
    completionRequested.current=true;
    sync();
    finished.current=true;setEnded(true);
    videoRef.current?.pause();
    setPauseOnLoad(true);
    setPlaying(false);
    setBuffering(false);
    setError('');
    persist(true);
    if(next&&autoPlayNext&&!nextDismissed&&!autoAdvanced.current){autoAdvanced.current=true;playNext();}
  }
  const finishPlaybackRef=useRef(finishPlayback);finishPlaybackRef.current=finishPlayback;
  function sync(event?:SyntheticEvent<HTMLVideoElement>){
    const video=videoRef.current;
    if(!video||finished.current)return;
    const position=(video.currentTime||0)+timeOffset;
    const duration=timelineDuration(video.duration+timeOffset,durationHint,video.seekable.length?video.seekable.end(video.seekable.length-1)+timeOffset:0);
    setPosition(position);
    setDuration(duration);
    setBufferEnd(bufferedUntil(video.buffered,video.currentTime)+timeOffset);
    // A deliberate seek to zero must replace the old bookmark. Ignore the initial
    // zero while a video opens. A fresh prepared segment can start exactly on its
    // requested keyframe and emit loadeddata without any local seek event.
    const seekAtStart=hasPlayed.current&&video.currentTime===0&&
      (event?.type==='seeked'||(event?.type==='loadeddata'&&preparedStream&&preparedStart===timeOffset));
    if((!startup||hasPlayed.current)&&!restoring.current&&!loading&&video.readyState>=2&&!video.seeking&&(video.currentTime>0||seekAtStart)){
      latestProgress.current={position,duration,completed:video.ended};
      persist();
    }
  }
  function restore(){const video=videoRef.current;if(!video||finished.current)return;if(resume.current>0&&!preparedStream&&Number.isFinite(video.duration)&&video.duration>0){restoring.current=true;video.currentTime=Math.min(resume.current,Math.max(0,video.duration-0.1));resume.current=0;}sync();}
  function togglePlay(){
    const video=videoRef.current;if(!video||!url)return;
    if(video.paused){
      setPauseOnLoad(false);
      const replay=finished.current||video.ended;
      finished.current=false;setEnded(false);
      if(completionRequested.current){
        completionRequested.current=false;
        autoAdvanced.current=false;
      }
      if(replay&&onSeek)onSeek(0);
      else{
        if(replay&&!video.ended)video.currentTime=0;
        void video.play().catch(()=>setNotice('Press Play again to start this video.'));
      }
    }else{
      setPauseOnLoad(true);
      video.pause();
    }
    reveal();
  }
  function seek(target:number){
    const video=videoRef.current;if(!video)return;
    const requested=seekPosition(target,0,Math.max(0,duration-0.1));if(requested===undefined)return;
    if(finished.current){finished.current=false;setEnded(false);completionRequested.current=false;autoAdvanced.current=false;}
    const local=requested-timeOffset;
    // MSE can report the whole presentation as seekable after older segments
    // have been evicted. Only a buffered range can be revisited without FFmpeg.
    let buffered=false;
    for(let i=0;i<video.buffered.length;i++)if(local>=video.buffered.start(i)&&local<video.buffered.end(i)){buffered=true;break;}
    if(onSeek&&(!buffered||!url)){
      setPauseOnLoad(video.paused&&!video.ended);video.pause();setPosition(requested);setBuffering(true);onSeek(requested);
    }else{
      const next=onSeek?local:seekPosition(local,0,video.duration);
      if(next!==undefined){video.currentTime=next;setPosition(next+timeOffset);}
    }
    reveal();
  }
  function skip(seconds:number){
    if(!duration||!url||cast.active)return;
    const target=Math.min(duration-0.1,Math.max(0,position+seconds));
    seek(target);
    setJump({seconds:Math.round(target-position)});
  }
  // The first click of a fullscreen gesture must not pause the stream.
  function videoClick(clientX:number,detail:number){
    if(isWebOS||!detail){togglePlay();return;}
    const rect=videoRef.current!.getBoundingClientRect();
    const x=(clientX-rect.left)/rect.width;
    const side=touch.current?(x<0.36?-1:x>0.64?1:0):0;
    const previous=tap.current;
    window.clearTimeout(previous?.timer);
    tap.current=undefined;
    if(previous&&previous.side===side){
      if(side)skip(side*10);else void toggleFullscreen();
      return;
    }
    const showOnly=touch.current&&hiddenAtTap.current;
    tap.current={side,timer:window.setTimeout(()=>{
      tap.current=undefined;
      if(!showOnly)togglePlay();
    },240)};
  }
  async function toggleFullscreen(){try{if(pip.active){await pip.toggle();return;}if(document.fullscreenElement)await document.exitFullscreen();else if(root.current?.requestFullscreen)await root.current.requestFullscreen();else{const video=videoRef.current as (HTMLVideoElement&{webkitEnterFullscreen?:()=>void})|null;if(video?.webkitEnterFullscreen)video.webkitEnterFullscreen();else setNotice('Fullscreen is not supported in this browser.');}}catch{setNotice('Fullscreen could not open. Try your browser’s fullscreen control.');}}
  async function pictureInPicture(){try{await pip.toggle();}catch{setNotice('Picture-in-picture is unavailable for this video or browser.');}}
  async function startCast(deviceId?:string){
    setCastTarget(deviceId);
    const result=await cast.start(deviceId);
    setCastTarget(undefined);
    if(result.ok){videoRef.current?.pause();setPanel(undefined);setNotice('');}
    else if(result.error)setNotice(result.error);
  }
  function stopCasting(){cast.stop();setNotice('Casting stopped.');setPanel(undefined);}
  function toggleCast(button:HTMLButtonElement){
    if(cast.active){stopCasting();return;}
    if(cast.backend==='sdk'){void startCast();return;}
    // Native Chromecast control has no browser picker, so the player lists discovered TVs itself.
    openPanel('cast',button);void cast.refreshDevices();
  }
  function keyDown(event:KeyboardEvent<HTMLDivElement>){
    // While paused long enough to rest the screen, a key only brings the controls back (Escape too).
    if(restingNow.current){event.preventDefault();event.stopPropagation();reveal();return;}
    if(event.key==='Tab'){setFocused(true);reveal();}
    if(event.key==='Escape'&&panel){event.preventDefault();event.stopPropagation();setPanel(undefined);return;}
    const target=event.target as HTMLElement;
    if(event.defaultPrevented||target.closest('input,select,textarea,[contenteditable]')||event.altKey||event.ctrlKey||event.metaKey)return;
    const key=event.key.toLowerCase();
    if(key===' '&&target.closest('button,a,summary')&&target.matches(':focus-visible'))return; // Let Space activate the focused control.
    if(key===' '){
      event.preventDefault();
      if(!event.repeat)togglePlay();
      return;
    }
    // A button reached by keyboard (or a TV remote) keeps its own arrow keys; one that only kept focus after a mouse
    // click must not swallow the player shortcuts.
    if(target.closest('button,a')&&target.matches(':focus-visible'))return;
    if(key==='j'||key==='l'){event.preventDefault();skip(key==='j'?-10:10);return;}
    if(!isWebOS&&/^[0-9]$/.test(key)&&duration&&url&&!cast.active){
      event.preventDefault();seek(duration*Number(key)/10);return;
    }
    if(event.repeat&&['k','m','f','c','n','p'].includes(key))return;if(!['k','arrowleft','arrowright','arrowup','arrowdown','m','f','c','n','p'].includes(key))return;
    if((key==='n'&&(!next||cast.active))||(key==='p'&&(!previous||cast.active)))return;
    event.preventDefault();reveal();
    if(key==='n')switchEpisode(next);else if(key==='p')switchEpisode(previous);else if(key==='k')togglePlay();else if(key==='arrowleft')skip(-10);else if(key==='arrowright')skip(10);else if(key==='m')setMuted(value=>!value);else if(key==='f')void toggleFullscreen();else if(key==='c')setPanel(previous=>previous==='subtitles'?undefined:'subtitles');else{setVolume(value=>Math.max(0,Math.min(1,value+(key==='arrowup'?0.05:-0.05))));setMuted(false);}
  }
  // Buffering comes and goes while a torrent fills its buffer; it must not pop
  // the controls back up over a still cursor. Pausing, focusing or opening a
  // panel does show them.
  // Controls hide 2.5s after the last reveal. Buffering, focus or an open panel can postpone hiding, but
  // leaving them must not restart the countdown: torrent streams buffer often, and each restart would keep
  // the controls up long after the cursor stopped.
  useEffect(()=>{if(panel||(focused&&!isWebOS&&!isAndroidTV)||!playing){setVisible(true);hideAt.current=Infinity;return;}if(buffering||error||loading||scrubPosition!==undefined)return;const timer=setTimeout(()=>setVisible(false),hideAt.current===Infinity?2500:Math.max(0,hideAt.current-performance.now()));return()=>clearTimeout(timer);},[playing,panel,focused,buffering,error,loading,activity,scrubPosition]);
  // OLED care while paused (pause-stages.ts). Counted from the last key, click or pointer movement; never
  // while a menu is open, the video is loading or failed, or it plays elsewhere (cast, picture-in-picture).
  const restable=!playing&&started&&!!url&&!panel&&!loading&&!error&&!buffering&&!cast.active&&!pip.active&&scrubPosition===undefined;
  const [rest,setRest]=useState<PauseStage>('none'),[drift,setDrift]=useState(0);
  const restingNow=useRef(false);restingNow.current=rest!=='none';
  const restFocus=useRef<HTMLElement|undefined>(undefined),wasResting=useRef(false);
  useEffect(()=>{if(!isTizenStandalone)return;const now=rest!=='none';if(now&&!wasResting.current){const focused=document.activeElement;restFocus.current=focused instanceof HTMLElement&&root.current?.contains(focused)?focused:undefined;}else if(!now&&wasResting.current){const old=restFocus.current;restFocus.current=undefined;if(old?.isConnected)old.focus({preventScroll:true});}wasResting.current=now;},[rest]);
  useEffect(()=>{
    setRest('none');if(!restable)return;
    const since=performance.now();let timer:ReturnType<typeof setTimeout>|undefined;
    const step=()=>{const idle=performance.now()-since;setRest(pauseStage(idle));const wait=nextPauseStageIn(idle);if(wait!==undefined)timer=setTimeout(step,wait+50);};
    step();return()=>clearTimeout(timer);
  },[restable,activity]);
  useEffect(()=>{if(rest==='none'||rest==='screen'&&!isTizenStandalone)return;const timer=setInterval(()=>setDrift(value=>value+1),rest==='off'?DRIFT_EVERY.off:DRIFT_EVERY.dim);return()=>clearInterval(timer);},[rest]);
  const [driftX,driftY]=driftSpot(drift);
  // Subtitles follow the visible picture (object-fit: contain), not the letterboxed player.
  function measure(){const box=root.current,video=videoRef.current;if(!box||!video)return;const width=box.clientWidth,height=box.clientHeight,ratio=video.videoWidth&&video.videoHeight?video.videoWidth/video.videoHeight:16/9,w=Math.min(width,height*ratio),h=w/ratio,rect=box.getBoundingClientRect();
    if(video.videoWidth&&video.videoHeight)setVideoSize(previous=>previous&&previous.width===video.videoWidth&&previous.height===video.videoHeight?previous:{width:video.videoWidth,height:video.videoHeight});
    setFrame(previous=>previous&&Math.abs(previous.width-w)<0.5&&Math.abs(previous.height-h)<0.5&&Math.abs(previous.top-(height-h)/2)<0.5?previous:{left:(width-w)/2,top:(height-h)/2,width:w,height:h});
    // The Up next and Skip intro cards sit above the controls; subtitles rise above them too while one shows.
    const seek=seekRef.current?.getBoundingClientRect(),header=topRef.current?.querySelector('.cinema-title')?.getBoundingClientRect(),card=box.querySelector('.cinema-up-next,.cinema-skip-intro')?.getBoundingClientRect();
    setChrome(previous=>{const measured={header:header?header.bottom-rect.top+12:0,controls:seek?seek.top-rect.top-10:Infinity,card:card?card.top-rect.top-12:Infinity};return previous.header===measured.header&&previous.controls===measured.controls&&previous.card===measured.card?previous:measured;});}
  useEffect(()=>{measure();const observer=new ResizeObserver(()=>measure());if(root.current)observer.observe(root.current);if(topRef.current)observer.observe(topRef.current);if(seekRef.current?.parentElement)observer.observe(seekRef.current.parentElement);return()=>observer.disconnect();},[]);
  useEffect(()=>{if(panel){menuRef.current?.querySelector<HTMLElement>('select,input,button,a')?.focus();}else if(trigger.current?.isConnected){trigger.current.focus();trigger.current=null;}},[panel]);
  // Desktop builds also get real OS cursor movement through the main process, which still works when Chromium
  // stops delivering mousemove (unfocused windows, hidden fullscreen cursors, modal top layers). DOM movement
  // always counts too, since the main-process feed can miss fullscreen hover. It is deduplicated on screen
  // coordinates, which layout changes and fullscreen toggles under a still cursor leave unchanged.
  useEffect(()=>{
    const inside=(x:number,y:number)=>{const box=root.current?.getBoundingClientRect();return !!box&&x>=box.left&&x<=box.right&&y>=box.top&&y<=box.bottom;};
    let last='';const move=(event:MouseEvent)=>{const at=event.screenX+':'+event.screenY;if(at===last)return;last=at;if(inside(event.clientX,event.clientY)||document.fullscreenElement===root.current)reveal();};
    window.addEventListener('pointermove',move,{capture:true,passive:true});window.addEventListener('mousemove',move,{capture:true,passive:true});
    // The main process reports movement over the window (and over the whole display in fullscreen), so the
    // player still ignores the rest of the app around its dialog. Fullscreen skips the test in case page
    // zoom or display scaling makes the reported point disagree with the player's rect.
    const stop=desktopPointer?.onPlayerPointer?.(point=>{if(!point||inside(point.x,point.y)||document.fullscreenElement===root.current)reveal();});
    return()=>{stop?.();window.removeEventListener('pointermove',move,true);window.removeEventListener('mousemove',move,true);};
  },[]);
  useEffect(()=>{const update=()=>setFullscreen(document.fullscreenElement===root.current);document.addEventListener('fullscreenchange',update);return()=>document.removeEventListener('fullscreenchange',update);},[]);
  useEffect(()=>{const video=videoRef.current;if(video){video.volume=volume;video.muted=muted;video.defaultPlaybackRate=rate;video.playbackRate=rate;}},[volume,muted,rate,url]);
  useEffect(()=>{
    const video=videoRef.current;scrubbing.current=false;setScrubPosition(undefined);setVideoSize(undefined);setError('');setNotice('');resume.current=preparedStream?0:resumePosition(progressKey);restoring.current=false;
    if(!finished.current){setPosition(preparedStart);setDuration(durationHint||0);setBufferEnd(timeOffset);}
    setPlaying(false);setBuffering(!!url&&!finished.current);setHlsTracks(undefined);setFailedSubtitleUrl(undefined);if(!video||!url)return;
    let recoveredMedia=false;
    let active=true,hls:import('hls.js').default|undefined;
    const pauseBuffer=()=>hls?.pauseBuffering(),resumeBuffer=()=>hls?.resumeBuffering();
    // FFmpeg starts at the preceding keyframe. Load the requested frame
    // before pausing the loader, even when playback itself stays paused.
    const startPosition=Math.max(0,preparedStart-timeOffset);
    const previewReady=()=>{if(video.paused)pauseBuffer();};
    const pausePreview=()=>{
      if(video.paused&&!video.autoplay&&video.currentTime>=startPosition-0.05)pauseBuffer();
    };
    if(preparedStream){
      video.addEventListener('pause',pauseBuffer);
      video.addEventListener('play',resumeBuffer);
      // A seek while paused still needs its first frame for the preview.
      video.addEventListener('loadeddata',pausePreview);
      // A paused seek can land outside the current HLS buffer. Resume the
      // loader while this frame is fetched, then stop it without starting play.
      video.addEventListener('seeking',resumeBuffer);
      video.addEventListener('seeked',previewReady);
    }
    if(/\.m3u8(?:\?|$)/i.test(url)&&!(isWebOS&&video.canPlayType('application/vnd.apple.mpegurl'))){
      const preparedConfig=preparedStream?{...preparedHlsConfig,startPosition}:{};
      void import('hls.js').then(({default:Hls})=>{
        if(!active)return;
        if(!Hls.isSupported()){video.src=url;return;}
        hls=new Hls(isTizenStandalone?tvHlsBufferLimits():isWebOS?{maxBufferLength:15,maxMaxBufferLength:20,maxBufferSize:tvVideoBufferBytes,backBufferLength:0,enableWorker:false}:isAndroidArm32?{...preparedConfig,...androidHlsLimits}:preparedConfig);
        // HLS can reach the final segment without the video element emitting ended.
        hls.on(Hls.Events.MEDIA_ENDED,()=>{if(active)finishPlaybackRef.current();});
        hls.on(Hls.Events.ERROR,(_,data)=>{
          if(!active||!data.fatal||video.ended||finished.current)return;
          // Bound decoder recovery to one attempt per source.
          if(data.type===Hls.ErrorTypes.MEDIA_ERROR&&!recoveredMedia&&hasPlayed.current&&hls){
            recoveredMedia=true;
            setBuffering(true);
            hls.recoverMediaError();
            return;
          }
          if(import.meta.env.DEV)console.warn('Playback failure',data.details,data.error?.message);
          setBuffering(false);
          setError('The stream stopped responding. Retry playback or choose another source.');
        });
        hls.loadSource(url);hls.attachMedia(video);
        if(!panels?.audio||!panels?.subtitles)setHlsTracks({url,engine:hls,events:Hls.Events});
      }).catch(()=>{if(active&&!finished.current){setBuffering(false);setError('The streaming player could not load. Retry playback.');}});
    }else video.src=url;
    return()=>{
      active=false;
      window.clearTimeout(readyTimer.current);
      window.clearTimeout(tap.current?.timer);
      tap.current=undefined;
      window.clearTimeout(quietRetry.current.timer);
      video.removeEventListener('pause',pauseBuffer);
      video.removeEventListener('play',resumeBuffer);
      video.removeEventListener('loadeddata',pausePreview);
      video.removeEventListener('seeking',resumeBuffer);
      video.removeEventListener('seeked',previewReady);
      hls?.destroy();video.pause();video.removeAttribute('src');video.load();
    };
  },[url,retry,preparedStream,timeOffset,preparedStart]);
  // Only watch directly-played URLs while waiting for the initial frame.
  // Prepared engine streams have a separate buffering/recovery lifecycle.
  const watchDirect=!!startup&&!!url&&!preparedStream&&!loading&&!error&&!pauseOnLoad&&!cast.active;
  useEffect(()=>{
    const v=videoRef.current;
    if(!watchDirect||!v||hasPlayed.current||finished.current)return;
    return watchDirectStartup(v,()=>{if(!hasPlayed.current&&!finished.current){setBuffering(false);setError('The source connected but did not start playing. Retry playback or choose another source.');}},undefined,()=>scrubbing.current);
  },[watchDirect,url,retry]);
  useEffect(()=>{if(error)startup?.failed();},[error,startup]);
  useEffect(()=>{sync();},[durationHint]);
  useEffect(()=>{const leave=()=>persist(true,true);const hidden=()=>{if(document.visibilityState==='hidden')persist(true);};window.addEventListener('pagehide',leave);document.addEventListener('visibilitychange',hidden);return()=>{leave();window.removeEventListener('pagehide',leave);document.removeEventListener('visibilitychange',hidden);};},[progressKey,titleKey,videoId,episodeLabel]);
  useEffect(()=>{if(choice){autoOnline.current='';setAutomaticSubtitle(undefined);}},[choice]);
  useEffect(()=>{if(stream.subtitleTrack)setAutomaticSubtitle(undefined);},[stream.subtitleTrack?.url]);
  useEffect(()=>{if(!needsOnline||autoOnline.current===autoSubtitleKey||online.search.state==='idle'||online.search.state==='loading')return;autoOnline.current=autoSubtitleKey;
    const options=automaticCandidates(online.search.results,captions.subtitleLanguage);if(!options.length)return;
    let live=true;
    async function load(){for(const item of options){try{const file=await loadOnlineSubtitle(item);if(!live)return;setAutomaticSubtitle({...file,online:item.id,selectionKey:autoSubtitleKey});setNotice(`${languageName(item.language)} subtitles loaded from ${item.provider||'OpenSubtitles'}. Change them in Subtitles (C).`);return;}catch{if(!live)return;}}if(live)setSubtitleError('No matching subtitle version could be loaded. Choose another version in Subtitles.');}
    void load();return()=>{live=false;};
  },[needsOnline,online.search.state,autoSubtitleKey,captions.subtitleLanguage]);
  useEffect(()=>{
    const video=videoRef.current;setSubtitleError('');if(!video||(!subtitleUrl&&!subtitleText))return;
    let live=true,timer:ReturnType<typeof setTimeout>;const controller=new AbortController(),textTrack=subtitleRef.current??video.addTextTrack('subtitles','Subtitles','und');subtitleRef.current=textTrack;textTrack.mode='hidden';const seen=new Set<string>(),cueTiming=timingRef.current.timing,cueTimingId=timingRef.current.id;
    const show=()=>setCues(Array.from(textTrack.activeCues??[],cue=>(cue as VTTCue).text));textTrack.addEventListener('cuechange',show);
    async function load(){try{let text=subtitleText;if(subtitleUrl){const response=await fetch(subtitleUrl,{signal:controller.signal,cache:'no-store'});if(!response.ok)throw new Error('Subtitles could not load. Choose the track again or load an SRT / VTT file.');text=await response.text();}if(!live||!text)return;let lastEnd=0;const raw:TimedCue[]=[];for(const cue of parseVtt(text)){raw.push({start:cue.start,end:cue.end});const key=cue.start+':'+cue.end+':'+cue.text;lastEnd=Math.max(lastEnd,cue.end);const timed=timedCue(cue.start,cue.end,cueTiming,timeOffset);if(!seen.has(key)&&timed.end>0){textTrack.addCue(new VTTCue(Math.max(0,timed.start),timed.end,cue.text));seen.add(key);}}targetCues.current={id:cueTimingId,cues:raw};setSubtitleSpan({id:cueTimingId,end:lastEnd});show();setSubtitleError('');}catch(e){if(live&&(e as Error)?.name!=='AbortError'){if(!choice&&subtitleUrl)setFailedSubtitleUrl(subtitleUrl);setSubtitleError(e instanceof Error?e.message:'Subtitles could not load.');}}finally{if(live&&subtitleUrl&&/\/api\/torrents\/[a-f\d]{36}\/subtitles\//.test(subtitleUrl))timer=setTimeout(load,4000);}}
    void load();return()=>{
      live=false;controller.abort();clearTimeout(timer);textTrack.removeEventListener('cuechange',show);setCues([]);
      // Disabled tracks can hide their cue list. Clear while hidden so reusing this
      // track for another language cannot make the old cues visible again.
      textTrack.mode='hidden';while(textTrack.cues?.length)textTrack.removeCue(textTrack.cues[0]);textTrack.mode='disabled';
    };
  },[url,subtitleUrl,subtitleText,timing.delay,timing.speed,timeOffset,retry]);
  // Subtitles cut for a 23.976 fps release run past the end of a 25 fps video: fix the drift once.
  useEffect(()=>{if(!timingId||storedTiming||timingOverride?.id===timingId||subtitleSpan?.id!==timingId)return;if(localSubtitle?.online&&!(autoSync?.id===timingId&&autoSync.state==='none'))return;const speed=detectFrameRateDrift(subtitleSpan.end,duration);if(speed){changeTiming({delay:0,speed});setNotice('These subtitles were made for a different frame rate. Hasimio corrected the drift.');}},[timingId,storedTiming,subtitleSpan,duration,autoSync]);
  // Automatic sync: an online subtitle cut for another release (a cinema
  // recording, a 25 fps master) is aligned to a version that fits this video.
  useEffect(()=>{
    const onlineId=localSubtitle?.online,target=onlineId?online.search.results.find(item=>item.id===onlineId):undefined;
    if(!timingId||!target||storedTiming||timingOverride?.id===timingId||subtitleSpan?.id!==timingId||online.search.state!=='ready'||syncTried.current.has(timingId))return;
    syncTried.current.add(timingId);
    const references=syncReferences(online.search.results,target,videoFilename);
    if(!references.length){setAutoSync({id:timingId,state:'none'});return;}
    setAutoSync({id:timingId,state:'checking'});
    void (async()=>{
      for(const reference of references){
        try{
          const file=await loadOnlineSubtitle(reference);
          if(timingRef.current.id!==timingId||targetCues.current.id!==timingId)return;
          const result=alignSubtitles(parseVtt(file.text),targetCues.current.cues);
          if(!result||result.confidence!=='high')continue;
          if(negligible(result)){setAutoSync({id:timingId,state:'fits',release:reference.release,matched:result.matched});return;}
          changeTiming({speed:result.speed,delay:result.delay});
          setAutoSync({id:timingId,state:'synced',release:reference.release,matched:result.matched});
          setNotice(`Subtitles synced to this video automatically. Fine-tune with ${isWebOS?'CH ▲ / CH ▼':'[ and ]'} if needed.`);
          return;
        }catch{/* Try the next reference. */}
      }
      if(timingRef.current.id===timingId)setAutoSync({id:timingId,state:'none'});
    })();
  },[timingId,storedTiming,subtitleSpan,online.search.state]);
  const syncStatus=!autoSync||autoSync.id!==timingId?undefined:autoSync.state==='checking'?'Checking timing against versions made for this video…':autoSync.state==='synced'?`Synced automatically to ${autoSync.release} · ${Math.round((autoSync.matched||0)*100)}% of lines match`:autoSync.state==='fits'?`Already in sync with ${autoSync.release}`:undefined;
  async function nextVersion(){const options=online.search.results.filter(item=>sameLanguage(item.language,captions.subtitleLanguage));if(!options.length||switchingVersion)return;const index=options.findIndex(item=>item.id===localSubtitle?.online);const item=options[(index+1)%options.length];setSwitchingVersion(true);try{const file=await loadOnlineSubtitle(item);useSubtitleFile({...file,online:item.id} as SubtitleFile);setNotice('Switched to '+(item.provider||'OpenSubtitles')+' · '+item.release);}catch(e){setSubtitleError(e instanceof Error?e.message:'That version could not be loaded.');}finally{setSwitchingVersion(false);}}
  // CH ▲/▼ and the green/red remote keys shift subtitles while watching.
  useEffect(()=>{if(!subtitle)return;const handle=(event:globalThis.KeyboardEvent)=>{const target=event.target as HTMLElement|null;if(target?.closest('input:not([type=range]),select,textarea'))return;const later=event.keyCode===33||event.keyCode===404||event.key===']',earlier=event.keyCode===34||event.keyCode===403||event.key==='[';if(!later&&!earlier)return;event.preventDefault();event.stopPropagation();changeTiming(nudgeTiming(timingRef.current.timing,later?REMOTE_STEP:-REMOTE_STEP),true);};window.addEventListener('keydown',handle,true);return()=>window.removeEventListener('keydown',handle,true);},[!!subtitle]);
  // A torrent that is still warming up, or a brief network drop, makes the TV
  // decoder give up. Reload at the saved position twice before showing an error.
  function recoverQuietly(){
    if(!isWebOS||quietRetry.current.count>=2)return false;
    window.clearTimeout(quietRetry.current.timer);
    setBuffering(true);setNotice('Reconnecting…');
    quietRetry.current={count:quietRetry.current.count+1,at:Date.now(),timer:window.setTimeout(()=>setRetry(value=>value+1),1500)};
    return true;
  }
  function useSubtitleFile(file:SubtitleFile){choose({kind:'file',file});setSubtitleError('');}
  async function loadSubtitle(file?:File){if(!file)return;try{if(file.size>5*1024*1024||!/\.(srt|vtt)$/i.test(file.name))throw new Error('Choose an SRT / VTT file smaller than 5 MB.');useSubtitleFile(subtitleFile(await file.text(),file.name,'und'));}catch(e){setSubtitleError(e instanceof Error?e.message:'Could not load subtitles.');}}
  const canPip=pip.available;
  const nextArt=safeHttp(next?.thumbnail);
  // A couple of minutes before Up next, the app looks up the next episode's
  // sources, so it can start in seconds (App.tsx prefetchEpisode).
  // TV remote: any key brings the controls back. While they are hidden, the
  // first arrow or OK only shows them (as on Netflix), so it cannot pause or
  // seek by surprise; Skip intro and Up next stay usable when shown alone.
  const visibleNow=useRef(visible);visibleNow.current=visible;
  const revealNow=useRef(reveal);revealNow.current=reveal;
  useEffect(()=>{
    if(!isWebOS&&!isAndroidTV)return;
    let heldWakeKey:string|undefined,heldUntil=0;
    const consume=(e:globalThis.KeyboardEvent)=>{e.preventDefault();e.stopImmediatePropagation();};
    const release=(e:globalThis.KeyboardEvent)=>{if(isTizenStandalone&&heldWakeKey===(e.code||e.key)){heldWakeKey=undefined;consume(e);}};
    const wake=(event:globalThis.KeyboardEvent)=>{
      if(isTizenStandalone&&heldWakeKey){if((event.code||event.key)===heldWakeKey&&(event.repeat||Date.now()<heldUntil)){consume(event);return;}heldWakeKey=undefined;}
      if(!root.current?.isConnected||document.querySelector('.tv-select'))return;
      const floating=document.activeElement?.closest('.cinema-skip-intro,.cinema-up-next');
      // A resting (paused, dimmed) screen: any key, Back included, only wakes the controls.
      if(restingNow.current){if(isTizenStandalone){heldWakeKey=event.code||event.key;heldUntil=Date.now()+700;}consume(event);revealNow.current();return;}
      if(!visibleNow.current&&!floating&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();}
      revealNow.current();
    };
    window.addEventListener('keydown',wake,true);if(isTizenStandalone)window.addEventListener('keyup',release,true);return()=>{window.removeEventListener('keydown',wake,true);if(isTizenStandalone)window.removeEventListener('keyup',release,true);};
  },[]);
  const nearEndSent=useRef(false);
  useEffect(()=>{
    if(!onNearEnd||!next||nearEndSent.current||duration<=0)return;
    if(position>=upNextStart(skipSegments,duration)-150){nearEndSent.current=true;onNearEnd();}
  },[position,duration,next,onNearEnd,skipSegments]);
  const activeIntro=introSegmentAt(skipSegments,position),introEnd=activeIntro?.end;
  const showSkipIntro=introEnd!==undefined&&!panel&&!loading&&!error&&!cast.active&&duration>0;
  const showNext=!!next&&!nextDismissed&&!panel&&!loading&&!error&&!cast.active&&duration>0&&position>=upNextStart(skipSegments,duration);
  // Hovering the timeline shows the time under the pointer; known intro and credits are marked on it.
  const [seekHover,setSeekHover]=useState<number>();
  const seekMarks=duration>0&&skipSegments?([['intro',skipSegments.intro],['credits',skipSegments.credits]] as const).flatMap(([kind,list])=>list.filter(segment=>segment.start<duration).map(segment=>{const end=Math.min(duration,segment.end??duration);return {kind,left:segment.start/duration*100,width:Math.max(.3,(end-segment.start)/duration*100),start:segment.start,end};})):[];
  const seekMarkAt=(time:number)=>{const mark=seekMarks.find(item=>time>=item.start&&time<=item.end);return mark?(mark.kind==='intro'?'Intro':'Credits'):undefined;};
  // Only when the credits are known: a guessed credits start could cut off the last scene.
  const knownCredits=duration>0?creditsStart(skipSegments,duration):undefined;
  const advanceAt=knownCredits!==undefined?Math.min(duration-0.5,knownCredits+NEXT_COUNTDOWN):undefined;
  const nextCountdown=showNext&&autoPlayNext&&advanceAt!==undefined&&position<advanceAt+1?Math.max(0,Math.ceil(advanceAt-position)):undefined;
  // The countdown must have been on screen first, so resuming or seeking past it never jumps straight on.
  const countdownSeen=useRef(false);
  useEffect(()=>{if(!showNext){countdownSeen.current=false;return;}if(nextCountdown===undefined)return;if(nextCountdown>0){countdownSeen.current=true;return;}
    if(countdownSeen.current&&playing&&!autoAdvanced.current){autoAdvanced.current=true;playNext();}},[nextCountdown,showNext,playing]);
  // Re-measure when a card appears or goes, so subtitles move clear of it.
  useEffect(()=>{measure();},[showNext,showSkipIntro]);
  const episodeSeasons=useMemo(()=>{
    if(!episodes?.length)return [];
    const seen=new Map<number,string>();
    for(const item of episodes)if(!seen.has(item.season))seen.set(item.season,item.seasonLabel);
    return [...seen.entries()].map(([season,label])=>({season,label}));
  },[episodes]);
  const currentSeason=episodes?.find(item=>item.id===videoId)?.season??episodeSeasons[0]?.season??1;
  const [pickerSeason,setPickerSeason]=useState<number>(currentSeason);
  useEffect(()=>{setPickerSeason(currentSeason);},[currentSeason]);
  const seasonEpisodes=useMemo(()=>(episodes??[]).filter(item=>item.season===pickerSeason),[episodes,pickerSeason]);
  const chooseEpisode=(id:string)=>{if(!onSelectEpisode||id===videoId||episodes?.find(item=>item.id===id)?.upcoming)return;persist(true);setPanel(undefined);onSelectEpisode(id);};
  const displayPosition=scrubPosition??position;
  const progress=duration?Math.min(100,displayPosition/duration*100):0,buffer=duration?Math.min(100,bufferEnd/duration*100):0;
  const seekCrest=duration&&(url||onSeek)?collectionSeekCrest(titleKey,videoId):undefined;
  const crestPercent=seekCrestPercent(displayPosition,duration,isWebOS?10:0.1);
  const episodeInfo=episodeHeading(episodeLabel,episodeTitle);
  const sourceInfo=useMemo(()=>playerSourceInfo(stream,{title:name,filename:download?.filename,videoWidth:videoSize?.width,videoHeight:videoSize?.height}),[stream,name,download?.filename,videoSize?.width,videoSize?.height]);
  return <div ref={root} data-source-palette={sourcePalette} className={`cinema-player ${visible?'controls-visible':''}${rest!=='none'?' resting rest-'+rest:''}`} role="region" aria-label={`${name} video player`} tabIndex={0} onKeyDown={keyDown} onPointerDown={event=>{setFocused(false);reveal();if(panel&&!menuRef.current?.contains(event.target as Node)&&!(event.target as HTMLElement).closest('[data-player-menu]'))setPanel(undefined);}} onFocusCapture={event=>{const target=event.target as HTMLElement;setFocused(target!==event.currentTarget&&(isWebOS||target.matches(':focus-visible')));reveal();}} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node))setFocused(false);}}>
    {pip.active&&<div className="cinema-pip-drag" aria-hidden="true"/>}
    <video ref={videoRef} className="cinema-video" autoPlay={!pauseOnLoad} playsInline aria-label={name}
      onPointerDown={event=>{touch.current=event.pointerType==='touch';hiddenAtTap.current=!visible;}}
      onClick={event=>videoClick(event.clientX,event.detail)}
      onTimeUpdate={sync}
      onDurationChange={sync}
      onProgress={sync}
      onLoadedMetadata={()=>{restore();measure();}}
      onResize={measure}
      onSeeked={event=>{restoring.current=false;setBuffering(false);sync(event);persist(true);}}
      onLoadedData={event=>{sync(event);setBuffering(false);}}
      onCanPlay={()=>{setBuffering(false);window.clearTimeout(readyTimer.current);if(!isWebOS)readyTimer.current=window.setTimeout(()=>{if(videoRef.current?.paused&&!videoRef.current.seeking)setStarted(true);},1200);}}
      onWaiting={()=>{if(!finished.current)setBuffering(true);}}
      onPlaying={()=>{if(finished.current)return;window.clearTimeout(readyTimer.current);window.clearTimeout(quietRetry.current.timer);hasPlayed.current=true;if(Date.now()-quietRetry.current.at>20000)quietRetry.current.count=0;startup?.started();setStarted(true);setPlaying(true);setBuffering(false);}}
      onPlay={()=>{if(finished.current)videoRef.current?.pause();else setPlaying(true);}}
      onPause={()=>{setPlaying(false);sync();persist(true);}}
      onEnded={finishPlayback}
      onVolumeChange={()=>{if(videoRef.current){setVolume(videoRef.current.volume);setMuted(videoRef.current.muted);}}}
      onError={()=>{if(!videoRef.current?.currentSrc||videoRef.current.ended||finished.current)return;if(recoverQuietly())return;setBuffering(false);if(onRecoverAudio)onRecoverAudio();else setError('This browser could not decode the video. Retry playback or choose another source.');}}
    />
    {(subtitle||panel==='subtitles')&&<CaptionOverlay cues={subtitle?cues:[]} settings={captions} frame={frame} preview={panel==='subtitles'} lift={frame?{top:visible?Math.max(0,chrome.header-frame.top):0,bottom:Math.max(0,visible?frame.top+frame.height-chrome.controls:0,frame.top+frame.height-chrome.card)}:{top:0,bottom:0}}/>}
    <div ref={topRef} className="cinema-top cinema-chrome"><button className="cinema-icon cinema-back" onClick={onClose} title={isWebOS?'Back':'Back to sources'} aria-label={isWebOS?'Back':'Back to sources'}><ArrowLeft size={24}/></button><div className="cinema-title"><h2>{name}</h2>{episodeInfo&&<p className="cinema-episode">{episodeInfo}</p>}{!!sourceInfo?.tags.length&&<div className="cinema-source" aria-label="Source information">{sourceInfo.tags.map(tag=><span key={tag} className="cinema-source-tag">{tag}</span>)}</div>}</div>{status&&<div className="cinema-connection">{status}</div>}{onSources&&<button type="button" className="cinema-text-action cinema-sources" onClick={onSources} aria-label="Change source"><ListVideo size={18}/><span>Sources</span></button>}</div>
    {loading?<div className="cinema-state">{loading}</div>:error&&startup?.waitingForAlternatives?<PlaybackLoading overlay progressKey={videoId??stream.url??name} title={name} detail={episodeInfo} backdrop={backdrop} cap={95} message="Checking remaining sources…" onChoose={onSources} onCancel={onClose}/>:error?<div className="cinema-state cinema-error"><h3>Playback interrupted</h3><p role="alert">{error}</p><button className="cinema-action" onClick={()=>{startup?.retrying?.();if(onSeek){setPauseOnLoad(false);onSeek(position);}else setRetry(value=>value+1);}}><RotateCcw size={18}/> Retry playback</button><button className="cinema-text-action" onClick={onSources??onClose}>Choose another source</button></div>:buffering?<div className="cinema-wait" role="status"><LoaderCircle className="spin" size={36}/><span>Buffering video…</span></div>:!playing&&url&&!panel&&cast.active?
      <div className="cinema-casting">
        <Cast size={30} aria-hidden="true"/>
        <strong role="status">Casting to {cast.device||'your TV'}</strong>
        <span>Use your TV remote to pause or seek.</span>
        <button className="cinema-text-action" onClick={stopCasting}><Square size={14} fill="currentColor"/>Stop casting</button>
      </div>
      :!playing&&url&&!panel?<button className="cinema-big-play" onClick={togglePlay} aria-label={ended?'Replay video':'Play video'}>{ended?<RotateCcw size={32}/>:<Play size={34} fill="currentColor"/>}</button>:null}
    {!started&&!error&&!loading&&!cast.active&&<PlaybackLoading overlay progressKey={videoId??stream.url??name} title={name} detail={episodeInfo} backdrop={backdrop} cap={95} message="Starting…" onChoose={onSources} onCancel={onClose}/>}
    {rest!=='none'&&(isTizenStandalone?createPortal(<div className="cinema-rest samsung-idle-rest" aria-hidden="true" onPointerDown={event=>{event.preventDefault();event.stopPropagation();reveal();}} onClick={event=>{event.preventDefault();event.stopPropagation();}}><TvIdleClock stage={rest} spot={[driftX,driftY]}/></div>,root.current?.closest('dialog')??document.body):<div className="cinema-rest" aria-hidden="true" onPointerDown={reveal}>
      {rest!=='off'?<div className="cinema-rest-info" style={rest==='dim'?{transform:`translate(${Math.round(driftX*48)}px,${Math.round(driftY*36)}px)`}:undefined}><small>{ended?'Finished':'You\'re watching'}</small><h2>{name}</h2>{episodeInfo&&<p className="cinema-rest-episode">{episodeInfo}</p>}{description&&<p className="cinema-rest-description">{description}</p>}<span className="cinema-rest-paused">{ended?'Replay available':'Paused'}</span></div>
        :<div className="cinema-rest-mark" style={{left:`${6+driftX*64}%`,top:`${8+driftY*78}%`}}><Pause size={15}/>{name} · {ended?'Finished':'Paused'}</div>}
    </div>)}
    {(notice||subtitleError)&&<div className="cinema-notice" role="status"><span data-status-tone={subtitleError?'error':undefined}>{subtitleError||notice}</span><button className="cinema-icon" aria-label="Dismiss player message" onClick={()=>{setNotice('');setSubtitleError('');}}><X size={18}/></button></div>}
    {jump&&!error&&!panel&&<div className={'cinema-jump '+(jump.seconds<0?'back':'ahead')} aria-hidden="true">
      {jump.seconds<0?<RotateCcw size={23}/>:<RotateCw size={23}/>}{Math.abs(jump.seconds)}s
    </div>}
    {showSkipIntro&&<button className="cinema-skip-intro" onClick={()=>{if(introEnd!==undefined)seek(introEnd);}}>Skip intro</button>}
    {showNext&&next&&<div className="cinema-up-next" role="region" aria-label="Up next">{nextArt&&<img className="cinema-up-next-art" src={nextArt} alt="" onError={event=>{event.currentTarget.style.visibility='hidden';}}/>}<div className="cinema-up-next-text"><span>{nextCountdown!==undefined?`Next episode in ${nextCountdown} s`:autoPlayNext&&!ended?'Up next · plays when this ends':'Up next'}</span><strong>{next.label}</strong>{next.title&&<p>{next.title}</p>}</div><button className={'cinema-action'+(nextCountdown!==undefined?' counting':'')} style={nextCountdown!==undefined?{'--next-progress':`${Math.round((1-nextCountdown/NEXT_COUNTDOWN)*100)}%`} as CSSProperties:undefined} onClick={playNext}><Play size={16} fill="currentColor"/> Play now</button><button className="cinema-icon" aria-label="Dismiss up next" onClick={()=>setNextDismissed(true)}><X size={18}/></button></div>}
    {panel&&<div className="cinema-menu" ref={menuRef} role="region" aria-label={panelNames[panel]}>
      <div className="cinema-menu-header">
        <h3><PanelIcon size={19} aria-hidden="true"/>{panelNames[panel]}</h3>
        <button className="cinema-icon" aria-label="Close player menu" onClick={()=>setPanel(undefined)}><X size={20}/></button>
      </div>
      <div className="cinema-menu-content">
      {panel==='audio'&&(audioPanel||<p className="cinema-audio-empty">No alternate audio tracks are available for this source on this device.</p>)}
      {panel==='subtitles'&&<>
        {subtitle&&isWebOS&&<div className="caption-timing-summary"><span><strong>Timing</strong> {describeDelay(timing.delay)}{timing.speed!==1?' · drift fix on':''}</span><button type="button" className="cinema-action" onClick={()=>setPanel('timing')}><Timer size={17}/> Adjust timing</button></div>}
        {subtitlePanel}
        {!panels?.subtitles&&!isWebOS&&<><p>{localSubtitle&&!localSubtitle.online?localSubtitle.label:'Load a subtitle file to add captions to this video.'}</p><label className="cinema-field">Subtitle file<input type="file" accept=".srt,.vtt" aria-label="Load subtitle file" onChange={event=>{void loadSubtitle(event.target.files?.[0]);event.currentTarget.value='';}}/></label></>}
        {!subtitleSelection&&subtitle&&!localSubtitle?.online&&<button className="cinema-text-action" onClick={()=>choose({kind:'off'})}>Turn subtitles off</button>}
        {!subtitleSelection&&choice&&<button className="cinema-text-action" onClick={()=>choose()}>Use automatic subtitles</button>}
        {subtitleSaveError&&<p role="alert">{subtitleSaveError}</p>}
        <div className="cinema-menu-divider"/><OnlineSubtitles search={online.search} retry={online.retry} language={captions.subtitleLanguage} active={localSubtitle} auto={captions.autoSubtitles} onAuto={autoSubtitles=>updateCaptions({autoSubtitles})} onLanguage={subtitleLanguage=>updateCaptions({subtitleLanguage})} onLoad={useSubtitleFile} onOff={()=>choose({kind:'off'})}/><div className="cinema-menu-divider"/><details className="caption-style-folder"><summary>Subtitle style and size</summary><CaptionStyleControls settings={captions} onChange={updateCaptions}/></details>
      </>}
      {panel==='timing'&&(subtitle?<SubtitleTimingControls timing={timing} onChange={next=>changeTiming(next)} remote={isWebOS} nextBusy={switchingVersion} status={syncStatus} onNextVersion={localSubtitle?.online&&online.search.results.filter(item=>sameLanguage(item.language,captions.subtitleLanguage)).length>1?()=>void nextVersion():undefined}/>:<p>Turn on subtitles to adjust their timing.</p>)}
      {panel==='download'&&<>{download?<><p>Save the original video, including every embedded audio and subtitle track.</p><a className="cinema-action" href={download.url} download={download.filename}><Download size={18}/> Download original file</a><p className="cinema-help">Keep this player open until the download finishes. Speed depends on available peers.</p><p className="cinema-filename">{download.filename}</p></>:url&&!/\.m3u8(?:\?|$)/i.test(url)?<><p>Open the video file to save it from your browser. Download availability depends on the source.</p><a className="cinema-action" href={url} target="_blank" rel="noreferrer"><ExternalLink size={18}/> Open video file</a></>:<p>This stream has no standalone download. Choose a source that provides an original video file.</p>}</>}
      {panel==='cast'&&<div className="cast-picker">
        {cast.active?<><p>Playing <strong>{name}</strong> on <strong>{cast.device||'your TV'}</strong>. Use the TV remote to pause or seek.</p>
          <button className="cinema-action" onClick={stopCasting}>
            <Square size={15} fill="currentColor"/>Stop casting
          </button>
        </>:<>
          {cast.scanning?<div className="cast-feedback" role="status">
            <LoaderCircle className="spin" size={24}/><strong>Looking for Cast devices…</strong>
          </div>:cast.devices.length?<><p>Choose a screen on your Wi-Fi network. Keep Hasimio open while casting.</p>
            <div className="cinema-cast-list" aria-busy={cast.busy}>
              {cast.devices.map(item=>{
                const connecting=cast.busy&&item.id===castTarget;
                return <button key={item.id} className="cinema-cast-device" disabled={cast.busy} data-connecting={connecting||undefined} onClick={()=>void startCast(item.id)}>
                  <Tv size={21} aria-hidden="true"/>
                  <span><strong>{item.name}</strong>{connecting?<small role="status">Connecting…</small>:item.model&&<small>{item.model}</small>}</span>
                  {connecting?<LoaderCircle className="spin" size={17}/>:<Cast size={18} aria-hidden="true"/>}
                </button>;
              })}
            </div>
          </>:<div className="cast-feedback" role="status">
            <Tv size={28} aria-hidden="true"/>
            <strong>{cast.scanError?'Device search failed':'No Cast devices found'}</strong>
            <p>{cast.scanError||'Turn on your TV, enable casting and connect it to the same Wi-Fi network.'}</p>
          </div>}
          <button className="cinema-text-action cast-retry" disabled={cast.scanning||cast.busy} onClick={()=>void cast.refreshDevices()}>
            <RefreshCw size={15} aria-hidden="true"/>Scan again
          </button>
        </>}
      </div>}
      {panel==='episodes'&&episodes&&episodes.length>1&&<>
        <div className="cinema-episode-toolbar">{episodeSeasons.length>1?<MediaChoiceMenu className="cinema-episode-season" label="Choose season" value={String(pickerSeason)} options={episodeSeasons.map(item=>({value:String(item.season),label:item.label,detail:`${(episodes??[]).filter(ep=>ep.season===item.season).length} episodes`}))} onChange={value=>setPickerSeason(Number(value))}/>:<span>{episodeSeasons[0]?.label||'Episodes'}</span>}<span>{seasonEpisodes.length} {seasonEpisodes.length===1?'episode':'episodes'}</span></div>
        <div className="cinema-episode-list">{seasonEpisodes.map(item=>{
          const current=item.id===videoId;
          return <button key={item.id} type="button" className={`cinema-episode-item${current?' is-current':''}`} aria-current={current?'true':undefined} disabled={cast.active||item.upcoming} onClick={()=>chooseEpisode(item.id)}>
            <span className="cinema-episode-num">E{item.number}</span>
            <span className="cinema-episode-meta"><strong>{item.title||`Episode ${item.number}`}</strong>{item.durationLabel&&<small>{item.durationLabel}</small>}</span>
            {current?<span className="cinema-episode-state">Now playing</span>:item.upcoming?<span className="cinema-episode-state">Upcoming</span>:item.watched?<Check size={15} className="cinema-episode-check" aria-label="Watched"/>:<span aria-hidden="true"/>}
          </button>;
        })}</div>
      </>}
      {panel==='settings'&&<>{sourceInfo?.detail&&<><h4>Playing file</h4><p className="cinema-file">{sourceInfo.detail}</p><div className="cinema-menu-divider"/></>}<label className="cinema-field">Playback speed<select value={rate} onChange={event=>setRate(Number(event.target.value))}>{[0.5,0.75,1,1.25,1.5,2].map(value=><option key={value} value={value}>{value}×{value===1?' · Normal':''}</option>)}</select></label><div className="cinema-menu-divider"/><label className="caption-toggle"><input type="checkbox" checked={autoPlayNext} onChange={event=>setAutoPlayNext(event.target.checked)}/><span>Play the next episode automatically</span></label><div className="cinema-menu-divider"/>{isWebOS?<><h4>Remote controls</h4><dl className="cinema-shortcuts"><div><dt>Subtitles later / earlier</dt><dd>CH ▲ / CH ▼</dd></div><div><dt>Same, with colour keys</dt><dd>Green / Red</dd></div><div><dt>Seek 10 seconds</dt><dd>◀ ▶ on the timeline</dd></div><div><dt>Close menu or player</dt><dd>Back</dd></div></dl></>:isAndroid?<AndroidPlaybackHelp television={isAndroidTV}/>:<><h4>Keyboard controls</h4><dl className="cinema-shortcuts"><div><dt>Play / pause</dt><dd><kbd>Space</kbd></dd></div><div><dt>Skip 10 seconds</dt><dd><kbd>J</kbd> <kbd>L</kbd> / <kbd>←</kbd> <kbd>→</kbd></dd></div><div><dt>Jump to 0–90%</dt><dd><kbd>0</kbd> – <kbd>9</kbd></dd></div><div><dt>Mute</dt><dd><kbd>M</kbd></dd></div><div><dt>Fullscreen</dt><dd><kbd>F</kbd></dd></div><div><dt>Subtitle options</dt><dd><kbd>C</kbd></dd></div>{(previous||next)&&<div><dt>Previous / next episode</dt><dd><kbd>P</kbd> <kbd>N</kbd></dd></div>}<div><dt>Subtitles earlier / later</dt><dd><kbd>[</kbd> <kbd>]</kbd></dd></div></dl></>}</>}
    </div></div>}
    <div className="cinema-bottom cinema-chrome"><div ref={seekRef} className="cinema-seek" data-seek-marker={seekCrest} style={{'--seek-crest-percent':crestPercent+'%','--seek-crest-offset':seekCrestOffset(crestPercent,isWebOS?14:13)+'px','--played':`${progress}%`,'--buffered':`${buffer}%`} as CSSProperties} onPointerMove={event=>{if(event.pointerType!=='mouse'||!duration)return;const box=event.currentTarget.getBoundingClientRect();const fraction=Math.min(1,Math.max(0,(event.clientX-box.left)/Math.max(1,box.width)));setSeekHover(fraction);}} onPointerLeave={()=>setSeekHover(undefined)}>{seekMarks.map(mark=><span key={mark.kind+mark.left} className={'cinema-seek-mark '+mark.kind} style={{left:`${mark.left}%`,width:`${mark.width}%`}} aria-hidden="true"/>)}{(scrubPosition!==undefined||seekHover!==undefined)&&duration>0&&<span className="cinema-seek-tip" style={{left:`clamp(34px,${scrubPosition===undefined?(seekHover??0)*100:progress}%,calc(100% - 34px))`}} aria-hidden="true">{playbackTime(scrubPosition??(seekHover??0)*duration)}{seekMarkAt(scrubPosition??(seekHover??0)*duration)&&<small>{seekMarkAt(scrubPosition??(seekHover??0)*duration)}</small>}</span>}<input aria-label="Seek video" aria-valuetext={`${playbackTime(displayPosition)} of ${playbackTime(duration)}`} type="range" min={0} max={duration||1} step={isWebOS?10:0.1} value={Math.min(displayPosition,duration||1)} disabled={!duration||(!url&&!onSeek)} onPointerDown={event=>{event.currentTarget.setPointerCapture(event.pointerId);scrubbing.current=true;scrubTarget.current=Number(event.currentTarget.value);setScrubPosition(scrubTarget.current);}} onChange={event=>{const value=Number(event.target.value);if(scrubbing.current){scrubTarget.current=value;setScrubPosition(value);}else seek(value);}} onPointerUp={()=>{if(scrubbing.current){scrubbing.current=false;seek(scrubTarget.current);setScrubPosition(undefined);}}} onPointerCancel={()=>{scrubbing.current=false;setScrubPosition(undefined);}} onBlur={()=>{if(scrubbing.current){scrubbing.current=false;seek(scrubTarget.current);setScrubPosition(undefined);}}}/>{seekCrest&&<CollectionSeekMarker crest={seekCrest}/>}</div><div className={previous||next?"cinema-toolbar cinema-toolbar-with-episodes":"cinema-toolbar"}><div className="cinema-transport"><button className="cinema-icon cinema-play" aria-label={playing?'Pause video':'Play video'} title={playing?'Pause (Space)':'Play (Space)'} disabled={!url||!!loading} onClick={togglePlay}>{playing?<Pause size={26} fill="currentColor"/>:<Play size={26} fill="currentColor"/>}</button><button className="cinema-icon cinema-skip" aria-label="Rewind 10 seconds" title="Back 10 seconds" disabled={!url} onClick={()=>skip(-10)}><RotateCcw size={24}/><span>10</span></button><button className="cinema-icon cinema-skip" aria-label="Forward 10 seconds" title="Forward 10 seconds" disabled={!url} onClick={()=>skip(10)}><RotateCw size={24}/><span>10</span></button>{!isWebOS&&<div className="cinema-volume"><button className="cinema-icon" aria-label={muted||volume===0?'Unmute audio':'Mute audio'} title="Mute (M)" onClick={()=>setMuted(value=>!value)}>{muted||volume===0?<VolumeX size={23}/>:<Volume2 size={23}/>}</button><input aria-label="Volume" type="range" min={0} max={1} step={0.01} value={muted?0:volume} onChange={event=>{setVolume(Number(event.target.value));setMuted(false);}}/></div>}<button type="button" className="cinema-time" title={remaining?'Show duration':'Show time remaining'} onClick={()=>setRemaining(!remaining)}>{playbackTime(displayPosition)} <span>{remaining?'· −':'/ '}{playbackTime(remaining?Math.max(0,duration-displayPosition):duration)}</span></button>
      {(previous||next)&&<div className="cinema-episodes" role="group" aria-label="Episode navigation">
        <button type="button" className="cinema-icon" aria-label="Previous episode" title={previous?'Previous episode · '+previous.label:'Previous episode'} disabled={!previous||cast.active} onClick={()=>switchEpisode(previous)}><SkipBack size={21}/></button>
        <button type="button" className="cinema-icon" aria-label="Next episode" title={next?'Next episode · '+next.label:'Next episode'} disabled={!next||cast.active} onClick={()=>switchEpisode(next)}><SkipForward size={21}/></button>
      </div>}
    </div><div className="cinema-tools">
      {episodes&&episodes.length>1&&onSelectEpisode&&<button data-player-menu className={`cinema-tool ${panel==='episodes'?'selected':''}`} aria-label="Episode list" aria-expanded={panel==='episodes'} title="Episodes" disabled={cast.active} onClick={event=>openPanel('episodes',event.currentTarget)}><ListVideo size={22}/><span className="control-caption">Episodes</span></button>}
      <button data-player-menu className={`cinema-tool ${panel==='audio'?'selected':''}`} aria-label="Audio and dub options" aria-expanded={panel==='audio'} title="Audio & dubs" onClick={event=>openPanel('audio',event.currentTarget)}><AudioLines size={22}/><span className="control-caption">Audio</span></button><button data-player-menu className={`cinema-tool ${panel==='subtitles'||subtitle?'selected':''}`} aria-label="Subtitle options" aria-expanded={panel==='subtitles'} title="Subtitles (C)" onClick={event=>openPanel('subtitles',event.currentTarget)}><Captions size={23}/><span className="control-caption">Subs</span></button>{subtitle&&<button data-player-menu className={`cinema-tool ${panel==='timing'?'selected':''}`} aria-label="Subtitle timing" aria-expanded={panel==='timing'} title="Subtitle timing ([ / ])" onClick={event=>openPanel('timing',event.currentTarget)}><Timer size={22}/><span className="control-caption">Sync</span></button>}{!isWebOS&&<button data-player-menu className={`cinema-icon ${panel==='download'?'selected':''}`} aria-label="Download options" aria-expanded={panel==='download'} title="Download" onClick={event=>openPanel('download',event.currentTarget)}><Download size={22}/></button>}{cast.available&&!isWebOS&&<button data-player-menu className={`cinema-icon cast-trigger ${cast.active||panel==='cast'?'selected':''}`} data-casting={cast.active||undefined} disabled={!url||!!loading||cast.busy} aria-expanded={panel==='cast'} aria-label={cast.active?`Stop casting${cast.device?` to ${cast.device}`:''}`:'Cast to TV'} title={cast.active?`Stop casting to ${cast.device||'your TV'}`:'Cast to TV'} onClick={event=>toggleCast(event.currentTarget)}>{cast.busy?<LoaderCircle className="spin" size={22}/>:<Cast size={22}/>}{cast.active&&<span className="cast-indicator" aria-hidden="true"/>}</button>}<button data-player-menu className={`cinema-icon ${panel==='settings'?'selected':''}`} aria-label="Playback settings" aria-expanded={panel==='settings'} title="Playback settings" onClick={event=>openPanel('settings',event.currentTarget)}><Settings2 size={22}/></button>{canPip&&!isWebOS&&<button className="cinema-icon" disabled={!url} aria-label={pip.active?'Return to normal window':'Picture in picture'} title={pip.active?'Return to normal window':'Picture in picture'} aria-pressed={pip.active} onClick={()=>void pictureInPicture()}><PictureInPicture2 size={23}/></button>}{!isWebOS&&<button className="cinema-icon" aria-label={fullscreen?'Exit fullscreen':'Enter fullscreen'} title="Fullscreen (F)" onClick={()=>void toggleFullscreen()}>{fullscreen?<Minimize size={23}/>:<Maximize size={23}/>}</button>}
    </div></div></div>
  </div>;
}
