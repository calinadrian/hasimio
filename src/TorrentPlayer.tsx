import type {PlaybackStartup} from './quick-play';
import {useEffect,useRef,useState} from 'react';
import {LoaderCircle,Radio,RefreshCw,X,Play,FileVideo} from 'lucide-react';
import {type Stream} from './media';
import Player,{type PlayerEpisode} from './Player';
import {resumePosition} from './playback-progress';
import {engineUrl} from './engine';
import {usePlayerSettings} from './use-player-settings';
import {POLL_FAILURE_LIMIT,torrentPollDelay,episodeHeading} from './player-utils';
import {useSubtitleSelection} from './subtitle-selection';
import type {EpisodeAction} from './next-episode';
import {isWebOS,isTizen} from './webos/platform';
import TVTorrentPlayer from './webos/TorrentPlayer';
import PlaybackLoading from './PlaybackLoading';
import {debridInfoHash,debridName} from './debrid';

import {type MediaTrack,audioAction,defaultAudioTrack,trackLabel,saveTrackSummary,sameLanguage,preferredTrack} from './playback-tracks';
const STALL_MS=30000;
type Session={duration?:number;id:string;state:'buffering'|'ready'|'error';error?:string;files:{index:number;name:string;length:number}[];selected?:number;numPeers:number;downloadSpeed:number;downloaded:number;progress:number;mediaUrl?:string;audioTracks?:MediaTrack[];subtitleTracks?:MediaTrack[];subtitle?:{track:number;state:'preparing'|'ready'|'error';error?:string;url:string};audio?:{state:'preparing'|'ready'|'error';track:number;attempt?:number;start?:number;offset?:number;error?:string;mediaUrl?:string}};
async function request(url:string,options?:RequestInit):Promise<Session>{const response=await fetch(engineUrl(url),options);if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Hasimio Engine is unavailable. Start it on this PC (npm run engine), or keep Hasimio running with npm run dev or npm run preview.');const result=await response.json();if(!response.ok)throw new Error(result.error || 'The local streaming service did not respond.');return result;}
type Props={startup?:PlaybackStartup;stream:Stream;videoId:string;onClose:()=>void;title?:string;progressKey?:string;titleKey?:string;episodeLabel?:string;episodeTitle?:string;episodes?:PlayerEpisode[];onSelectEpisode?:(id:string)=>void;previous?:EpisodeAction;next?:EpisodeAction;backdrop?:string;description?:string;onSources?:()=>void;onNearEnd?:()=>void};
export default function TorrentPlayer(props:Props){return isWebOS||import.meta.env.VITE_ANDROID==='true'?<TVTorrentPlayer {...props}/>:<DesktopTorrentPlayer {...props}/>;}
function DesktopTorrentPlayer({startup,stream,videoId,onClose,title,progressKey,titleKey,episodeLabel,episodeTitle,episodes,onSelectEpisode,previous,next,backdrop,description,onSources,onNearEnd}:Props) {
  const [session,setSession]=useState<Session>();const [error,setError]=useState('');const [attempt,setAttempt]=useState(0);const [choosing,setChoosing]=useState(false);const sessionId=useRef<string|undefined>(undefined);
  const stopCurrent=useRef<(()=>void)|undefined>(undefined);
  const [compatible,setCompatible]=useState(true);const [seekStart,setSeekStart]=useState(()=>resumePosition(progressKey));
  const [manualTrack,setTrack]=useState<number>();const [tracksError,setTracksError]=useState('');const [tracksLoading,setTracksLoading]=useState(false);const [tracksAttempt,setTracksAttempt]=useState(0);
  const [subtitleAttempt,setSubtitleAttempt]=useState(0);const [subtitleError,setSubtitleError]=useState('');
  const [audioFailure,setAudioFailure]=useState<{track:number;message:string}>();const [audioAttempt,setAudioAttempt]=useState(0);
  const preferences=usePlayerSettings();
  const [audioLanguage]=useState(preferences.audioLanguage);
  const [defaultAudioFallback,setDefaultAudioFallback]=useState(false);
  const defaultTrack=defaultAudioTrack(session?.audioTracks);
  const preferredAudio=preferredTrack(session?.audioTracks??[],audioLanguage)?.index;
  const track=manualTrack??(defaultAudioFallback?undefined:preferredAudio)??defaultTrack;
  const audioError=audioFailure?.track===track?audioFailure.message:undefined;
  const automaticAudioFailed=compatible&&manualTrack===undefined&&track!==defaultTrack&&
    !!(audioError||session?.audio?.track===track&&session.audio.state==='error');
  useEffect(()=>{if(automaticAudioFailed)setDefaultAudioFallback(true);},[automaticAudioFailed]);
  const subtitleSelection=useSubtitleSelection(progressKey??videoId);
  const {choice,choose:chooseSubtitle}=subtitleSelection;
  // Debrid links name their torrent after the key, so the key never reaches saved subtitle choices.
  const subtitleSource=(stream.infoHash?.toLowerCase()??debridInfoHash(stream.url)??'link')+':'+session?.selected;
  const supportedSubtitles=session?.subtitleTracks?.filter(item=>item.supported)??[];
  let embeddedSubtitle:MediaTrack|undefined;
  if(choice?.kind==='embedded'){
    if(choice.source===subtitleSource)embeddedSubtitle=supportedSubtitles.find(item=>item.index===choice.index);
    else if(choice.language!=='und'){
      const matches=supportedSubtitles.filter(item=>sameLanguage(item.language,choice.language)&&item.title===choice.title);
      if(matches.length===1)embeddedSubtitle=matches[0];
    }
  }else if(!choice&&preferences.autoSubtitles)embeddedSubtitle=preferredTrack(supportedSubtitles,preferences.subtitleLanguage);
  const embeddedIndex=embeddedSubtitle?.index;
  const automaticFile=useRef(true);
  useEffect(()=>{let live=true;let timer:ReturnType<typeof setTimeout>;let failures=0;const started=Date.now();const controller=new AbortController();setError('');setSession(undefined);setCompatible(true);setSeekStart(resumePosition(progressKey));setTrack(undefined);setDefaultAudioFallback(false);automaticFile.current=true;
    // A single missed status check must not tear down a video that is playing; only repeated failures do.
    async function poll(id:string){try{const status=await request(`/api/torrents/${id}`,{signal:controller.signal});if(!live)return;failures=0;setSession(status);if(status.state==='error'){setError(status.error || 'Torrent playback failed.');return;}const elapsed=Date.now()-started;timer=setTimeout(()=>poll(id),torrentPollDelay(status.state==='buffering'||status.audio?.state==='preparing'||(!status.audio&&elapsed<15000),elapsed));}catch(e){if(!live||(e as Error)?.name==='AbortError')return;if(++failures<POLL_FAILURE_LIMIT){timer=setTimeout(()=>poll(id),1500);return;}setError(e instanceof Error?e.message:'Could not check buffering status.');}}
    request('/api/torrents',{method:'POST',...(isTizen?{}:{signal:controller.signal}),headers:{'Content-Type':'application/json'},body:JSON.stringify(stream.infoHash?{infoHash:stream.infoHash,fileIdx:stream.fileIdx,videoId}:{url:stream.url,filename:stream.filename,videoId})}).then(result=>{if(!live){void fetch(engineUrl(`/api/torrents/${result.id}`),{method:'DELETE',keepalive:true}).catch(()=>{});return;}sessionId.current=result.id;setSession(result);void poll(result.id);}).catch(e=>{if(live&&(e as Error)?.name!=='AbortError')setError(e instanceof Error?e.message:'Could not start torrent playback.');});
    const leave=()=>{if(sessionId.current){const id=sessionId.current;sessionId.current=undefined;void fetch(engineUrl(`/api/torrents/${id}`),{method:'DELETE',keepalive:true}).catch(()=>{});}};
    const stop=()=>{live=false;controller.abort();clearTimeout(timer);leave();};
    const suspend=()=>{if(document.hidden)stop();};
    stopCurrent.current=stop;window.addEventListener('pagehide',stop);if(isTizen)document.addEventListener('visibilitychange',suspend);
    return()=>{stop();if(stopCurrent.current===stop)stopCurrent.current=undefined;window.removeEventListener('pagehide',stop);document.removeEventListener('visibilitychange',suspend);};
  },[stream.infoHash,stream.url,stream.fileIdx,videoId,attempt]);
  useEffect(()=>{let live=true;const controller=new AbortController();setTracksError('');if(!session?.id||session.selected==null||session.state!=='ready')return;setTracksLoading(true);
    request('/api/torrents/'+session.id+'/audio-tracks',{signal:controller.signal}).then(value=>{if(live)setSession(value);}).catch(e=>{if(live)setTracksError(e instanceof Error?e.message:'Could not read audio and subtitle tracks.');}).finally(()=>{if(live)setTracksLoading(false);});
    return()=>{live=false;controller.abort();};
  },[session?.id,session?.selected,session?.state,tracksAttempt]);
  useEffect(()=>{let live=true;setAudioFailure(undefined);
    const plan=audioAction({ready:!!session?.id&&session.selected!=null&&session.state==='ready',compatible,audioTracks:session?.audioTracks,tracksError});
    if(!session||plan.action==='wait')return;
    if(plan.action==='fail'){setAudioFailure({track,message:plan.message});return;}
    if(plan.action==='start'){request(`/api/torrents/${session.id}/audio`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({track,start:seekStart,attempt:audioAttempt})}).then(value=>{if(live)setSession(value);}).catch(e=>{if(live)setAudioFailure({track,message:e instanceof Error?e.message:'Compatible audio could not start.'});});}
    else{request(`/api/torrents/${session.id}/audio`,{method:'DELETE'}).then(value=>{if(live)setSession(value);}).catch(()=>{});}
    return()=>{live=false;};
  },[session?.id,session?.selected,session?.state,session?.audioTracks?.length,tracksError,compatible,track,seekStart,audioAttempt]);
  useEffect(()=>{if(session?.audioTracks&&session.subtitleTracks&&stream.infoHash)saveTrackSummary(stream.infoHash,videoId,session.audioTracks,session.subtitleTracks,automaticFile.current&&(stream.fileIdx===undefined||stream.fileIdx===session.selected)?stream.fileIdx:session.selected,session.selected);},[session?.id,session?.selected,session?.audioTracks?.length,session?.subtitleTracks?.length,stream.infoHash,stream.fileIdx,videoId]);
  useEffect(()=>{let live=true;setSubtitleError('');if(!session?.id||session.selected==null||session.state!=='ready')return;
    request('/api/torrents/'+session.id+'/subtitles/'+(embeddedIndex??0),{method:embeddedIndex===undefined?'DELETE':'POST'}).then(value=>{if(live)setSession(value);}).catch(e=>{if(live)setSubtitleError(e instanceof Error?e.message:'Could not prepare subtitles.');});return()=>{live=false;};
  },[session?.id,session?.selected,session?.state,embeddedIndex,subtitleAttempt]);
  async function retryAudio(){if(!session)return;startup?.retrying?.();try{await request(`/api/torrents/${session.id}/audio`,{method:'DELETE'});setSession(previous=>previous?{...previous,audio:undefined}:previous);setAudioAttempt(n=>n+1);}catch(e){setAudioFailure({track,message:e instanceof Error?e.message:'Could not restart audio conversion.'});}}
  async function choose(index:number){if(!session)return;setChoosing(true);try{const updated=await request(`/api/torrents/${session.id}`,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({fileIndex:index})});setSeekStart(resumePosition(progressKey));automaticFile.current=false;setTrack(undefined);setDefaultAudioFallback(false);setSession(updated);}catch(e){setError(e instanceof Error?e.message:'Could not select that video.');}finally{setChoosing(false);}}
  const audioProblem=compatible?(audioError||(session?.audio?.track===track&&(session.audio.start??0)===seekStart&&(session.audio.attempt??0)===audioAttempt?session.audio.error:undefined)):undefined;
  // A swarm that never sends data leaves no error behind, only "Connecting…" forever. Before the first frame,
  // no new bytes for STALL_MS counts as a failure, so the next ranked source takes over.
  const stall=useRef({bytes:-1,at:0});
  const stalled=!!startup&&!!stream.infoHash&&!error&&!!session&&session.state!=='error'&&session.progress<1&&!(session.state==='ready'&&session.selected==null);
  useEffect(()=>{
    if(!stalled){stall.current={bytes:-1,at:0};return;}
    const bytes=session?.downloaded??0;
    if(bytes!==stall.current.bytes)stall.current={bytes,at:Date.now()};
    const timer=setTimeout(()=>setError(`No video data arrived from this source in ${STALL_MS/1000} seconds.`),Math.max(0,stall.current.at+STALL_MS-Date.now()));
    return()=>clearTimeout(timer);
  },[stalled,session?.downloaded]);
  useEffect(()=>{
    if(isTizen&&error)stopCurrent.current?.();
    if(error||(audioProblem&&!automaticAudioFailed))startup?.failed();
  },[error,audioProblem,automaticAudioFailed,startup]);
  if(session?.mediaUrl&&!error){
    const subtitleTrack=embeddedSubtitle&&session.subtitle?.track===embeddedSubtitle.index&&session.subtitle.state==='ready'?{url:engineUrl(session.subtitle.url),label:trackLabel(embeddedSubtitle,'Subtitle'),language:embeddedSubtitle.language}:undefined;
    const subtitleProblem=subtitleError||(embeddedSubtitle&&session.subtitle?.track===embeddedSubtitle.index?session.subtitle?.error:undefined);
    const audioReady=compatible&&session.audio?.track===track&&(session.audio.start??0)===seekStart&&(session.audio.attempt??0)===audioAttempt;
    // The server reports the keyframe that compatible audio really starts from.
    const url=compatible?(audioReady?session.audio!.mediaUrl:undefined):session.mediaUrl;
    const videoFile=session.files.find(file=>file.index===session.selected);
    const audioPanel=<div className="audio-controls"><label htmlFor="dub-select">Audio / dub</label><select id="dub-select" value={compatible?String(track):'original'} onChange={event=>{if(event.target.value==='original'){setCompatible(false);setTrack(undefined);}else{setSeekStart(resumePosition(progressKey));setTrack(Number(event.target.value));setCompatible(true);}}}><option value="original">Original audio (direct)</option>{session.audioTracks?.length?session.audioTracks.map(item=><option key={item.index} value={item.index}>{trackLabel(item)}</option>):<option value="0" disabled={session.audioTracks?.length===0}>{session.audioTracks?.length===0?'No audio tracks':tracksLoading?'Reading audio tracks…':'Audio track 1 · AAC stereo'}</option>}</select><small>{tracksLoading?'Reading audio and subtitle tracks…':session.audioTracks?.length===0?'No embedded audio tracks found.':session.audioTracks?.length===1?'One audio track in this file.':'Changing audio restarts playback.'}</small><small>{compatible?'Compatible AAC audio · click anywhere to seek.':'Original audio · browser codec support required.'}</small>{tracksError&&<div role="status">{tracksError} <button className="button secondary" onClick={()=>setTracksAttempt(n=>n+1)}>Retry languages</button></div>}</div>;
    const subtitleValue=choice?.kind==='off'?'off':choice?.kind==='file'?'file':choice?.kind==='embedded'?(embeddedIndex===undefined?'missing':String(embeddedIndex)):'auto';
    // A file with no embedded subtitles needs no track picker: online subtitles below cover it. It stays while a
    // saved Off or track choice needs undoing.
    const embeddedPicker=!(session.subtitleTracks?.length===0&&!subtitleProblem&&(!choice||choice.kind==='file'));
    const subtitlePanel=embeddedPicker?<div className="audio-controls subtitle-controls">
      <label htmlFor="subtitle-select">Subtitles</label>
      <select id="subtitle-select" value={subtitleValue} onChange={event=>{
        const value=event.target.value;
        if(value==='auto')chooseSubtitle();
        else if(value==='off')chooseSubtitle({kind:'off'});
        else{
          const track=session.subtitleTracks?.find(item=>item.supported&&String(item.index)===value);
          if(track)chooseSubtitle({kind:'embedded',source:subtitleSource,index:track.index,language:track.language,title:track.title});
        }
      }}>
        <option value="auto">Automatic</option><option value="off">Off</option>
        {choice?.kind==='file'&&<option value="file" disabled>{choice.file.label}</option>}
        {subtitleValue==='missing'&&<option value="missing" disabled>Saved track unavailable</option>}
        {session.subtitleTracks?.map(item=><option key={item.index} value={item.index} disabled={!item.supported}>{trackLabel(item,'Subtitle')}</option>)}
      </select>
      <small>{tracksLoading?'Reading subtitle tracks…':embeddedSubtitle&&session.subtitle?.state==='preparing'?'Preparing subtitles as video data arrives…':embeddedSubtitle&&subtitleValue==='auto'?'Automatic: '+trackLabel(embeddedSubtitle,'Subtitle'):session.subtitleTracks?.length===0?'No embedded subtitles. Load an SRT / VTT file.':'Choose a track or load your own subtitles.'}</small>
      {subtitleProblem&&<div role="alert"><p>{subtitleProblem}</p><button className="cinema-text-action" onClick={()=>setSubtitleAttempt(value=>value+1)}>Retry subtitles</button></div>}
    </div>:<></>;
    const preparation=audioProblem&&(automaticAudioFailed||startup?.waitingForAlternatives)?<><LoaderCircle size={36} className="spin"/><h2 role="status">{automaticAudioFailed?"Trying the source default audio…":"Checking remaining sources…"}</h2></>:audioProblem?<><FileVideo size={36}/><h2>Audio conversion unavailable</h2><p role="alert">{audioProblem}</p><button className="cinema-action" onClick={retryAudio}><RefreshCw size={16}/> Retry compatible audio</button></>:!url?<><LoaderCircle size={36} className="spin"/><h2>Preparing your video</h2><p>Buffering compatible sound. The video will start when the first segment is ready.</p></>:undefined;
    return <Player startup={startup} backdrop={backdrop} description={description} onSources={onSources} onNearEnd={onNearEnd} episodeLabel={episodeLabel} episodeTitle={episodeTitle} episodes={episodes} onSelectEpisode={onSelectEpisode} progressKey={progressKey} titleKey={titleKey} videoId={videoId} timeOffset={compatible?(audioReady?session.audio!.offset??seekStart:seekStart):0} preparedStart={compatible?seekStart:undefined} onSeek={compatible?time=>{setSeekStart(time);setAudioAttempt(n=>n+1);}:undefined} durationHint={session.duration} preparedStream={compatible} title={title} stream={{...stream,url:url?engineUrl(url):undefined,filename:videoFile?.name||stream.filename,sizeBytes:stream.sizeBytes??videoFile?.length,subtitleTrack:subtitleTrack??((!embeddedSubtitle||subtitleProblem)&&!choice&&preferences.autoSubtitles&&stream.subtitleTrack&&sameLanguage(stream.subtitleTrack.language,preferences.subtitleLanguage)?stream.subtitleTrack:undefined)}} onClose={onClose} onTerminalError={isTizen?setError:undefined} onRecoverAudio={!compatible?()=>{setSeekStart(resumePosition(progressKey));setCompatible(true);}:undefined} panels={{audio:audioPanel,subtitles:subtitlePanel}} subtitleSelection={subtitleSelection} embeddedSubtitleLanguages={subtitleProblem?[]:session.subtitleTracks?supportedSubtitles.map(item=>item.language):tracksError?[]:undefined} download={{url:engineUrl(session.mediaUrl+'?download=1'),filename:videoFile?.name||stream.filename||'video'}} loading={preparation} previous={previous} next={next} status={stream.infoHash?<><Radio size={14}/><span>{session.numPeers} peers · {(session.downloadSpeed/1024/1024).toFixed(1)} MB/s · {Math.round(session.progress*100)}%</span></>:<><Radio size={14}/><span>{debridName()??'Debrid'}</span></>}/>;
  }
  if(error&&startup?.waitingForAlternatives)return <PlaybackLoading progressKey={videoId} title={title||stream.name||"Video"} detail={episodeHeading(episodeLabel,episodeTitle)} backdrop={backdrop} cap={78} message="Checking remaining sources…" onChoose={onSources} onCancel={onClose}/>;
  // Connecting: the start screen (artwork, title, a thin bar) rather than peer counts.
  if(!error&&!(session?.state==='ready'&&session.selected==null)){
    const stage=!session?.numPeers?{cap:45,message:startup?.switched?'Trying another source…':'Connecting…'}:{cap:62,message:'Getting the video ready…'};
    return <PlaybackLoading progressKey={videoId} title={title||stream.name||'Video'} detail={episodeHeading(episodeLabel,episodeTitle)} backdrop={backdrop} cap={stage.cap} message={stage.message} onChoose={onSources} onCancel={onClose}/>;
  }
  return <div className="torrent-buffering"><div className="player-bar"><strong>{stream.name || 'Torrent stream'}</strong><button className="icon-button" onClick={onClose} aria-label="Stop torrent playback"><X/></button></div><div className="buffering-body">{error?<><FileVideo size={40}/><h2>Couldn’t start this stream</h2><p role="alert">{error}</p><div className="hero-actions"><button className="button primary" onClick={()=>{startup?.retrying?.();setAttempt(n=>n+1);}}><RefreshCw size={17}/> Retry</button><button className="button secondary" onClick={onSources??onClose}>Choose another source</button></div></>:session?.state==='ready'&&session.selected==null?<><FileVideo size={40}/><h2>Choose the video file</h2><p>This torrent contains several videos. Select the episode you want to play.</p><div className="torrent-files">{session.files.map(file=><button key={file.index} className="button secondary" onClick={()=>choose(file.index)} disabled={choosing}><Play size={16}/>{file.name}</button>)}</div></>:<><LoaderCircle className="spin" size={40}/><h2>Connecting to torrent peers</h2><p>Fetching video information. This can take a moment, especially with fewer seeders.</p><span>{session?.numPeers ?? 0} peers connected</span><button className="button secondary" onClick={onClose}>Cancel and choose another source</button></>}<small>Torrent playback shares data with peers and exposes your IP to them. Temporary downloads are removed when playback stops. MP4/H.264 has the broadest browser support; other codecs may not play.</small></div></div>;
}
