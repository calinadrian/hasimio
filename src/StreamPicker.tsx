import {useEffect,useId,useRef,useState,useSyncExternalStore,type CSSProperties,type KeyboardEvent} from 'react';
import MediaChoiceMenu from './MediaChoiceMenu';
import {playbackSourceKey} from './quick-play';
import {CircleAlert,ArrowUpRight,AudioLines,BadgeCheck,Captions,Check,ChevronDown,ArrowRight,ExternalLink,HardDrive,ListVideo,LoaderCircle,Play,Puzzle,RefreshCw,Signal} from 'lucide-react';
import {type Stream,safeHttp} from './media';
import {EngineUnreachableError,inspectionWorkers,inspectStreamTracks} from './source-inspection';
import {EnginePanel,useEngine} from './EngineStatus';
import {type Quality} from '../shared/stream-info.mjs';
import {describeStream,availableQualities,defaultQuality,formatSize,sortSources,sourceLanguageMatches} from './stream-options';

import {sourceTrackInfo,subscribeTrackChanges,trackRevision,trackSourceKey} from './playback-tracks';
import {isWebOS} from './webos/platform';
import {hasColors,mediaAppearance} from './custom-colors';
import {usePlayerSettings} from './use-player-settings';
import {preferredQualityFor,type QualityKind} from './preferences';
const mobileEngine=import.meta.env.VITE_ANDROID==='true';

