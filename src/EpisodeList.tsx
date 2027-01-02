import TvChoiceOverlay from './webos/TvChoiceOverlay';
import {useEffect,useId,useLayoutEffect,useRef,useState,type KeyboardEvent as ReactKeyboardEvent} from 'react';
import {Check,ChevronDown,Clock} from 'lucide-react';
import {type Meta,type Video,episodeLabel,releaseCountdown,releaseTime} from './media';
import {episodesBefore,progressKey,type ProgressMap} from './playback-progress';
import {isUpcomingEpisode,watchableEpisodes,hasWatchProgress} from './episode-watch';
import './episode-details.css';
import {isTizenStandalone} from './webos/platform';

const visibleEpisodes=10;
const safeStill=(url:string|undefined)=>url&&/^https:\/\//i.test(url)?url:undefined;
const episodeSynopsis=(video:Video)=>{const text=(video.overview||video.description||'').trim();return text.length>8?text:undefined;};
const runtimeLabel=(runtime:Video['runtime'])=>{const minutes=typeof runtime==='number'?runtime:Number.parseInt(String(runtime??''),10);return Number.isFinite(minutes)&&minutes>0?`${minutes} min`:undefined;};
const defaultSeasonName=(season:number|undefined)=>season==null?'Episodes':season===0?'Specials':`Season ${season}`;
type Menu='season'|'watch';
type Props={meta:Meta;episode?:string;history:ProgressMap;onSelect:(id:string)=>void;onToggleWatched:(id:string,watched:boolean)=>void;onMarkPrevious:(id:string)=>void;onMarkAll:()=>void;onMarkAllUnwatched:()=>void;onMarkSeason:(season:number|undefined,watched:boolean)=>void};
const focusItem=(panel:HTMLElement,button:HTMLButtonElement)=>{panel.querySelectorAll<HTMLButtonElement>('[data-episode-menu-item]').forEach(item=>{item.tabIndex=item===button?0:-1});button.focus({preventScroll:true});button.scrollIntoView({block:'nearest',inline:'nearest'});};

