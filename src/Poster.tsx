import {useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type ReactElement} from 'react';
import {createPortal} from 'react-dom';
import {Check,Clock,Info,Library,Play,Plus,X} from 'lucide-react';
import {type Meta,safeHttp} from './media';
import PosterImage,{ArtImage} from './PosterImage';
import {backdropSources,posterSources} from './poster-artwork';
import {posterTitles} from './poster-registry';
import {type CardProgress} from './playback-progress';
import {playbackTime} from './player-utils';
import {isWebOS} from './webos/platform';
import './poster.css';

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
function Peek({meta}:{meta:Meta}){
  const {rating,genres}=peekLine(meta);
  if(!rating&&!genres.length)return null;
  return <span className="poster-peek" aria-hidden="true">{rating&&<b>★ {rating}</b>}{genres.length>0&&<span>{genres.join(' · ')}</span>}</span>;
}

function ProgressTrack({meta,progress}:{meta:Meta;progress:CardProgress}){
  return <span className="poster-playback-track" role="progressbar" aria-label={`${meta.name}${progress.episode?` ${progress.episode}`:''} playback progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} aria-valuetext={`${playbackTime(progress.position)} of ${playbackTime(progress.duration)}`}><span style={{width:`${Math.max(3,progress.percent)}%`}}/></span>;
}

const MENU_WIDTH=208;
const MENU_ESTIMATED_HEIGHT=96;
const MENU_GAP=6;
const MENU_MARGIN=10;

/** Positions a fixed card menu next to its trigger button, keeping it inside the viewport. */
export function cardMenuPosition(trigger:{top:number;bottom:number;right:number},viewport:{width:number;height:number},menuWidth=MENU_WIDTH,menuHeight=MENU_ESTIMATED_HEIGHT){
  const left=Math.max(MENU_MARGIN,Math.min(trigger.right-menuWidth,viewport.width-menuWidth-MENU_MARGIN));
  const below=trigger.bottom+MENU_GAP;
  const fitsBelow=below+menuHeight<=viewport.height-MENU_MARGIN;
  const above=trigger.top-MENU_GAP-menuHeight;
  const top=fitsBelow||above<MENU_MARGIN?Math.max(MENU_MARGIN,Math.min(below,viewport.height-menuHeight-MENU_MARGIN)):above;
  return {top:Math.round(top),left:Math.round(left)};
}

/** Card quick actions sit beside the card button, since HTML buttons cannot be nested. */
export type Removable={onRemove?:()=>void;removeLabel?:string;onInfo?:()=>void;onToggleSave?:()=>void;onToggleWatchLater?:()=>void};

function CardSlot({meta,card,actions,saved,watchLater}:{meta:Meta;card:ReactElement;actions:Removable;saved:boolean;watchLater:boolean}){
  const {onRemove,removeLabel,onInfo,onToggleSave,onToggleWatchLater}=actions;
  const showMenuButton=!isWebOS&&(!!onToggleSave||!!onToggleWatchLater);
  const useDropdown=showMenuButton&&!!onToggleSave&&!!onToggleWatchLater;
  const [menuOpen,setMenuOpen]=useState(false);
  const [menuPos,setMenuPos]=useState<{top:number;left:number}>();
  const triggerRef=useRef<HTMLButtonElement>(null);
  const menuRef=useRef<HTMLDivElement>(null);
  const openedByKeyboard=useRef(false);

  useLayoutEffect(()=>{
    if(!menuOpen){setMenuPos(undefined);return;}
    const button=triggerRef.current;if(!button)return;
    const rect=button.getBoundingClientRect();
    const menuHeight=menuRef.current?.offsetHeight||MENU_ESTIMATED_HEIGHT;
    setMenuPos(cardMenuPosition(rect,{width:window.innerWidth,height:window.innerHeight},MENU_WIDTH,menuHeight));
  },[menuOpen]);

  useEffect(()=>{
    if(!menuOpen)return;
    if(openedByKeyboard.current){
      openedByKeyboard.current=false;
      requestAnimationFrame(()=>menuRef.current?.querySelector<HTMLButtonElement>('button')?.focus());
    }
    const close=()=>setMenuOpen(false);
    const onPointerDown=(event:PointerEvent)=>{
      const target=event.target as Node;
      if(!triggerRef.current?.contains(target)&&!menuRef.current?.contains(target))setMenuOpen(false);
    };
    const onKeyDown=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setMenuOpen(false);triggerRef.current?.focus();}
      else if(event.key==='Tab'){setMenuOpen(false);}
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

  const marked=saved||watchLater;
  const triggerIcon=saved?<Check size={16} strokeWidth={2.75}/>:watchLater?<Clock size={15} strokeWidth={2.3}/>:<Plus size={16}/>;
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
        className={`poster-action poster-save${marked?' is-saved':''}`}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`Add ${meta.name} to library or watch later`}
        title={menuOpen?undefined:'Add to library or watch later'}
        onKeyDown={event=>{if(event.key==='Enter'||event.key===' '||event.key==='ArrowDown')openedByKeyboard.current=true;}}
        onClick={event=>{event.stopPropagation();setMenuOpen(value=>!value);}}>
        {triggerIcon}
      </button>
      :<button
        type="button"
        className={`poster-action poster-save${marked?' is-saved':''}`}
        aria-label={onToggleSave?(saved?`Remove ${meta.name} from your library`:`Add ${meta.name} to your library`):(watchLater?`Remove ${meta.name} from Watch later`:`Add ${meta.name} to Watch later`)}
        title={onToggleSave?(saved?'Remove from library':'Add to library'):(watchLater?'Remove from Watch later':'Add to Watch later')}
        onClick={onToggleSave??onToggleWatchLater}>
        {triggerIcon}
      </button>)}
    {menuOpen&&portalTarget&&createPortal(
      <div ref={menuRef} className="poster-menu" role="menu" aria-label={`Lists for ${meta.name}`} style={menuPos?{top:menuPos.top,left:menuPos.left}:{visibility:'hidden'}}>
        <button type="button" className="poster-menu-item" role="menuitemcheckbox" aria-checked={saved} onClick={()=>{setMenuOpen(false);onToggleSave?.();}}>
          <Library size={16} aria-hidden="true"/>
          <span>{saved?'In library':'Add to library'}</span>
          {saved&&<Check size={15} strokeWidth={2.5} className="poster-menu-check" aria-hidden="true"/>}
        </button>
        <button type="button" className="poster-menu-item" role="menuitemcheckbox" aria-checked={watchLater} onClick={()=>{setMenuOpen(false);onToggleWatchLater?.();}}>
          <Clock size={16} aria-hidden="true"/>
          <span>{watchLater?'In watch later':'Add to watch later'}</span>
          {watchLater&&<Check size={15} strokeWidth={2.5} className="poster-menu-check" aria-hidden="true"/>}
        </button>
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
export default function Poster({meta,onClick,saved,watchLater=false,hideSavedMark=false,hideWatchLaterMark=false,progress,rank,plays=false,...removable}:{meta:Meta;onClick:()=>void;saved:boolean;watchLater?:boolean;hideSavedMark?:boolean;hideWatchLaterMark?:boolean;progress?:CardProgress;rank?:number;plays?:boolean}&Removable){
  // The TV moves by focus, not pointer, and keeps its own focus treatment.
  const peek=!plays&&!isWebOS;
  const label=mediaKind(meta);
  const status=progress?.status??(progress?.completed?'Watched':progress?.episode??'Continue');
  const accessibleLabel=[rank?`Number ${rank}`:'',meta.name,meta.releaseInfo||'Year unavailable',label,saved?'In your library':'',watchLater?'In Watch later':'',progress?status:''].filter(Boolean).join(', ');
  const watching=!!progress&&!progress.completed;
  const episode=watching?shortEpisode(progress.episode):undefined;
  const showLibraryBadge=saved&&!hideSavedMark;
  const showWatchLaterBadge=!showLibraryBadge&&watchLater&&!hideWatchLaterMark;
  const card=<button ref={element=>{if(element)posterTitles.set(element,meta);}} className={'poster-card'+(watching?' is-watching':'')+(rank?' ranked':'')+(peek?' has-peek':'')} aria-label={accessibleLabel} onClick={onClick}>
    {rank!==undefined&&<span className="rank-number" aria-hidden="true">{rank}</span>}
    <div className="poster-image">
      <PosterImage meta={meta}/>
      <TitleCard meta={meta}/>
      {showLibraryBadge&&<span className="saved-mark" title="In your library" aria-hidden="true"><Check size={14} strokeWidth={3}/></span>}
      {showWatchLaterBadge&&<span className="saved-mark is-watch-later" title="In Watch later" aria-hidden="true"><Clock size={13} strokeWidth={2.6}/></span>}
      <span className="poster-open" aria-hidden="true"><Play size={28} fill="currentColor" aria-hidden="true"/></span>
      {peek&&<Peek meta={meta}/>}
      {progress?.completed&&<span className="poster-tag" title={status}><Check size={12} strokeWidth={3}/>{finishedTag(status)}</span>}
      {watching&&<ProgressTrack meta={meta} progress={progress}/>}
    </div>
    <strong title={meta.name}>{meta.name}</strong>
    {watching
      ?<span className="poster-meta is-progress" title={status}>{episode&&<><b>{episode}</b><i aria-hidden="true"/></>}{timeLeft(progress.duration-progress.position)}</span>
      :<span className="poster-meta">{meta.releaseInfo||'Year unavailable'}<i aria-hidden="true"/>{label}</span>}
  </button>;
  return <CardSlot meta={meta} card={card} actions={removable} saved={saved} watchLater={watchLater}/>;
}

/**
 * Continue watching: a wide frame from the episode in progress (or the title's
 * backdrop), the progress bar along its edge, then the title and time left.
 */
export function WideCard({meta,onClick,saved=false,watchLater=false,progress,still,...removable}:{meta:Meta;onClick:()=>void;saved?:boolean;watchLater?:boolean;progress?:CardProgress;still?:string}&Removable){
  const watching=!!progress&&!progress.completed;
  const episode=watching?shortEpisode(progress.episode):undefined;
  const status=progress?.status??(progress?.completed?'Watched':progress?.episode??'Continue');
  const sources=[...new Set([safeHttp(still),...backdropSources(meta,'small'),...posterSources(meta)].filter((source):source is string=>!!source))];
  const card=<button ref={element=>{if(element)posterTitles.set(element,meta);}} className={'poster-card wide-card'+(watching?' is-watching':'')} aria-label={[meta.name,mediaKind(meta),progress?status:''].filter(Boolean).join(', ')} onClick={onClick}>
    <div className="poster-image">
      <ArtImage sources={sources}/>
      <TitleCard meta={meta}/>
      <span className="poster-open" aria-hidden="true"><Play size={26} fill="currentColor" aria-hidden="true"/></span>
      {watching&&<ProgressTrack meta={meta} progress={progress}/>}
    </div>
    <strong title={meta.name}>{meta.name}</strong>
    {watching
      ?<span className="poster-meta is-progress" title={status}>{episode&&<><b>{episode}</b><i aria-hidden="true"/></>}{timeLeft(progress.duration-progress.position)}</span>
      :<span className="poster-meta">{meta.releaseInfo||'Year unavailable'}<i aria-hidden="true"/>{mediaKind(meta)}</span>}
  </button>;
  return <CardSlot meta={meta} card={card} actions={removable} saved={saved} watchLater={watchLater}/>;
}
