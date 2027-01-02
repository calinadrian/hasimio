import {createContext,useContext,useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type ReactElement} from 'react';
import {createPortal} from 'react-dom';
import {Bookmark,Check,CircleCheck,Ellipsis,Info,Play,Plus,X} from 'lucide-react';
import {type Meta,releaseLabel,safeHttp} from './media';
import PosterImage,{ArtImage} from './PosterImage';
import {backdropSources,posterSources} from './poster-artwork';
import {posterTitles} from './poster-registry';
import {type CardProgress,isFinishedProgress} from './playback-progress';
import {playbackTime} from './player-utils';
import {isTelevision} from './webos/platform';
import './poster.css';
import './poster-caption.css';

// One subscription in App; individual cards need not read profile storage.
export const PosterTitlesBelow=createContext(false);

/** "51m left", "1h 39m left": readable at a glance, unlike 1:39:26. */
export function timeLeft(seconds:number){
  const minutes=Math.round(Math.max(0,seconds)/60);
  if(minutes<1)return 'Almost done';
  const hours=Math.floor(minutes/60),rest=minutes%60;
  return (hours?`${hours}h${rest?` ${rest}m`:''}`:`${rest}m`)+' left';
}
/** "S1 · E2/10" becomes "S1 E2": the episode alone, short enough for one line. */
export function shortEpisode(episode:string|undefined){
  return episode?.replace(/\/\d+$/,'').replace(/\s*·\s*/g,' ').replace(/^Specials E/,'Special E').trim()||undefined;
}
/** A short tag for finished titles; the full status stays in the label. */
export function finishedTag(status:string){
  if(/^Caught up/i.test(status))return 'Caught up';
  const part=/^(\d+\/\d+) episodes watched$/i.exec(status);
  return part?`${part[1]} watched`:'Watched';
}
export function mediaKind(meta:Meta){return meta.category==='anime'||meta.type==='anime'?'Anime':meta.type==='series'?'Series':'Movie';}

// Muted tints for generated title cards. Blues and cyans stay out, as in the rest of the app.
const tints=[8,22,34,46,62,96,132,152,276,298,322,340];
/** A stable tint per title, so a card keeps its look between visits. */
export function fallbackTint(meta:Pick<Meta,'id'|'name'>){
  let hash=0;for(const char of meta.id||meta.name)hash=(hash*31+char.charCodeAt(0))|0;
  return tints[Math.abs(hash)%tints.length];
}
export function FeatureHorizon({meta}:{meta:Meta}){
  return <div className="feature-horizon" style={{'--tint':fallbackTint(meta)} as CSSProperties} aria-hidden="true"/>;
}
/** Shown under the artwork: a designed title card when a title has no poster, or while it loads. */
function TitleCard({meta}:{meta:Meta}){
  const year=meta.releaseInfo?.match(/\d{4}/)?.[0];
  return <span className="poster-fallback" style={{'--tint':fallbackTint(meta)} as CSSProperties} aria-hidden="true">
    <span className="poster-fallback-kind">{mediaKind(meta)}{year&&<> · {year}</>}</span>
    <span className="poster-fallback-title">{meta.name}</span>
  </span>;
}

/** What hovering or focusing a card reveals: rating and the first genres, to judge a title before opening it. */
export function peekLine(meta:Pick<Meta,'imdbRating'|'genres'>){
  const rating=Number.parseFloat(String(meta.imdbRating??''));
  return {rating:Number.isFinite(rating)&&rating>0?rating.toFixed(1):undefined,genres:(meta.genres??[]).slice(0,2)};
}
function Peek({meta,caption,progressLine,showFacts=true}:{meta:Meta;caption?:boolean;progressLine?:ReactElement;showFacts?:boolean}){
  const {rating,genres}=peekLine(meta);
  if(!caption&&(!showFacts||(!rating&&!genres.length)))return null;
  return <span className={'poster-peek'+(caption?' poster-caption-overlay':'')} aria-hidden="true">
    {caption&&<><strong>{meta.name}</strong><span className="poster-caption-kind">{mediaKind(meta)} · {releaseLabel(meta.releaseInfo)||'Year unavailable'}</span>{progressLine}</>}
    {showFacts&&rating&&<b>★ {rating}</b>}
    {showFacts&&genres.length>0&&<span>{genres.join(' · ')}</span>}
  </span>;
}