export default function EpisodeList({meta,episode,history,onSelect,onToggleWatched,onMarkPrevious,onMarkAll,onMarkAllUnwatched,onMarkSeason}:Props){
  const episodes=meta.videos?.filter(v=>v.episode!=null)??[];
  const seasonName=(season:number|undefined)=>episodes.find(v=>v.season===season)?.seasonName??defaultSeasonName(season);
  const seasons=[...new Set(episodes.map(v=>v.season))].sort((a,b)=>(a===0?Infinity:a??-1)-(b===0?Infinity:b??-1));
  const selectedVideo=episodes.find(v=>v.id===episode),selectedSeason=selectedVideo?.season;
  const [chosenSeason,setChosenSeason]=useState(selectedSeason??seasons[0]);
  const season=seasons.includes(chosenSeason)?chosenSeason:seasons[0];
  const [showAll,setShowAll]=useState(false);
  const [menu,setMenu]=useState<Menu|null>(null);
  const [catchUp,setCatchUp]=useState<string>();
  const seasonMenuId=useId(),watchMenuId=useId();
  const seasonTrigger=useRef<HTMLButtonElement>(null),watchTrigger=useRef<HTMLButtonElement>(null);
  const popup=useRef<HTMLDivElement>(null);
  const dismiss=(focus=false)=>{setMenu(null);if(focus)(menu==='season'?seasonTrigger.current:watchTrigger.current)?.focus({preventScroll:true});};
  useEffect(()=>{if(selectedVideo)setChosenSeason(selectedSeason);},[episode,selectedSeason,Boolean(selectedVideo)]);
  useEffect(()=>{setShowAll(false);setMenu(null);},[season,meta.id]);
  useEffect(()=>{setCatchUp(undefined);},[episode,meta.id]);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(timer);},[]);
  // Capture remote keys before the Android/webOS document navigation handlers.
  useLayoutEffect(()=>{
    if(!menu||!popup.current)return;
    const panel=popup.current,trigger=menu==='season'?seasonTrigger.current:watchTrigger.current;
    const options=()=>Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-episode-menu-item]:not(:disabled)'));
    const first=panel.querySelector<HTMLButtonElement>('[aria-checked=true]')??options()[0];
    if(first)focusItem(panel,first);else panel.focus({preventScroll:true});
    const close=(focus:boolean)=>{setMenu(null);if(focus)trigger?.focus({preventScroll:true});};
    const keys=(event:KeyboardEvent)=>{
      if(!panel.contains(document.activeElement)&&document.activeElement!==trigger)return;
      const key=event.key;
      if(key==='Escape'||key==='GoBack'||key==='BrowserBack'||event.keyCode===461||(isTizenStandalone&&event.keyCode===10009)||key==='ArrowLeft'||key==='ArrowRight'){
        event.preventDefault();event.stopPropagation();close(true);return;
      }
      if(key==='Tab'&&event.shiftKey){event.preventDefault();event.stopPropagation();close(true);return;}
      if(!['ArrowDown','ArrowUp','Home','End'].includes(key))return;
      const items=options();if(!items.length)return;
      event.preventDefault();event.stopPropagation();
      const from=items.indexOf(document.activeElement as HTMLButtonElement);
      const next=key==='Home'?0:key==='End'?items.length-1:(Math.max(0,from)+(key==='ArrowDown'?1:-1)+items.length)%items.length;
      focusItem(panel,items[next]);
    };
    const outside=(event:PointerEvent)=>{if(!panel.contains(event.target as Node)&&!trigger?.contains(event.target as Node))close(isTizenStandalone);};
    const focusOut=(event:FocusEvent)=>{if(event.relatedTarget&&!panel.contains(event.relatedTarget as Node)&&event.relatedTarget!==trigger)close(false);};
    window.addEventListener('keydown',keys,true);
    document.addEventListener('pointerdown',outside,true);
    panel.addEventListener('focusout',focusOut);
    return()=>{window.removeEventListener('keydown',keys,true);document.removeEventListener('pointerdown',outside,true);panel.removeEventListener('focusout',focusOut);};
  },[menu]);
  if(!episodes.length)return null;

  const inSeason=episodes.filter(v=>v.season===season),count=(s:number|undefined)=>episodes.filter(v=>v.season===s).length;
  const eligible=watchableEpisodes(inSeason,now),allEligible=watchableEpisodes(episodes,now);
  const selectedIndex=inSeason.findIndex(v=>v.id===episode),expanded=showAll||selectedIndex>=visibleEpisodes;
  const shown=expanded?inSeason:inSeason.slice(0,visibleEpisodes);
  const withStills=inSeason.some(v=>safeStill(v.thumbnail));
  const progressFor=(v:Video)=>history[progressKey(meta.type,v.id)];
  const watchedCount=(list:Video[])=>list.filter(v=>progressFor(v)?.completed).length;
  const watched=watchedCount(eligible),upcoming=inSeason.length-eligible.length;
  const earlierId=catchUp??episode;
  const earlier=earlierId?watchableEpisodes(episodesBefore(meta,earlierId),now).filter(v=>!progressFor(v)?.completed):[];
  function changeWatched(video:Video,value:boolean) {
    if(isUpcomingEpisode(video,Date.now()))return;
    onToggleWatched(video.id,value);
    setCatchUp(value?video.id:undefined);
  }
  function toggleMenu(kind:Menu){setMenu(current=>current===kind?null:kind);}
  function triggerKey(event:ReactKeyboardEvent<HTMLButtonElement>,kind:Menu){if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();event.stopPropagation();setMenu(kind);}}
  function scope(label:string,items:Video[],mark:()=>void,clear:()=>void){
    const numberToMark=items.filter(v=>!progressFor(v)?.completed).length,numberToClear=items.filter(v=>hasWatchProgress(progressFor(v))).length;
    return <><div className="episode-menu-caption">{label} · {items.length} {items.length===1?'episode':'episodes'}</div>
      <button type="button" role="menuitem" data-episode-menu-item tabIndex={-1} aria-label={`Mark ${label} as watched`} disabled={!numberToMark} onClick={()=>{mark();setCatchUp(undefined);dismiss(true);}}>Mark watched <small>{numberToMark} to mark</small></button>
      <button type="button" role="menuitem" data-episode-menu-item tabIndex={-1} aria-label={`Mark ${label} as unwatched`} disabled={!numberToClear} onClick={()=>{clear();setCatchUp(undefined);dismiss(true);}}>Mark unwatched <small>{numberToClear} to reset</small></button></>;
  }
  return <section className="episode-list episode-redesign" aria-label="Episodes">
    <div className="episode-toolbar">
      <h3>Episodes</h3>
      {seasons.length>1&&<div className="episode-menu-anchor">
        <button type="button" ref={seasonTrigger} className="episode-season-trigger" aria-haspopup="menu" aria-controls={menu==='season'?seasonMenuId:undefined} aria-expanded={menu==='season'} aria-label={`${seasonName(season)}, select season`} onClick={()=>toggleMenu('season')} onKeyDown={e=>triggerKey(e,'season')}>{seasonName(season)}<ChevronDown size={16} aria-hidden="true"/></button>
        {menu==='season'&&<TvChoiceOverlay trigger={seasonTrigger} title="Choose season"><div className="episode-popup episode-season-popup" id={seasonMenuId} role="menu" aria-label="Choose season" tabIndex={-1} ref={popup}>
          {seasons.map(s=><button key={s??'none'} type="button" className="episode-season-option" role="menuitemradio" aria-checked={s===season} data-episode-menu-item tabIndex={-1} onClick={()=>{setChosenSeason(s);setCatchUp(undefined);dismiss(true);}}>
            <span>{seasonName(s)}<small>{count(s)} {count(s)===1?'episode':'episodes'}</small></span><span className="episode-menu-check">{s===season&&<Check size={16} aria-hidden="true"/>}</span>
          </button>)}
        </div></TvChoiceOverlay>}
      </div>}
      <div className="episode-menu-anchor episode-watch-menu-anchor">
        <button type="button" ref={watchTrigger} className="episode-manage-trigger" aria-haspopup="menu" aria-controls={menu==='watch'?watchMenuId:undefined} aria-expanded={menu==='watch'} onClick={()=>toggleMenu('watch')} onKeyDown={e=>triggerKey(e,'watch')}>Manage watched<ChevronDown size={15} aria-hidden="true"/></button>
        {menu==='watch'&&<TvChoiceOverlay trigger={watchTrigger} title="Manage watched"><div className="episode-popup episode-watch-popup" id={watchMenuId} role="menu" aria-label="Manage watched" tabIndex={-1} ref={popup}>
          {scope(seasonName(season),eligible,()=>onMarkSeason(season,true),()=>onMarkSeason(season,false))}
          {seasons.length>1&&<><hr/>{scope('Entire series',allEligible,onMarkAll,onMarkAllUnwatched)}</>}
          {earlierId&&earlier.length>0&&<><hr/><div className="episode-menu-caption">Catch up · earlier episodes</div><button type="button" role="menuitem" data-episode-menu-item tabIndex={-1} onClick={()=>{onMarkPrevious(earlierId);setCatchUp(undefined);dismiss(true);}}>Mark previous as watched<small>{earlier.length} to mark</small></button></>}
        </div></TvChoiceOverlay>}
      </div>
    </div>
    <div className="episode-summary">
      <span className="episode-summary-meter" aria-hidden="true"><span style={{width:`${eligible.length?Math.round(watched/eligible.length*100):0}%`}}/></span>
      <span><strong>{watched}</strong> of {eligible.length} watched</span>
      {isTizenStandalone&&<span className="tv-episode-remote-hint">OK selects · Down reaches watched action</span>}
      {upcoming>0&&<><span className="episode-summary-dot" aria-hidden="true">·</span><span>{upcoming} upcoming</span></>}
    </div>
    <ol className={withStills?'episode-rows with-stills':'episode-rows'}>{shown.map(v=>{
      const progress=progressFor(v),timestamp=releaseTime(v.released),upcoming=isUpcomingEpisode(v,now);
      const date=timestamp!==undefined?new Date(timestamp).toLocaleString(undefined,upcoming&&v.released!.includes('T')?{year:'numeric',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}:{year:'numeric',month:'short',day:'numeric'}):progress?.completed?'Watched · air date not listed':v.aired?'Aired · exact date not listed':'Air date not listed';
      const watched=!upcoming&&!!progress?.completed,label=episodeLabel(meta,v),isSelected=v.id===episode;
      const percent=progress&&!watched&&!upcoming&&progress.duration>0?Math.max(0,Math.min(100,Math.round(progress.position/progress.duration*100))):0;
      const remaining=percent>0&&progress?Math.max(1,Math.ceil((progress.duration-progress.position)/60)):undefined;
      const countdown=upcoming&&v.released?releaseCountdown(v.released,now):undefined;
      const meter=percent>0&&<span className="episode-inline-progress" role="progressbar" aria-label="Playback progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{width:`${percent}%`}}/></span>;
      return <li key={v.id} className={`${isSelected?'is-current ':''}${upcoming?'is-upcoming ':''}${isTizenStandalone?'tv-episode-row':''}`}>
        <button type="button" className="episode-select" aria-current={isSelected} disabled={upcoming} onClick={()=>onSelect(v.id)}>
          <span className="episode-still" aria-hidden="true" title={withStills&&!safeStill(v.thumbnail)?'No still available':undefined}>
            {withStills&&safeStill(v.thumbnail)&&<img src={safeStill(v.thumbnail)} alt="" loading="lazy" decoding="async" onError={event=>{event.currentTarget.hidden=true;}}/>}
            <span className="episode-number">{String(v.episode).padStart(2,'0')}</span>
          </span>
          <span className="episode-redesign-text"><span className="episode-kicker">Episode {String(v.episode).padStart(2,'0')}{isSelected&&<b>Selected</b>}</span><strong>{v.title||v.name||`Episode ${v.episode}`}</strong>
            <small>{date}{runtimeLabel(v.runtime)&&<><span className="episode-summary-dot" aria-hidden="true">·</span><span>{runtimeLabel(v.runtime)}</span></>}{remaining!==undefined&&<><span className="episode-summary-dot" aria-hidden="true">·</span><b>{remaining}m left</b></>}{upcoming&&<><span className="episode-summary-dot" aria-hidden="true">·</span><span className="episode-upcoming-label">Upcoming{countdown?' · '+countdown:''}</span></>}</small>
            {isTizenStandalone&&watched&&<span className="tv-episode-watched" aria-label="Watched"><Check size={14} aria-hidden="true"/> Watched</span>}
            {isSelected&&episodeSynopsis(v)&&<span className="episode-redesign-synopsis">{episodeSynopsis(v)}</span>}
            {meter}
          </span>
        </button>
        {isTizenStandalone?isSelected&&!upcoming&&<div className="tv-episode-actions"><button type="button" className="button secondary tv-episode-watch" aria-pressed={watched} aria-label={`Mark ${label} as ${watched?'unwatched':'watched'}`} onClick={()=>{onSelect(v.id);changeWatched(v,!watched);}}><Check size={17} aria-hidden="true"/> {watched?'Mark as unwatched':'Mark as watched'}</button></div>:
        upcoming?<button type="button" className="episode-toggle episode-watch-toggle" disabled aria-label={`${label} is upcoming and cannot be marked watched`} title="Not yet aired"><Clock size={19} aria-hidden="true"/></button>:<button type="button" className="episode-toggle episode-watch-toggle" aria-pressed={watched} aria-label={`Mark ${label} as ${watched?'unwatched':'watched'}`} title={watched?'Mark as unwatched':'Mark as watched'} onClick={()=>changeWatched(v,!watched)}><span className="episode-watch-check" aria-hidden="true"><Check size={15} strokeWidth={2.35}/></span></button>}
      </li>;
    })}</ol>
    {!expanded&&inSeason.length>visibleEpisodes&&<button type="button" className="episode-more" onClick={()=>setShowAll(true)}>Show all {inSeason.length} episodes</button>}
    {inSeason.some(v=>v.releaseSource==='tvmaze'||v.episodeDetailsSource==='tvmaze')&&<small className="episode-attribution">Additional episode metadata from <a href="https://www.tvmaze.com" target="_blank" rel="noreferrer">TVmaze</a>.</small>}
  </section>;
}
