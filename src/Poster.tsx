import type React from 'react';
import {Check,Info,Play,Plus,X} from 'lucide-react';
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
  return <span className="poster-fallback" style={{'--tint':fallbackTint(meta)} as React.CSSProperties} aria-hidden="true">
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

/** Card quick actions sit beside the card button, since HTML buttons cannot be nested. */
export type Removable={onRemove?:()=>void;removeLabel?:string;onInfo?:()=>void;onToggleSave?:()=>void};
function withActions(meta:Meta,card:React.ReactElement,{onRemove,removeLabel,onInfo,onToggleSave}:Removable,saved=false){
  const showSave=!isWebOS&&!!onToggleSave;
  if(!onRemove&&!onInfo&&!showSave)return card;
  return <div className="poster-slot">
    {card}
    {(onRemove||onInfo)&&<div className="poster-actions-left">
      {onRemove&&<button className="poster-action poster-remove" aria-label={removeLabel??`Remove ${meta.name}`} title={removeLabel??'Remove'} onClick={onRemove}><X size={16}/></button>}
      {onInfo&&<button className="poster-action poster-info" aria-label={`Details for ${meta.name}`} title="Details & episodes" onClick={onInfo}><Info size={16}/></button>}
    </div>}
    {showSave&&<button className={`poster-action poster-save${saved?' is-saved':''}`} aria-label={saved?`Remove ${meta.name} from your library`:`Add ${meta.name} to your library`} title={saved?'Remove from library':'Add to library'} onClick={onToggleSave}>{saved?<Check size={16} strokeWidth={2.75}/>:<Plus size={16}/>}</button>}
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
export default function Poster({meta,onClick,saved,progress,rank,plays=false,...removable}:{meta:Meta;onClick:()=>void;saved:boolean;progress?:CardProgress;rank?:number;plays?:boolean}&Removable){
  // The TV moves by focus, not pointer, and keeps its own focus treatment.
  const peek=!plays&&!isWebOS;
  const label=mediaKind(meta);
  const status=progress?.status??(progress?.completed?'Watched':progress?.episode??'Continue');
  const accessibleLabel=[rank?`Number ${rank}`:'',meta.name,meta.releaseInfo||'Year unavailable',label,saved?'In your library':'',progress?status:''].filter(Boolean).join(', ');
  const watching=!!progress&&!progress.completed;
  const episode=watching?shortEpisode(progress.episode):undefined;
  return withActions(meta,<button ref={element=>{if(element)posterTitles.set(element,meta);}} className={'poster-card'+(watching?' is-watching':'')+(rank?' ranked':'')+(peek?' has-peek':'')} aria-label={accessibleLabel} onClick={onClick}>
    {rank!==undefined&&<span className="rank-number" aria-hidden="true">{rank}</span>}
    <div className="poster-image">
      <PosterImage meta={meta}/>
      <TitleCard meta={meta}/>
      {saved&&<span className="saved-mark" title="In your library" aria-hidden="true"><Check size={14} strokeWidth={3}/></span>}
      <span className="poster-open" aria-hidden="true"><Play size={28} fill="currentColor" aria-hidden="true"/></span>
      {peek&&<Peek meta={meta}/>}
      {progress?.completed&&<span className="poster-tag" title={status}><Check size={12} strokeWidth={3}/>{finishedTag(status)}</span>}
      {watching&&<ProgressTrack meta={meta} progress={progress}/>}
    </div>
    <strong title={meta.name}>{meta.name}</strong>
    {watching
      ?<span className="poster-meta is-progress" title={status}>{episode&&<><b>{episode}</b><i aria-hidden="true"/></>}{timeLeft(progress.duration-progress.position)}</span>
      :<span className="poster-meta">{meta.releaseInfo||'Year unavailable'}<i aria-hidden="true"/>{label}</span>}
  </button>,removable,saved);
}

/**
 * Continue watching: a wide frame from the episode in progress (or the title's
 * backdrop), the progress bar along its edge, then the title and time left.
 */
export function WideCard({meta,onClick,progress,still,...removable}:{meta:Meta;onClick:()=>void;progress?:CardProgress;still?:string}&Removable){
  const watching=!!progress&&!progress.completed;
  const episode=watching?shortEpisode(progress.episode):undefined;
  const status=progress?.status??(progress?.completed?'Watched':progress?.episode??'Continue');
  const sources=[...new Set([safeHttp(still),...backdropSources(meta,'small'),...posterSources(meta)].filter((source):source is string=>!!source))];
  return withActions(meta,<button ref={element=>{if(element)posterTitles.set(element,meta);}} className={'poster-card wide-card'+(watching?' is-watching':'')} aria-label={[meta.name,mediaKind(meta),progress?status:''].filter(Boolean).join(', ')} onClick={onClick}>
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
  </button>,removable);
}
