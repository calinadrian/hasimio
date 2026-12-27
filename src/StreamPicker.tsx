import {useEffect,useId,useRef,useState,useSyncExternalStore,type CSSProperties} from 'react';
import MediaChoiceMenu from './MediaChoiceMenu';
import {playbackSourceKey} from './quick-play';
import {ArrowUpRight,Check,ChevronDown,ExternalLink,ListVideo,LoaderCircle,Play,Puzzle,RefreshCw} from 'lucide-react';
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
const qualityLabel=(q:Quality)=>q==='2K'?'2K · 1440p':q==='4K'?'4K · 2160p':q==='Other'?'Original / unspecified':q;
// episodes: a series whose episode list is still loading, failed to load, or lists nothing yet. Sources are
// searched per episode, so until there is one the panel says why instead of "No sources available yet".
export type EpisodeWait='loading'|'failed'|'none';
// Keep track summaries to one line per category. Full names remain accessible
// through the row's Release details disclosure, not just hover.
function TrackLine({label,names}:{label:string;names:string[]}){
  const summary=names.slice(0,2).join(' · ')||'None';
  return <span className="source-track-line" title={names.join(' · ')||'None'}><strong>{label}</strong><span className="source-track-names">{summary}</span>{names.length>2&&<small className="source-track-extra">+{names.length-2}</small>}</span>;
}
export default function StreamPicker({streams,loading,error,automatic,onPlay,onRetry,onManage,videoId,episodes,kind='movie',expanded:expandedInput,onExpand,recommended}:{videoId:string;kind?:QualityKind;streams:Stream[];loading:boolean;error:string;automatic?:boolean;onPlay:(stream:Stream)=>void;onRetry:()=>void;onManage:()=>void;episodes?:EpisodeWait;expanded?:boolean;onExpand?:()=>void;recommended?:Stream}) {
  const preferences=usePlayerSettings();
  const [checks,setChecks]=useState<Record<string,string>>({});const [checkAttempt,setCheckAttempt]=useState(0);useSyncExternalStore(subscribeTrackChanges,trackRevision);
  const [chosen,setChosen]=useState<Quality>();const [localExpanded,setLocalExpanded]=useState(false);const expanded=expandedInput??localExpanded;const [sort,setSort]=useState('seeders');
  const [releaseDetails,setReleaseDetails]=useState<Set<string>>(()=>new Set());
  const qualityGroupId=useId(),recommendedKey=recommended?playbackSourceKey(recommended):undefined;
  const engine=useEngine();const engineSeen=useRef(engine.state);
  // Sources from the engine failed while it was missing; fetch them again once it appears.
  useEffect(()=>{const before=engineSeen.current;engineSeen.current=engine.state;if(engine.state==='ready'&&(before==='missing'||before==='outdated'))onRetry();},[engine.state,onRetry]);
  const options=streams.map(describeStream),qualities=availableQualities(options);
  const quality=chosen&&qualities.includes(chosen)?chosen:defaultQuality(qualities,preferredQualityFor(preferences,kind));
  const sources=sortSources(options.filter(o=>o.quality===quality),sort);
  // Merged rows (the same release from several sources) count every source that listed them.
  const providers=[...new Set(sources.flatMap(o=>[o.provider,...(o.stream.alsoFrom??[])]))];
  // One-click Play covers the usual case, so the full list waits behind a disclosure. A partial failure (one
  // extension down while others answered) is shown as a note instead of forcing the list open.
  const open=expanded||!options.length;
  // Long lists show a page at a time; only the best few seeded sources are checked automatically, the rest on request.
  const [visible,setVisible]=useState(SOURCE_PAGE);const [requested,setRequested]=useState<Set<string>>(()=>new Set());const [engineDown,setEngineDown]=useState(false);
  useEffect(()=>{setVisible(SOURCE_PAGE);setReleaseDetails(new Set());},[quality,sort,videoId]);
  const shown=sources.slice(0,visible);
  const autoChecked=new Set(shown.filter(o=>o.stream.infoHash&&o.seeders!==0).slice(0,AUTO_CHECKS).map(o=>trackSourceKey(o.stream,videoId)));
  const queued=(stream:Stream)=>{const hash=trackSourceKey(stream,videoId);return !!hash&&(autoChecked.has(hash)||requested.has(hash));};
  const sourceHashes=JSON.stringify(shown.filter(o=>queued(o.stream)).map(o=>trackSourceKey(o.stream,videoId)));
  useEffect(()=>{let live=true;const controller=new AbortController();
    // Checks connect to peers, so they wait until the source list is actually on screen.
    if(!open||automatic)return;
    const pending=[...new Map(shown.filter(o=>o.stream.infoHash&&queued(o.stream)).map(o=>[trackSourceKey(o.stream,videoId),o])).values()];
    async function checkSources(){while(live){const option=pending.shift();if(!option)return;const stream=option.stream,hash=trackSourceKey(stream,videoId);if(!live)return;if(!hash||sourceTrackInfo(stream,videoId).verified)continue;
      setChecks(previous=>({...previous,[hash]:'Checking audio and subtitles…'}));
      try{await inspectStreamTracks(stream,videoId,controller.signal);if(live)setChecks(previous=>({...previous,[hash]:''}));}catch(e){if(!live)return;
        // The engine is gone: stop here and say so once, instead of failing every source in turn.
        if(e instanceof EngineUnreachableError){live=false;controller.abort();setEngineDown(true);setChecks(previous=>Object.fromEntries(Object.entries({...previous,[hash]:''}).map(([key,value])=>[key,value==='Checking audio and subtitles…'?'':value])));return;}
        setChecks(previous=>({...previous,[hash]:e instanceof Error?e.message:'Could not inspect this source.'}));}
    }}
    setEngineDown(false);
    if(engine.state==='ready')void Promise.all(Array.from({length:inspectionWorkers},checkSources));return()=>{live=false;controller.abort();};
  },[sourceHashes,videoId,quality,checkAttempt,engine.state,open,automatic]);
  const checkSource=(stream:Stream)=>{const hash=trackSourceKey(stream,videoId);if(hash)setRequested(previous=>new Set(previous).add(hash));};
  return <section className="stream-picker source-redesign" data-source-palette={preferences.sourcePalette} data-custom-media={hasColors(preferences.customColors)} data-custom-row={preferences.customColors?.hover||preferences.customColors?.surface?'true':undefined} style={mediaAppearance(preferences.customColors,preferences.sourcePalette)} aria-label="Playback sources">
    <div className="stream-picker-heading"><div><h3>Sources</h3>{expanded&&!loading&&!episodes&&<p>Choose a quality, then compare available sources.</p>}</div><button className="source-refresh" aria-label={episodes?'Reload the episode list':'Refresh stream sources'} onClick={onRetry} disabled={loading||episodes==='loading'}><RefreshCw size={16} className={loading||episodes==='loading'?'spin':''}/><span>Refresh</span></button></div>
    {engine.state!=='ready'&&<EnginePanel engine={engine}/>}
    {episodes==='loading'?<div className="source-loading" role="status"><LoaderCircle size={20} className="spin"/><div><strong>Loading episodes</strong><p>Sources are searched as soon as the episode list arrives.</p></div></div>
    :episodes==='failed'?<div className="stream-empty"><ListVideo size={28}/><h4>The episode list could not be loaded</h4><p>Sources are searched per episode. Check your connection, then try again.</p><button className="button secondary" onClick={onRetry}><RefreshCw size={16}/> Try again</button></div>
    :episodes==='none'?<div className="stream-empty"><ListVideo size={28}/><h4>No episodes are listed yet</h4><p>Sources can be searched once an episode is listed.</p></div>:<>
    {open&&loading&&options.length>0&&<p className="loading" role="status"><LoaderCircle size={16} className="spin"/> Checking remaining extensions. You can play now.</p>}
    {error&&options.length>0&&engine.state==='ready'&&<p className="source-partial-error" role="status">{error}</p>}
    {loading&&!options.length?<div className="source-loading" role="status"><LoaderCircle size={20} className="spin"/><div><strong>Finding available sources</strong><p>Checking your installed extensions.</p></div></div>:options.length&&!open?<button type="button" className="sources-toggle" aria-expanded="false" onClick={()=>{if(onExpand)onExpand();else setLocalExpanded(true);}}><span><strong>{options.length} {options.length===1?'source':'sources'}</strong> in {qualities.length} {qualities.length===1?'quality':'qualities'}{loading&&<span className="sources-toggle-checking" role="status"><LoaderCircle size={13} className="spin"/> Checking more.</span>}</span><span>Choose quality and source <ChevronDown size={16}/></span></button>:options.length?<div className="source-sheet">
      <div className="source-sheet-toolbar"><div className="source-quality-field" style={{'--quality-count':qualities.length} as CSSProperties}><div className="source-quality-group" role="group" aria-label="Quality" onKeyDown={event=>{
        if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
        const buttons=Array.from(event.currentTarget.querySelectorAll('button')),index=buttons.indexOf(document.activeElement as HTMLButtonElement);
        if(index<0)return;event.preventDefault();event.stopPropagation();buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length]?.focus();
      }}>{qualities.map(q=><button type="button" key={q} aria-pressed={quality===q} aria-label={`${qualityLabel(q)}, ${options.filter(o=>o.quality===q).length} sources`} onClick={()=>setChosen(q)}><span className="source-quality-mark">{quality===q&&<Check size={14} aria-hidden="true"/>}</span><span className="source-quality-label">{q==='Other'?'Original':q}</span><small title={String(options.filter(o=>o.quality===q).length)}>{options.filter(o=>o.quality===q).length}</small></button>)}</div></div>
        <div className="source-sort-field"><MediaChoiceMenu label="Sort sources" value={sort} options={[{value:'seeders',label:'Most seeders'},{value:'size',label:'Smallest file'}]} onChange={setSort}/></div>
      </div>
      <div className="source-sheet-summary"><span><strong>{sources.length} {quality==='Other'?'original / unspecified':quality} {sources.length===1?'source':'sources'}</strong> available{providers.length===1?` from ${providers[0]}`:''}</span><span className="source-sheet-sort-summary">Sorted by {sort==='size'?'smallest file':'seeders'}</span></div>
      {engineDown&&<div className="source-engine-down" role="alert"><p>Couldn't reach Hasimio Engine, so audio and subtitle checks stopped. You can still play a source.</p><button type="button" className="button secondary" onClick={()=>setCheckAttempt(n=>n+1)}><RefreshCw size={15}/> Retry checks</button></div>}
      <div className="source-sheet-columns source-sheet-grid" aria-hidden="true"><span>Source</span><span>File / Availability</span><span>Audio / Subtitles</span><span>Action</span></div>
      <div className="source-sheet-list">{shown.map((option,index)=>{
        const info=sourceTrackInfo(option.stream,videoId),matches=sourceLanguageMatches(option.stream,videoId,preferences);
        const stream=option.stream,check=checks[trackSourceKey(stream,videoId)],direct=safeHttp(stream.url),external=safeHttp(stream.externalUrl)||(stream.ytId?`https://www.youtube.com/watch?v=${encodeURIComponent(stream.ytId)}`:undefined);
        const identity=`${stream.infoHash||stream.url||stream.externalUrl||stream.ytId||option.filename}:${stream.fileIdx??''}:${index}`,detailsOpen=releaseDetails.has(identity),detailsId=`${qualityGroupId}-release-${index}`;
        const key=playbackSourceKey(stream),isRecommended=Boolean(recommendedKey&&key&&recommendedKey===key);
        const formatSummary=[option.release,option.codec,stream.alsoFrom?.length?`Also on ${stream.alsoFrom.join(', ')}`:undefined].filter(Boolean).join(' · ');
        const verificationSummary=['Verified',matches.audio?'Preferred audio':undefined,matches.subtitles?'Preferred subtitles':undefined].filter(Boolean).join(' · ');
        return <article className="quality-source source-sheet-row" key={identity}>
          <div className="source-sheet-grid source-sheet-row-main">
            <div className="source-row-identity">
              <div className="source-row-provider"><strong title={option.provider}>{option.provider}</strong>{isRecommended&&<small>Recommended</small>}</div>
              <div className="source-row-formats" title={formatSummary}>{formatSummary}</div>
              <button type="button" className="source-release-toggle" aria-expanded={detailsOpen} aria-controls={detailsId} onClick={()=>setReleaseDetails(previous=>{const next=new Set(previous);if(next.has(identity))next.delete(identity);else next.add(identity);return next;})}>Release details <ChevronDown size={13} aria-hidden="true"/></button>
            </div>
            <div className="source-row-facts"><strong>{formatSize(option.sizeBytes)}</strong>{option.seeders!=null?<span className={option.seeders>0?'source-seeders':'source-seeders source-neutral'}>{option.seeders.toLocaleString()} {option.seeders===1?'seeder':'seeders'}</span>:direct&&!stream.infoHash?<small>Direct video</small>:external&&!stream.infoHash?<small>External source</small>:<small>Seeders not reported</small>}</div>
            <div className="source-row-tracks" title={info.detail}>{info.verified?<><TrackLine label="Audio" names={info.audioNames}/><TrackLine label="Subtitles" names={info.subtitleNames}/><small className="source-verified" title={verificationSummary}><Check size={13} aria-hidden="true"/><span>{verificationSummary}</span></small></>:stream.infoHash&&!check&&(!queued(stream)||engineDown)?<><span className="source-track-status">Tracks not checked</span><button type="button" className="source-track-retry" onClick={()=>{checkSource(stream);setCheckAttempt(n=>n+1);}}>Check tracks</button></>:stream.infoHash?<><span className="source-track-status" role="status" title={check||'Queued for track check.'}>{!check||check==='Checking audio and subtitles.'?<><LoaderCircle size={13} aria-hidden="true" className="spin"/> {check||'Queued for track check.'}</>:check}</span>{check&&check!=='Checking audio and subtitles.'&&<button type="button" className="source-track-retry" onClick={()=>setCheckAttempt(n=>n+1)}>Retry track check</button>}</>:<><span className="source-track-status">{matches.subtitles?'Preferred subtitles included':'Tracks available in player'}</span><small className="source-track-secondary">{direct?'Direct video':'External source'}</small></>}</div>
            {direct||stream.infoHash?<button className="source-sheet-play" aria-label={`Play ${option.provider} ${quality} source ${index+1}`} onClick={()=>onPlay(stream)}><Play size={14} fill="currentColor" aria-hidden="true"/> Play</button>:external?<a className="source-sheet-play" href={external} target="_blank" rel="noreferrer">Open <ExternalLink size={14}/></a>:<span className="source-unavailable">Unavailable</span>}
          </div>
          <div className="source-release-panel" id={detailsId} hidden={!detailsOpen}><strong>Release details</strong><p><strong>{option.provider}</strong>{stream.alsoFrom?.length?<> · Also listed by {stream.alsoFrom.join(', ')}</>:null}{option.release||option.codec?<><br/>{[option.release,option.codec].filter(Boolean).join(' · ')}</>:null}</p><p>{option.detail}</p>{info.verified?<><p><strong>Audio</strong> ({info.audioCount} {info.audioCount===1?'track':'tracks'}): {info.audioNames.join(' · ')||'None'}<br/><strong>Subtitles</strong> ({info.subtitleCount} {info.subtitleCount===1?'track':'tracks'}): {info.subtitleNames.join(' · ')||'None'}</p><p>{info.detail||'No embedded audio or subtitle tracks.'}</p></>:check&&check!=='Checking audio and subtitles.'?<p>{check}</p>:null}</div>
        </article>;
      })}</div>
      <div className="source-sheet-footer"><span>Showing {shown.length} of {sources.length} sources</span>{sources.length>shown.length&&<button type="button" className="source-sheet-more" onClick={()=>setVisible(count=>count+SOURCE_PAGE)}>Show {Math.min(SOURCE_PAGE,sources.length-shown.length)} more</button>}</div>
    </div>:engine.state==='ready'&&(loading||!error)?<div className="stream-empty"><Puzzle size={28}/><h4>No sources available yet</h4><p>Try refreshing, or enable a playback extension.</p><button className="button secondary" onClick={onManage}>Manage extensions <ArrowUpRight size={16}/></button></div>:null}
    {open&&sources.length>0&&<p className="source-note">{sources.some(o=>o.stream.infoHash)?((isWebOS||mobileEngine)?'More seeders can help playback start faster. Video buffers in the TV’s bounded memory cache. ':'More seeders can help playback start faster. Torrent sources buffer locally. Public-source track checks connect to peers and read file headers. '):''}{sources.some(o=>o.codec==='HEVC'||o.codec==='AV1')?'HEVC and AV1 require a compatible browser and device.':''}</p>}
    {error&&!options.length&&engine.state==='ready'&&<p className="error" role="alert">{error}</p>}</>}
  </section>;
}