const SOURCE_PAGE=20;
const AUTO_CHECKS=8;
const CHECKING='Checking audio and subtitles…';
const sourceCount=(count:number)=>`${count.toLocaleString()} ${count===1?'source':'sources'}`;
const qualityLabel=(q:Quality)=>q==='2K'?'2K · 1440p':q==='4K'?'4K · 2160p':q==='Other'?'Original / unspecified':q;
// episodes: a series whose episode list is still loading, failed to load, or lists nothing yet. Sources are
// searched per episode, so until there is one the panel says why instead of "No sources available yet".
export type EpisodeWait='loading'|'failed'|'none';
// Keep track summaries to one line per category. Full names remain accessible
// through the row's Release details disclosure, not just hover.
function TrackLine({label,names,count}:{label:string;names:string[];count:number}){
  const Icon=label==='Audio'?AudioLines:Captions;
  const summary=names.slice(0,2).join(' · ')||'None';
  return <span className="source-track-line" title={names.join(' · ')||'None'}>
    <Icon size={15} aria-hidden="true"/>
    <strong>{label}{count>1&&<span>({count})</span>}</strong>
    <span className="source-track-names">{summary}</span>
    {names.length>2&&<small className="source-track-extra" aria-label={`${names.length-2} more languages`}>+{names.length-2}</small>}
  </span>;
}
function ReleaseTracks({label,tracks}:{label:'Audio'|'Subtitles';tracks:string[]}){
  const Icon=label==='Audio'?AudioLines:Captions;
  return <section className="release-tracks">
    <strong><Icon size={16} aria-hidden="true"/>{label} <small>{tracks.length} {tracks.length===1?'track':'tracks'}</small></strong>
    {tracks.length?<ul>{tracks.map((track,index)=><li key={index}>{track}</li>)}</ul>:<p>None in this file</p>}
  </section>;
}
/** Both the title shortcuts and the selected Sources filter support the same keys. */
function moveQualityFocus(event:KeyboardEvent<HTMLDivElement>){
  const key=event.key;
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(key))return;
  const buttons=Array.from(event.currentTarget.querySelectorAll('button'));
  const current=buttons.indexOf(document.activeElement as HTMLButtonElement);
  if(current<0)return;
  event.preventDefault();
  event.stopPropagation();
  const next=key==='Home'?0:key==='End'?buttons.length-1:(current+(key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;
  buttons[next]?.focus();
}
function QualityWarning({error,loading,onRetry}:{error:string;loading:boolean;onRetry:()=>void}){
  return <div className="quality-warning">
    <CircleAlert size={15} aria-hidden="true"/>
    <span role="status">{error}</span>
    <button type="button" disabled={loading} onClick={onRetry}><RefreshCw size={14} aria-hidden="true"/>Retry</button>
  </div>;
}
function SourceNotice({episodes,loading,error,onRetry,onManage}:{
  episodes?:EpisodeWait;loading:boolean;error:string;onRetry:()=>void;onManage:()=>void;
}){
  const pending=episodes?episodes==='loading':loading;
  const failed=episodes==='failed'||(!episodes&&!loading&&!!error);
  const Icon=pending?LoaderCircle:failed?CircleAlert:episodes?ListVideo:Puzzle;
  const title=episodes==='loading'?'Loading episodes':episodes==='failed'?'The episode list could not be loaded'
    :episodes==='none'?'No episodes are listed yet':pending?'Finding available sources'
    :failed?'Source search failed':'No sources available yet';
  const detail=episodes==='loading'?'We’ll check sources when the episode list arrives.'
    :episodes?'Sources are specific to each episode.':pending?'Checking your installed extensions.'
    :error||'Try another search or check your playback extensions.';
  return <div className={`source-notice${pending?' source-loading':''}${failed?' source-failure':''}`} role={failed?'alert':'status'}>
    <span className="notice-glyph"><Icon size={21} className={pending?'spin':''} aria-hidden="true"/></span>
    <div><h4>{title}</h4><p>{detail}</p></div>
    {!pending&&<div className="source-notice-actions">
      <button type="button" className="button secondary source-refresh" onClick={onRetry}><RefreshCw size={15}/> Try again</button>
      {!episodes&&<button type="button" className="button secondary" onClick={onManage}>Manage extensions <ArrowUpRight size={16}/></button>}
    </div>}
  </div>;
}
type PickerProps={
  videoId:string;kind?:QualityKind;streams:Stream[];loading:boolean;error:string;automatic?:boolean;
  onPlay:(stream:Stream)=>void;onRetry:()=>void;onManage:()=>void;episodes?:EpisodeWait;
  expanded:boolean;onChooseQuality?:(quality:Quality)=>void;recommended?:Stream;
};
export default function StreamPicker({streams,loading,error,automatic,onPlay,onRetry,onManage,videoId,episodes,kind='movie',expanded,onChooseQuality,recommended}:PickerProps) {
  const preferences=usePlayerSettings();
  const customColors=preferences.interfaceTheme==='classic'?preferences.customColors:undefined;
  const [checks,setChecks]=useState<Record<string,string>>({});const [checkAttempt,setCheckAttempt]=useState(0);useSyncExternalStore(subscribeTrackChanges,trackRevision);
  const [chosen,setChosen]=useState<Quality>();const [sort,setSort]=useState('seeders');
  const sheet=useRef<HTMLDivElement>(null);
  function showFirstResult(){
    const list=sheet.current,dialog=list?.closest('dialog');
    if(!list||!dialog)return;
    const header=dialog.querySelector('.dialog-bar')?.getBoundingClientRect();
    const top=list.getBoundingClientRect().top;
    if(header&&top<header.bottom)dialog.scrollTop-=header.bottom-top+5;
  }
  const [releaseDetails,setReleaseDetails]=useState<Set<string>>(()=>new Set());
  const qualityGroupId=useId(),recommendedKey=recommended?playbackSourceKey(recommended):undefined;
  const engine=useEngine();const engineSeen=useRef(engine.state);
  // Sources from the engine failed while it was missing; fetch them again once it appears.
  useEffect(()=>{const before=engineSeen.current;engineSeen.current=engine.state;if(engine.state==='ready'&&(before==='missing'||before==='outdated'))onRetry();},[engine.state,onRetry]);
  const options=streams.map(describeStream),qualities=availableQualities(options);
  const tiers=new Map<Quality,{count:number;min:number;max:number}>();
  for(const {quality:q,sizeBytes} of options){
    const tier=tiers.get(q)??{count:0,min:Infinity,max:0};
    tier.count++;
    if(sizeBytes&&sizeBytes>0&&Number.isFinite(sizeBytes)){
      tier.min=Math.min(tier.min,sizeBytes);
      tier.max=Math.max(tier.max,sizeBytes);
    }
    tiers.set(q,tier);
  }
  const quality=chosen&&qualities.includes(chosen)?chosen:defaultQuality(qualities,preferredQualityFor(preferences,kind));
  const sources=sortSources(options.filter(o=>o.quality===quality),sort);
  // Merged rows (the same release from several sources) count every source that listed them.
  const providers=[...new Set(sources.flatMap(o=>[o.provider,...(o.stream.alsoFrom??[])]))];
  // Keep the full list and its track checks behind the Sources action.
  // Loading and empty states remain visible on the title itself.
  const open=expanded||!options.length;
  // Long lists show a page at a time; only the best few seeded sources are checked automatically, the rest on request.
  const [visible,setVisible]=useState(SOURCE_PAGE);const [requested,setRequested]=useState<Set<string>>(()=>new Set());const [engineDown,setEngineDown]=useState(false);
  useEffect(()=>{setVisible(SOURCE_PAGE);setReleaseDetails(new Set());},[quality,sort,videoId,expanded]);
  const shown=sources.slice(0,visible);
  const autoChecked=new Set(shown.filter(o=>o.stream.infoHash&&o.seeders!==0).slice(0,AUTO_CHECKS).map(o=>trackSourceKey(o.stream,videoId)));
  const queued=(stream:Stream)=>{const hash=trackSourceKey(stream,videoId);return !!hash&&(autoChecked.has(hash)||requested.has(hash));};
  const sourceHashes=JSON.stringify(shown.filter(o=>queued(o.stream)).map(o=>trackSourceKey(o.stream,videoId)));
  useEffect(()=>{let live=true;const controller=new AbortController();
    // Checks connect to peers, so they wait until the source list is actually on screen.
    if(!open||automatic)return;
    const pending=[...new Map(shown.filter(o=>o.stream.infoHash&&queued(o.stream)).map(o=>[trackSourceKey(o.stream,videoId),o])).values()];
    async function checkSources(){while(live){const option=pending.shift();if(!option)return;const stream=option.stream,hash=trackSourceKey(stream,videoId);if(!live)return;if(!hash||sourceTrackInfo(stream,videoId).verified)continue;
      setChecks(previous=>({...previous,[hash]:CHECKING}));
      try{await inspectStreamTracks(stream,videoId,controller.signal);if(live)setChecks(previous=>({...previous,[hash]:''}));}catch(e){if(!live)return;
        // The engine is gone: stop here and say so once, instead of failing every source in turn.
        if(e instanceof EngineUnreachableError){live=false;controller.abort();setEngineDown(true);setChecks(previous=>Object.fromEntries(Object.entries({...previous,[hash]:''}).map(([key,value])=>[key,value===CHECKING?'':value])));return;}
        setChecks(previous=>({...previous,[hash]:e instanceof Error?e.message:'Could not inspect this source.'}));}
    }}
    setEngineDown(false);
    if(engine.state==='ready')void Promise.all(Array.from({length:inspectionWorkers},checkSources));return()=>{live=false;controller.abort();};
  },[sourceHashes,videoId,quality,checkAttempt,engine.state,open,automatic]);
  const checkSource=(stream:Stream)=>{const hash=trackSourceKey(stream,videoId);if(hash)setRequested(previous=>new Set(previous).add(hash));};
  // The title banner owns the Sources action. Keep this component mounted
  // to watch engine changes and preserve the chosen quality on return.
  const recommendedQuality=recommended?describeStream(recommended).quality:undefined;
  if(!open&&onChooseQuality)return <section className="source-overview" aria-label="Available qualities">
    <div className="quality-heading">
      <h3>Video quality</h3>
      {loading&&<LoaderCircle className="spin" size={16} aria-label="Checking more sources"/>}
    </div>
    <div className="source-overview-options" role="group" aria-label="Browse sources by quality"
      style={{'--quality-count':qualities.length} as CSSProperties} onKeyDown={moveQualityFocus}>
      {qualities.map(q=>{
        const {count,min,max}=tiers.get(q)!;
        const low=formatSize(min),high=formatSize(max);
        const sizes=max>0?low===high?low:`${low} – ${high}`:undefined;
        const suggested=q===recommendedQuality;
        const label=[qualityLabel(q),sourceCount(count),sizes,suggested?'Recommended for automatic playback':''].filter(Boolean).join(', ');
        return <button key={q} type="button" className={suggested?'recommended':undefined} data-source-shortcut={q}
          aria-label={label} title={label} onClick={()=>{setChosen(q);onChooseQuality(q);}}>
          <span className="quality-name">
            <strong>{q==='Other'?<><span className="quality-long">Unspecified</span><span className="quality-short">Other</span></>:q}</strong>
            {suggested&&<BadgeCheck className="quality-recommended" size={16} aria-hidden="true"/>}
            <span className="quality-count">{count.toLocaleString()}<span>{count===1?' source':' sources'}</span></span>
          </span>
          {sizes&&<small className="quality-size">{sizes}</small>}
          <ArrowRight className="quality-arrow" size={15} aria-hidden="true"/>
        </button>;
      })}
    </div>
    {engine.state!=='ready'&&<EnginePanel engine={engine}/>}
    {error&&engine.state==='ready'&&<QualityWarning error={error} loading={loading} onRetry={onRetry}/>}
  </section>;
  if(!open&&!error&&engine.state==='ready')return null;
  return <section className="stream-picker source-redesign" data-source-palette={preferences.sourcePalette} data-custom-media={hasColors(customColors)} data-custom-row={customColors?.hover||customColors?.surface?'true':undefined} style={mediaAppearance(customColors,preferences.sourcePalette)} aria-label="Playback sources">
    {engine.state!=='ready'&&<EnginePanel engine={engine}/>}
    {episodes||!options.length?
      (episodes||engine.state==='ready'||loading)&&<SourceNotice episodes={episodes} loading={loading} error={error} onRetry={onRetry} onManage={onManage}/>
    :<>
    {open&&loading&&options.length>0&&<p className="loading" role="status"><LoaderCircle size={16} className="spin"/> Checking remaining extensions. You can play now.</p>}
    {error&&options.length>0&&engine.state==='ready'&&<QualityWarning error={error} loading={loading} onRetry={onRetry}/>}
    {open&&<div className="source-sheet" ref={sheet}>
      <div className="source-sheet-toolbar" role="group" aria-label="Choose quality and sort sources"><div className="source-quality-field" style={{'--quality-count':qualities.length} as CSSProperties}><div className="source-quality-group" role="group" aria-label="Quality" onKeyDown={moveQualityFocus}>{qualities.map(q=>{
        const count=tiers.get(q)!.count;
        return <button type="button" key={q} aria-pressed={quality===q}
          aria-label={`${qualityLabel(q)}, ${sourceCount(count)}`} onClick={()=>{showFirstResult();setChosen(q);}}>
          <span className="source-quality-mark">{quality===q&&<Check size={14} aria-hidden="true"/>}</span>
          <span className="source-quality-label">{q==='Other'?'Other':q}</span>
          <small title={sourceCount(count)} data-unit={count===1?' source':' sources'}>{count}</small>
        </button>;
      })}</div></div>
        <div className="source-sort-field"><MediaChoiceMenu label="Sort sources" value={sort} options={[{value:'seeders',label:'Most seeders'},{value:'size',label:'Smallest file'}]} onChange={value=>{showFirstResult();setSort(value);}}/></div>
        <button type="button" className="source-refresh" aria-label="Refresh stream sources" title="Refresh sources" onClick={onRetry} disabled={loading}><RefreshCw size={17} className={loading?'spin':''} aria-hidden="true"/></button>
      </div>
      <div className="source-sheet-summary" role="status">
        <strong>{sourceCount(sources.length)} <span>·</span> {qualityLabel(quality)}</strong>
        <span>{providers.length===1?providers[0]:`${providers.length} providers`}</span>
      </div>
      {engineDown&&<div className="source-engine-down" role="alert"><p>Couldn't reach Hasimio Engine, so audio and subtitle checks stopped. You can still play a source.</p><button type="button" className="button secondary" onClick={()=>setCheckAttempt(n=>n+1)}><RefreshCw size={15}/> Retry checks</button></div>}
      <div className="source-sheet-list">{shown.map((option,index)=>{
        const info=sourceTrackInfo(option.stream,videoId),matches=sourceLanguageMatches(option.stream,videoId,preferences);
        const stream=option.stream,check=checks[trackSourceKey(stream,videoId)],direct=safeHttp(stream.url),external=safeHttp(stream.externalUrl)||(stream.ytId?`https://www.youtube.com/watch?v=${encodeURIComponent(stream.ytId)}`:undefined);
        const identity=`${stream.infoHash||stream.url||stream.externalUrl||stream.ytId||option.filename}:${stream.fileIdx??''}:${index}`,detailsOpen=releaseDetails.has(identity),detailsId=`${qualityGroupId}-release-${index}`;
        const key=playbackSourceKey(stream),isRecommended=Boolean(recommendedKey&&key&&recommendedKey===key);
        const formatSummary=[option.release,option.codec,stream.alsoFrom?.length?`Also on ${stream.alsoFrom.join(', ')}`:undefined].filter(Boolean).join(' · ');
        const verificationSummary=['Tracks verified',matches.audio?'Preferred audio':undefined,matches.subtitles?'Preferred subtitles':undefined].filter(Boolean).join(' · ');
        return <article className={'quality-source source-sheet-row'+(isRecommended?' recommended':'')} key={identity}>
          <div className="source-sheet-grid source-sheet-row-main">
            <div className="source-row-identity">
              <div className="source-row-provider"><strong title={option.provider}>{option.provider}</strong>{isRecommended&&<small title="Recommended for automatic playback"><BadgeCheck size={14} aria-hidden="true"/><span>Recommended</span></small>}</div>
              <div className="source-row-formats" title={formatSummary||qualityLabel(quality)}>
                {option.release?<span>{option.release}</span>:!option.codec&&<span>{qualityLabel(quality)}</span>}{option.codec&&<span>{option.codec}</span>}
                {!!stream.alsoFrom?.length&&<small>+{stream.alsoFrom.length} {stream.alsoFrom.length===1?'provider':'providers'}</small>}
              </div>
              <button type="button" className="source-release-toggle" aria-expanded={detailsOpen} aria-controls={detailsId} onClick={()=>setReleaseDetails(previous=>{const next=new Set(previous);if(next.has(identity))next.delete(identity);else next.add(identity);return next;})}>Release details <ChevronDown size={13} aria-hidden="true"/></button>
            </div>
            <div className="source-row-facts"><strong><HardDrive size={15} aria-hidden="true"/>{formatSize(option.sizeBytes)}</strong>{option.seeders!=null?<span className={option.seeders>0?'source-seeders':'source-seeders source-neutral'}><Signal size={15} aria-hidden="true"/>{option.seeders.toLocaleString()} {option.seeders===1?'seeder':'seeders'}</span>:direct&&!stream.infoHash?<small>Direct video</small>:!stream.infoHash?<small>{external?'External source':'Missing link'}</small>:<small>Seeders not reported</small>}</div>
            <div className="source-row-tracks" title={info.detail}>{info.verified?<><TrackLine label="Audio" names={info.audioNames} count={info.audioCount}/><TrackLine label="Subtitles" names={info.subtitleNames} count={info.subtitleCount}/><small className="source-verified" title={verificationSummary}><BadgeCheck size={15} aria-hidden="true"/><span>{verificationSummary}</span></small></>:stream.infoHash&&!check&&(!queued(stream)||engineDown)?<><span className="source-track-status">Tracks not checked</span><button type="button" className="source-track-retry" onClick={()=>{checkSource(stream);setCheckAttempt(n=>n+1);}}>Check tracks</button></>:stream.infoHash?<><span className="source-track-status" role="status" title={check||'Queued for track check.'}>{!check||check===CHECKING?<><LoaderCircle size={13} aria-hidden="true" className="spin"/> {check||'Queued for track check.'}</>:check}</span>{check&&check!==CHECKING&&<button type="button" className="source-track-retry" onClick={()=>setCheckAttempt(n=>n+1)}>Retry track check</button>}</>:<span className="source-track-status">{matches.subtitles?'Preferred subtitles included':direct?'Check tracks in the player':external?'Opens in your browser':'Tracks unavailable'}</span>}</div>
            {direct||stream.infoHash?<button className="source-sheet-play" aria-label={`Play ${option.provider} ${quality} source ${index+1}`} onClick={()=>onPlay(stream)}><Play size={14} fill="currentColor" aria-hidden="true"/> Play</button>:external?<a className="source-sheet-play" href={external} target="_blank" rel="noreferrer">Open <ExternalLink size={14}/></a>:<span className="source-unavailable">Unavailable</span>}
          </div>
          <div className="source-release-panel" id={detailsId} hidden={!detailsOpen}>
            {detailsOpen&&<>
              <div className="release-file">
                <strong>{option.provider}</strong>
                <span>{[qualityLabel(option.quality),option.release,option.codec].filter(Boolean).join(' · ')}</span>
                <p>{option.detail}</p>
                {!!stream.alsoFrom?.length&&<p>Also listed by {stream.alsoFrom.join(', ')}</p>}
              </div>
              {info.verified?<div className="release-track-groups">
                <ReleaseTracks label="Audio" tracks={info.audioLabels}/>
                <ReleaseTracks label="Subtitles" tracks={info.subtitleLabels}/>
              </div>:check&&check!==CHECKING?<p>{check}</p>:null}
            </>}
          </div>
        </article>;
      })}</div>
      {sources.length>shown.length&&<div className="source-sheet-footer"><span>Showing {shown.length} of {sources.length} sources</span><button type="button" className="source-sheet-more" onClick={()=>setVisible(count=>count+SOURCE_PAGE)}>Show {Math.min(SOURCE_PAGE,sources.length-shown.length)} more</button></div>}
    </div>}
    {open&&sources.some(o=>o.stream.infoHash||o.codec==='HEVC'||o.codec==='AV1')&&<p className="source-note">{sources.some(o=>o.stream.infoHash)?((isWebOS||mobileEngine)?'More seeders can help playback start faster. Video buffers in the TV’s bounded memory cache. ':'More seeders can help playback start faster. Torrent sources buffer locally. Public-source track checks connect to peers and read file headers. '):''}{sources.some(o=>o.codec==='HEVC'||o.codec==='AV1')?'HEVC and AV1 require a compatible browser and device.':''}</p>}
    </>}
  </section>;
}