function ProgressTrack({meta,progress}:{meta:Meta;progress:CardProgress}){
  return <span className="poster-playback-track" role="progressbar" aria-label={`${meta.name}${progress.episode?` ${progress.episode}`:''} playback progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-valuetext={`${playbackTime(progress.position)} of ${playbackTime(progress.duration)}`}><span style={{width:`${Math.max(3,progress.percent)}%`}}/></span>;
}

const MENU_ESTIMATED_HEIGHT=96;
const MENU_GAP=6;
const MENU_MARGIN=10;

/** Positions a fixed card menu next to its trigger button, keeping it inside the viewport. */
export function cardMenuPosition(trigger:{top:number;bottom:number;right:number},viewport:{width:number;height:number},menuWidth=236,menuHeight=MENU_ESTIMATED_HEIGHT){
  const left=Math.max(MENU_MARGIN,Math.min(trigger.right-menuWidth,viewport.width-menuWidth-MENU_MARGIN));
  const below=trigger.bottom+MENU_GAP;
  const fitsBelow=below+menuHeight<=viewport.height-MENU_MARGIN;
  const above=trigger.top-MENU_GAP-menuHeight;
  const top=fitsBelow||above<MENU_MARGIN?Math.max(MENU_MARGIN,Math.min(below,viewport.height-menuHeight-MENU_MARGIN)):above;
  return {top:Math.round(top),left:Math.round(left)};
}

/** Card quick actions sit beside the card button, since HTML buttons cannot be nested. */
export type Removable={onRemove?:()=>void;removeLabel?:string;onInfo?:()=>void;onToggleSave?:()=>void;onToggleWatched?:()=>void};

type PosterPinnedStatus='watch-later'|'watched'|undefined;
/** Two independent statuses: when both are true the bookmark is the right-hand
 * action and the existing Watched/Caught up pill remains at the upper left. */
export function posterActionStatus(saved:boolean,watched:boolean,showSaved:boolean,canSave:boolean,canWatch:boolean):PosterPinnedStatus{
  if(saved&&showSaved&&canSave)return 'watch-later';
  if(watched&&canWatch)return 'watched';
  return undefined;
}
function StatusGlyph({status,className}:{status:'watch-later'|'watched';className?:string}){
  return status==='watch-later'?<Bookmark className={className} size={18} strokeWidth={2} fill="currentColor" aria-hidden="true"/>:<Check className={className} size={18} strokeWidth={2.75} aria-hidden="true"/>;
}


function CardSlot({meta,card,actions,saved,watched,pinnedStatus}:{meta:Meta;card:ReactElement;actions:Removable;saved:boolean;watched:boolean;pinnedStatus?:PosterPinnedStatus}){
  const {onRemove,removeLabel,onInfo,onToggleSave,onToggleWatched}=actions;
  const menuHandlers=[onToggleSave,onToggleWatched].filter(Boolean);
  const showMenuButton=!isTelevision&&menuHandlers.length>0;
  const useDropdown=showMenuButton&&menuHandlers.length>1;
  const [menuOpen,setMenuOpen]=useState(false);
  const [menuPos,setMenuPos]=useState<{top:number;left:number}>();
  const triggerRef=useRef<HTMLButtonElement>(null);
  const menuRef=useRef<HTMLDivElement>(null);
  const keyboardTarget=useRef<'first'|'last'|undefined>(undefined);

  useLayoutEffect(()=>{
    if(!menuOpen){setMenuPos(undefined);return;}
    const button=triggerRef.current;if(!button)return;
    const rect=button.getBoundingClientRect();
    const menuHeight=menuRef.current?.offsetHeight||MENU_ESTIMATED_HEIGHT;
    setMenuPos(cardMenuPosition(rect,{width:window.innerWidth,height:window.innerHeight},menuRef.current?.offsetWidth,menuHeight));
  },[menuOpen]);

  // The portal is hidden until its measured position has been committed.
  // Focusing before then silently leaves keyboard users on the trigger.
  useLayoutEffect(()=>{
    if(!menuOpen||!menuPos)return;
    const target=keyboardTarget.current;
    keyboardTarget.current=undefined;
    if(target)menuRef.current?.querySelector<HTMLButtonElement>(target==='last'?'button:last-child':'button')?.focus({preventScroll:true});
  },[menuOpen,menuPos]);

  useEffect(()=>{
    if(!menuOpen)return;
    const close=()=>setMenuOpen(false);
    const onPointerDown=(event:PointerEvent)=>{
      const target=event.target as Node;
      if(!triggerRef.current?.contains(target)&&!menuRef.current?.contains(target))setMenuOpen(false);
    };
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setMenuOpen(false);triggerRef.current?.focus();}
      else if(event.key==='Tab'){triggerRef.current?.focus({preventScroll:true});setMenuOpen(false);}
      else if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        const items=Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button')??[]);
        if(!items.length)return;
        event.preventDefault();
        const index=items.indexOf(document.activeElement as HTMLButtonElement);
        const next=(index+(event.key==='ArrowDown'?1:-1)+items.length)%items.length;
        items[next]?.focus();
      }
    };
    document.addEventListener('pointerdown',onPointerDown,true);
    document.addEventListener('keydown',onKeyDown,true);
    window.addEventListener('scroll',close,true);
    window.addEventListener('resize',close);
    return()=>{
      document.removeEventListener('pointerdown',onPointerDown,true);
      document.removeEventListener('keydown',onKeyDown,true);
      window.removeEventListener('scroll',close,true);
      window.removeEventListener('resize',close);
    };
  },[menuOpen]);

  if(!onRemove&&!onInfo&&!showMenuButton)return card;

  const triggerIcon=onToggleSave?(saved?<StatusGlyph status="watch-later"/>:<Plus size={18} aria-hidden="true"/>):(watched?<StatusGlyph status="watched"/>:<Plus size={18} aria-hidden="true"/>);
  const statusLabels=[saved?'In Watch later':'',watched?'Watched':''].filter(Boolean).join(', ');
  const saveActionClass=`poster-action poster-save${saved?' is-saved':''}${watched?' is-watched':''}${pinnedStatus?' pinned-status-action':''}${pinnedStatus==='watch-later'?' pinned-saved-action':''}${pinnedStatus==='watched'?' pinned-watched-action':''}`;
  const portalTarget=menuOpen?(triggerRef.current?.closest('dialog')??document.body):null;

  return <div className={`poster-slot${menuOpen?' is-menu-open':''}`}>
    {card}
    {(onRemove||onInfo)&&<div className="poster-actions-left">
      {onRemove&&<button type="button" className="poster-action poster-remove" aria-label={removeLabel??`Remove ${meta.name}`} title={removeLabel??'Remove'} onClick={onRemove}><X size={16}/></button>}
      {onInfo&&<button type="button" className="poster-action poster-info" aria-label={`Details for ${meta.name}`} title="Details & episodes" onClick={onInfo}><Info size={16}/></button>}
    </div>}
    {showMenuButton&&(useDropdown
      ?<button
        ref={triggerRef}
        type="button"
        className={saveActionClass}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`Actions for ${meta.name}${statusLabels?` (${statusLabels})`:''}`}
        title={menuOpen?undefined:statusLabels?`${statusLabels} - Title actions`:'Title actions'}
        onKeyDown={event=>{
          if(!menuOpen&&(event.key==='ArrowDown'||event.key==='ArrowUp')){
            event.preventDefault();
            keyboardTarget.current=event.key==='ArrowDown'?'first':'last';
            setMenuOpen(true);
          }
        }}
        onClick={event=>{
          event.stopPropagation();
          keyboardTarget.current=event.detail===0?'first':undefined;
          setMenuOpen(value=>!value);
        }}>
        {pinnedStatus&&<StatusGlyph status={pinnedStatus} className={`poster-status-glyph ${pinnedStatus==='watch-later'?'poster-saved-glyph':'poster-watched-glyph'}`}/>}
        <Ellipsis className="poster-menu-glyph" size={18} strokeWidth={2.5} aria-hidden="true"/>
      </button>
      :<button
        type="button"
        className={saveActionClass}
        aria-label={onToggleSave?(saved?`Remove ${meta.name} from Watch later`:`Add ${meta.name} to Watch later`):(watched?`Mark ${meta.name} as unwatched`:`Mark ${meta.name} as watched`)}
        title={onToggleSave?(saved?'Remove from Watch later':'Add to Watch later'):(watched?'Mark as unwatched':'Mark as watched')}
        onClick={onToggleSave??onToggleWatched}>
        {triggerIcon}
      </button>)}
    {menuOpen&&portalTarget&&createPortal(
      <div ref={menuRef} className="poster-menu" role="menu" aria-label={`Actions for ${meta.name}`} style={menuPos?{top:menuPos.top,left:menuPos.left}:{visibility:'hidden'}}>
        {onToggleSave&&<button type="button" className="poster-menu-item" role="menuitemcheckbox" aria-checked={saved} onClick={()=>{triggerRef.current?.focus({preventScroll:true});setMenuOpen(false);onToggleSave();}}>
          <Bookmark size={16} aria-hidden="true"/>
          <span>{saved?'Remove from Watch later':'Add to Watch later'}</span>
          {saved&&<Check size={15} strokeWidth={2.5} className="poster-menu-check" aria-hidden="true"/>}
        </button>}
        {onToggleWatched&&<button type="button" className="poster-menu-item" role="menuitemcheckbox" aria-checked={watched} onClick={()=>{triggerRef.current?.focus({preventScroll:true});setMenuOpen(false);onToggleWatched();}}>
          <CircleCheck size={16} aria-hidden="true"/>
          <span>{watched?'Mark as unwatched':'Mark as watched'}</span>
          {watched&&<Check size={15} strokeWidth={2.5} className="poster-menu-check" aria-hidden="true"/>}
        </button>}
      </div>,
      portalTarget
    )}
  </div>;
}

/**
 * Every card has the same three parts (poster, one title line, one info line),
 * so cards in a row line up exactly. In progress, the info line says where you
 * are and how long is left, and the bar runs along the poster's bottom edge.
 * A ranked card (Top 10) puts its large outlined number beside the poster.
 */
/**
 * `plays` marks cards whose click starts playback (Continue watching): they keep the Play glyph on
 * hover. Every other card opens details, so hovering it shows the rating and genres instead.
 */
export default function Poster({meta,onClick,saved,hideSavedMark=false,progress,rank,plays=false,keepCaption=false,libraryStateLabel,kindOverride,...removable}:{meta:Meta;onClick:()=>void;saved:boolean;hideSavedMark?:boolean;progress?:CardProgress;rank?:number;plays?:boolean;keepCaption?:boolean;libraryStateLabel?:string;kindOverride?:'Anime'}&Removable){
  // The TV moves by focus, not pointer, and keeps its own focus treatment.
  const showTitlesBelow=useContext(PosterTitlesBelow);
  // A Trakt membership can be identifiable by Trakt id only. Keep the title
  // visible, but do not guess an IMDb/Kitsu match, offer playback, or mutate it.
  if(/^trakt:(?:movie|series):\d+$/.test(meta.id))return <div className="poster-card" role="group" aria-label={meta.name+', Trakt only, no catalog match'+(libraryStateLabel?', '+libraryStateLabel:'')}>
    <div className="poster-image"><TitleCard meta={meta}/></div>
    <strong title={meta.name}>{meta.name}</strong><span title={libraryStateLabel??"Trakt only · No catalog match"} className="poster-meta">{libraryStateLabel??"Trakt only · No catalog match"}</span>
  </div>;
  // Keep one status/menu target, with an independent Watched status.
  // TV and passive cards retain their badges and native detail-action path.
  const watched=isFinishedProgress(progress);
  const pinnedStatus=isTelevision?undefined:posterActionStatus(saved,watched,!hideSavedMark,!!removable.onToggleSave,!!removable.onToggleWatched);
  const overlay=!showTitlesBelow&&!keepCaption&&!plays;
  const peek=!plays&&!isTelevision;
  const label=kindOverride??mediaKind(meta);
  const status=progress?.status??(progress?.completed?'Watched':progress?.episode??'Continue');
  const accessibleLabel=[rank?`Number ${rank}`:'',meta.name,releaseLabel(meta.releaseInfo)||'Year unavailable',label,saved?'In Watch later':'',progress?status:libraryStateLabel??''].filter(Boolean).join(', ');
  const watching=!!progress&&!progress.completed;
  const episode=watching?shortEpisode(progress.episode):undefined;
  const progressLine=watching?<span className="poster-meta is-progress" title={status}>{episode&&<><b>{episode}</b><i aria-hidden="true"/></>}{timeLeft(progress.duration-progress.position)}</span>:undefined;
  const card=<button ref={element=>{if(element)posterTitles.set(element,meta);}} className={'poster-card'+(overlay?' overlay-caption':'')+(watching?' is-watching':'')+(rank?' ranked':'')+(peek?' has-peek':'')} aria-label={accessibleLabel} onClick={onClick}>
    {rank!==undefined&&<span className="rank-number" aria-hidden="true">{rank}</span>}
    <div className="poster-image">
      <PosterImage meta={meta}/>
      <TitleCard meta={meta}/>
      {saved&&!hideSavedMark&&pinnedStatus!=='watch-later'&&<span className="saved-mark" title="In Watch later" aria-hidden="true"><Bookmark size={14} strokeWidth={2} fill="currentColor"/></span>}
      <span className="poster-open" aria-hidden="true"><Play size={28} fill="currentColor" aria-hidden="true"/></span>
      {(peek||overlay)&&<Peek meta={meta} caption={overlay} progressLine={progressLine} showFacts={peek}/>}
      {progress?.completed&&<span className={'poster-tag'+(pinnedStatus==='watched'?' poster-tag-status-pinned':'')} title={status}>{pinnedStatus!=='watched'&&<Check size={12} strokeWidth={3} aria-hidden="true"/>}<span className="poster-tag-label">{finishedTag(status)}</span></span>}
      {watching&&<ProgressTrack meta={meta} progress={progress}/>}
    </div>
    {!overlay&&<><strong title={meta.name}>{meta.name}</strong>
      {progressLine??(libraryStateLabel&&!progress?<span className="poster-meta" title={libraryStateLabel}>{libraryStateLabel}</span>:<span className="poster-meta">{releaseLabel(meta.releaseInfo)||'Year unavailable'}<i aria-hidden="true"/>{label}</span>)}</>}
  </button>;
  return <CardSlot meta={meta} card={card} actions={removable} saved={saved} watched={watched} pinnedStatus={pinnedStatus}/>;
}

/**
 * Continue watching: a wide frame from the episode in progress (or the title's
 * backdrop), the progress bar along its edge, then the title and time left.
 */
export function WideCard({meta,onClick,saved=false,progress,still,plays=true,...removable}:{meta:Meta;onClick:()=>void;saved?:boolean;progress?:CardProgress;still?:string;plays?:boolean}&Removable){
  const watching=!!progress&&!progress.completed;
  const episode=watching?shortEpisode(progress.episode):undefined;
  const status=progress?.status??(progress?.completed?'Watched':progress?.episode??'Continue');
  const sources=[...new Set([safeHttp(still),...backdropSources(meta,'small'),...posterSources(meta)].filter((source):source is string=>!!source))];
  const card=<button ref={element=>{if(element)posterTitles.set(element,meta);}} className={'poster-card wide-card'+(watching?' is-watching':'')} aria-label={[meta.name,mediaKind(meta),progress?status:''].filter(Boolean).join(', ')} onClick={onClick}>
    <div className="poster-image">
      <ArtImage sources={sources}/>
      <TitleCard meta={meta}/>
      <span className="poster-open" aria-hidden="true">{plays?<Play size={26} fill="currentColor"/>:<Info size={26}/>}</span>
      {watching&&<ProgressTrack meta={meta} progress={progress}/>}
    </div>
    <strong title={meta.name}>{meta.name}</strong>
    {watching
      ?<span className="poster-meta is-progress" title={status}>{episode&&<><b>{episode}</b><i aria-hidden="true"/></>}{timeLeft(progress.duration-progress.position)}</span>
      :<span className="poster-meta">{releaseLabel(meta.releaseInfo)||'Year unavailable'}<i aria-hidden="true"/>{mediaKind(meta)}</span>}
  </button>;
  const watched=isFinishedProgress(progress);
  const pinnedStatus=isTelevision?undefined:posterActionStatus(saved,watched,true,!!removable.onToggleSave,!!removable.onToggleWatched);
  return <CardSlot meta={meta} card={card} actions={removable} saved={saved} watched={watched} pinnedStatus={pinnedStatus}/>;
}
