import {useEffect,useMemo,useRef,useState} from 'react';
import {Check,ChevronLeft,ChevronRight,Crown,Film,LayoutGrid,ListVideo,Play,Rows3,Search,Trophy,X} from 'lucide-react';
import {episodeLabel,releasedEpisodes,type Meta} from './media';
import PosterImage,{ArtImage} from './PosterImage';
import {backdropSources,posterSources} from './poster-artwork';
import {episodeOrder,progressKey,restoreProgress,savedProgress,setWatched,type ProgressMap,type WatchTarget} from './playback-progress';
import {formatWatchTime} from './watch-time';
import {notify,watchSaveError,setToastContainer} from './Toast';
import {isTizenStandalone} from './webos/platform';
import {
  achievementsSummary,
  nextAchievement,
  loadAchievementPrefs,
  newlyUnlockedAchievements,
  saveAchievementPrefs,
  type AchievementCategory,
  type AchievementCrest,
  type AchievementEntryProgress,
  type AchievementLayout,
  type AchievementOrderMode,
  type SeriesAchievementProgress,
  type UnlockedAchievementNotice,
} from './achievement-series';
import ProgressiveList from './ProgressiveList';
import CrestIcon from './AchievementCrestIcon';
import './achievements.css';

type FilterKind='all'|'in-progress'|'unlocked'|'locked';
type CategoryFilter='all'|AchievementCategory;
type ChecklistTarget={universeId:string};

function formatShortDate(timestamp?:number){
  if(!timestamp)return '';
  const date=new Date(timestamp),today=new Date();
  if(date.toDateString()===today.toDateString())return 'Today';
  const yesterday=new Date(today);yesterday.setDate(today.getDate()-1);
  if(date.toDateString()===yesterday.toDateString())return 'Yesterday';
  return date.toLocaleDateString(undefined,{month:'short',day:'numeric',...(date.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})});
}

function formatUnlockToast(unlocked:UnlockedAchievementNotice[]){
  const primary=unlocked[0];
  const extra=unlocked.length>1?` (+${unlocked.length-1} more)`:'';
  return primary.isGrand
    ?`Grand Achievement unlocked · ${primary.achievementName} (${primary.title})${extra}`
    :`Achievement unlocked · ${primary.achievementName} (${primary.title})${extra}`;
}

function Medallion({
  crest,
  status,
  size,
  grand=false,
  justUnlocked=false,
}:{
  crest:AchievementCrest;
  status:'locked'|'in-progress'|'unlocked';
  size?:'xs'|'sm'|'lg';
  grand?:boolean;
  justUnlocked?:boolean;
}){
  const stateClass=status==='unlocked'?'is-unlocked':status==='in-progress'?'is-progress':'is-locked';
  return <span className={`ach-medallion ${stateClass}${size?' is-'+size:''}${grand?' is-grand':''}${justUnlocked?' just-unlocked':''}`} aria-hidden="true">
    <CrestIcon crest={crest}/>

  </span>;
}

function OrderToggle({
  label,
  labels,
  mode,
  onChange,
}:{
  label:string;
  labels:{story:string;release:string};
  mode:AchievementOrderMode;
  onChange:(mode:AchievementOrderMode)=>void;
}){
  return <div className="ach-order-toggle" role="group" aria-label={label}>
    <button type="button" aria-pressed={mode==='story'} onClick={()=>onChange('story')}>{labels.story}</button>
    <button type="button" aria-pressed={mode==='release'} onClick={()=>onChange('release')}>{labels.release}</button>
  </div>;
}

function entrySubtitle(item:AchievementEntryProgress){
  const {entry}=item;
  if(item.watched)return item.watchedAt?`Watched ${formatShortDate(item.watchedAt)}`:'Watched';
  if(entry.type==='series'&&item.episodesWatched&&item.episodesTotal){
    return `${item.episodesWatched}/${item.episodesTotal} ep watched`;
  }
  if(item.inProgressPercent)return `${item.inProgressPercent}% watched`;
  if(item.isNext)return entry.type==='series'?'Up next · Series':`Up next · ${entry.year}`;
  if(entry.type==='series'){
    const ep=item.episodesTotal??entry.episodes;
    return ep?`${entry.year} · ${ep} ep`:`${entry.year} · Series`;
  }
  return `${entry.year} · ${formatWatchTime(entry.runtimeMinutes*60)}`;
}

function FilmTile({
  item,
  prevWatched,
  nextWatched,
  nextIsUpNext,
  onOpen,
  onToggleWatched,
}:{
  item:AchievementEntryProgress;
  prevWatched?:boolean;
  nextWatched?:boolean;
  nextIsUpNext:boolean;
  onOpen:(meta:Meta)=>void;
  onToggleWatched:(item:AchievementEntryProgress)=>void;
}){
  const stateClass=item.watched?'is-watched':item.isNext?'is-next':'is-locked';
  const orderText=String(item.orderNumber).padStart(2,'0');
  const leftLine=prevWatched&&item.watched?' is-done':prevWatched&&item.isNext?' is-leading':'';
  const rightLine=item.watched&&nextWatched?' is-done':item.watched&&nextIsUpNext?' is-leading':'';
  const subtitle=entrySubtitle(item);

  return <div className={`ach-film ${stateClass}`} data-order={item.orderNumber}>
    <div className="ach-step-track">
      {prevWatched!==undefined&&<span className={`ach-step-line is-left${leftLine}`} aria-hidden="true"/>}
      {nextWatched!==undefined&&<span className={`ach-step-line is-right${rightLine}`} aria-hidden="true"/>}
      <button
        type="button"
        className={`ach-node ${stateClass}`}
        aria-pressed={item.watched}
        aria-label={`#${item.orderNumber} ${item.entry.title}: mark as ${item.watched?'unwatched':'watched'}`}
        title={item.watched?'Watched · click to unmark':`Mark #${item.orderNumber} watched`}
        onClick={()=>onToggleWatched(item)}
      >
        {item.watched?<Check size={12} strokeWidth={3.2} aria-hidden="true"/>:item.orderNumber}
      </button>
    </div>

    <div className="ach-film-card">
      <button type="button" className="ach-poster-btn" onClick={()=>onOpen(item.meta)} aria-label={`Open #${item.orderNumber} ${item.entry.title} (${item.entry.year})`}>
        <span className="ach-poster-art">
          <PosterImage meta={item.meta}/>
          <span className="ach-poster-fallback" aria-hidden="true">
            <Film size={20}/>
            <strong>{item.entry.shortTitle}</strong>
          </span>
        </span>
        <span className="ach-poster-shade" aria-hidden="true"/>
        <span className="ach-order-tag">#{orderText}</span>
        {item.entry.type==='series'&&<span className="ach-type-tag">Series</span>}
        {item.isNext&&!item.watched&&<span className="ach-next-badge">Next</span>}
        {item.inProgressPercent!==undefined&&<span className="ach-poster-progress" aria-hidden="true"><span style={{width:`${item.inProgressPercent}%`}}/></span>}
      </button>

      <div className="ach-film-caption">
        <strong title={item.entry.title}>{item.entry.shortTitle}</strong>
        <small>{subtitle}</small>
      </div>
    </div>
  </div>;
}

function TimelineUniverseCard({
  item,
  orderMode,
  justUnlockedIds,
  onOrderChange,
  onOpenTitle,
  onToggleWatched,
  onInspect,
}:{
  item:SeriesAchievementProgress;
  orderMode:AchievementOrderMode;
  justUnlockedIds:Set<string>;
  onOrderChange:(mode:AchievementOrderMode)=>void;
  onOpenTitle:(meta:Meta)=>void;
  onToggleWatched:(entry:AchievementEntryProgress)=>void;
  onInspect:()=>void;
}){
  const railRef=useRef<HTMLDivElement>(null);
  const {series,entries,watchedCount,totalCount,percent,status,unlocked,unlockedAt,nextEntry,watchedSeconds,totalSeconds}=item;

  const railEntries=entries,railNext=nextEntry;
  const remaining=totalCount-watchedCount;
  const scrollRail=(direction:-1|1)=>{railRef.current?.scrollBy({left:direction*560,behavior:'smooth'});};
  const jumpToNext=()=>{
    if(!railNext||!railRef.current)return;
    const node=railRef.current.querySelector<HTMLElement>(`[data-order="${railNext.orderNumber}"]`);
    node?.scrollIntoView({behavior:'smooth',inline:'center',block:'nearest'});
  };

  return <article className={`ach-card is-${status}`}>
    <div className="ach-card-inner">
      <div className="ach-card-head">
        <div className="ach-card-identity">
          <Medallion crest={series.crest} status={status} grand justUnlocked={justUnlockedIds.has(series.id)}/>
          <div className="ach-card-titles">
            <div className="ach-grand-kicker">
              <Crown size={12} aria-hidden="true"/>
              {series.achievementName}
            </div>
            <div className="ach-card-title-row">
              <h2>{series.title}</h2>
              {unlocked
                ?<span className="ach-pill is-grand-unlocked"><Crown size={12} strokeWidth={2.5} aria-hidden="true"/>Unlocked{unlockedAt?` · ${formatShortDate(unlockedAt)}`:''}</span>
                :watchedCount>0
                  ?<span className="ach-pill is-progress">{remaining} {remaining===1?'title':'titles'} left</span>
                  :<span className="ach-pill is-locked">{totalCount} titles</span>}
            </div>
            <div className="ach-card-meta">
              <span>{series.era}</span>
              <span aria-hidden="true">·</span>
              <span>{watchedSeconds?formatWatchTime(watchedSeconds):'0m'} / {formatWatchTime(totalSeconds)}</span>
            </div>
          </div>
        </div>

        <div className="ach-card-actions">
          {series.supportsOrderToggle&&<OrderToggle
            label={`${series.title} viewing order`}
            labels={series.orderLabels??{story:'Chronological',release:'Release order'}}
            mode={orderMode}
            onChange={onOrderChange}
          />}
          {railNext
            ?<button type="button" className="button primary ach-action-primary" onClick={()=>onOpenTitle(railNext.meta)}>
              <Play size={15} fill="currentColor" aria-hidden="true"/>
              {railNext.orderNumber===1&&!watchedCount?'Start #1':`Watch #${railNext.orderNumber}`}
            </button>
            :null}
          <button type="button" className="button secondary ach-action-secondary" onClick={()=>onInspect()} aria-label={`Open ${series.title} checklist`}>
            <ListVideo size={15} aria-hidden="true"/>
            Checklist
          </button>
        </div>
      </div>

      <div className="ach-meter">
        <div className="ach-meter-track" role="progressbar" aria-label={`${series.title} completion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{width:`${percent}%`}}/>
        </div>
        {railNext&&railNext.orderNumber>4&&<button type="button" className="ach-jump-next" onClick={jumpToNext}>
          Jump to #{railNext.orderNumber}
        </button>}
        <span className="ach-meter-label">{watchedCount} of {totalCount} · {percent}%</span>
      </div>

      <div className="ach-rail-wrap">
        {railEntries.length>4&&<>
          <button type="button" className="ach-rail-arrow is-left" aria-label={`Scroll ${series.title} left`} onClick={()=>scrollRail(-1)}>
            <ChevronLeft size={18}/>
          </button>
          <button type="button" className="ach-rail-arrow is-right" aria-label={`Scroll ${series.title} right`} onClick={()=>scrollRail(1)}>
            <ChevronRight size={18}/>
          </button>
        </>}
        <div className="ach-rail" ref={railRef}>
          {railEntries.map((entry,index)=><FilmTile
            key={entry.entry.type+':'+entry.entry.id}
            item={entry}
            prevWatched={index>0?railEntries[index-1].watched:undefined}
            nextWatched={index<railEntries.length-1?railEntries[index+1].watched:undefined}
            nextIsUpNext={index<railEntries.length-1&&railEntries[index+1].isNext}
            onOpen={onOpenTitle}
            onToggleWatched={onToggleWatched}
          />)}
        </div>
      </div>
    </div>
  </article>;
}

function CompactUniverseCard({
  item,justUnlockedIds,onOpenTitle,onInspect,
}:{
  item:SeriesAchievementProgress;
  justUnlockedIds:Set<string>;
  onOpenTitle:(meta:Meta)=>void;
  onInspect:()=>void;
}){
  const {series,watchedCount,totalCount,percent,status,unlocked,unlockedAt,nextEntry}=item;
  return <article className={`ach-card is-compact is-${status}`}>
    <div className="ach-compact-head">
      <Medallion crest={series.crest} status={status} size="sm" grand justUnlocked={justUnlockedIds.has(series.id)}/>
      <div>
        <h2>{series.title}</h2>
        <p>{unlocked?'Unlocked':status==='in-progress'?'In progress':'Not started'} · {watchedCount} of {totalCount} finished</p>
      </div>
      <strong aria-label={percent+'% completed'}>{percent}%</strong>
    </div>
    <div className="ach-meter-track" role="progressbar" aria-label={series.title+' completion'} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <span style={{width:percent+'%'}}/>
    </div>
    {nextEntry?<button type="button" className="ach-next-title" title={nextEntry.entry.title} onClick={()=>onOpenTitle(nextEntry.meta)}>
      <Play size={15} fill="currentColor" aria-hidden="true"/>
      <span>{watchedCount||status==='in-progress'?'Next':'Start'}</span>
      <strong>{nextEntry.entry.title}</strong>
    </button>:<p className="ach-compact-done"><Trophy size={16}/> {series.achievementName}{unlockedAt&&' · '+formatShortDate(unlockedAt)}</p>}
    <div className="ach-compact-footer">
      <button type="button" className="button secondary" onClick={()=>onInspect()} aria-label={'Open '+series.title+' checklist'}>
        <ListVideo size={17}/> Checklist
      </button>
    </div>
  </article>;
}

function SeriesChecklistDialog({
  universe,
  orderMode,
  onOrderChange,
  onClose,
  onOpenTitle,
  onToggleWatched,
  onCatchUp,
}:{
  universe?:SeriesAchievementProgress;
  orderMode:AchievementOrderMode;
  onOrderChange:(mode:AchievementOrderMode)=>void;
  onClose:()=>void;
  onOpenTitle:(meta:Meta)=>void;
  onToggleWatched:(entry:AchievementEntryProgress)=>void;
  onCatchUp:(title:string,entries:AchievementEntryProgress[],throughIndex:number)=>void;
}){
  const dialogRef=useRef<HTMLDialogElement>(null);
  const checklistReturn=useRef<{opener:HTMLElement;scroll:number}|undefined>(undefined);
  const open=Boolean(universe);
  const [bulk,setBulk]=useState(false);
  useEffect(()=>{setBulk(false);},[open,orderMode]);

  useEffect(()=>{
    const dialog=dialogRef.current;
    if(!dialog)return;
    if(open){
      if(!dialog.open){
        // Samsung's dialog changes the body scroll lock. Save its opener's
        // location before opening so Back never restores an offscreen focus.
        const opener=document.activeElement;
        if(isTizenStandalone&&opener instanceof HTMLElement)checklistReturn.current={opener,scroll:window.scrollY};
        dialog.showModal();
      }
      setToastContainer(dialog);
    }else{
      if(dialog.open)dialog.close();
      setToastContainer(null);
      const resume=checklistReturn.current;
      checklistReturn.current=undefined;
      if(isTizenStandalone&&resume?.opener.isConnected){
        const frame=requestAnimationFrame(()=>{
          // Opening a title from the checklist transfers ownership to its
          // own dialog. Do not steal its focus or modify its scroll lock.
          const active=document.activeElement;
          if(document.querySelector('dialog[open]')||!resume.opener.isConnected||
            (active!==resume.opener&&active!==document.body&&active!==document.documentElement&&active?.isConnected))return;
          window.scrollTo({top:resume.scroll,behavior:'instant'});
          resume.opener.focus({preventScroll:true});
          const rect=resume.opener.getBoundingClientRect();
          if(rect.top<0||rect.bottom>innerHeight)resume.opener.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        });
        return ()=>{cancelAnimationFrame(frame);setToastContainer(null);};
      }
    }
    return()=>{setToastContainer(null);};
  },[open]);

  if(!universe)return <dialog ref={dialogRef} className="ach-dialog" aria-hidden="true"/>;

  const {entries,watchedCount,totalCount,percent,status,watchedSeconds,totalSeconds,backdropMeta}=universe;
  const {title,achievementName,subtitle,crest}=universe.series;

  return <dialog
    ref={dialogRef}
    className="ach-dialog"
    aria-labelledby="ach-dialog-title"
    onCancel={event=>{event.preventDefault();onClose();}}
    onClick={event=>{if(event.target===event.currentTarget)onClose();}}
  >
    <div className="ach-dialog-bar">
      <div className="ach-dialog-bar-title">
        <strong id="ach-dialog-title">{title}</strong>
        <span>{watchedCount} / {totalCount} watched</span>
      </div>
      <button type="button" className="icon-button" aria-label="Close checklist" onClick={onClose}>
        <X size={18}/>
      </button>
    </div>

    <div className="ach-dialog-banner">
      <div className="ach-dialog-banner-art" aria-hidden="true">
        <ArtImage sources={[...backdropSources(backdropMeta,'medium'),...posterSources(backdropMeta)]}/>
      </div>
      <div className="ach-dialog-banner-row">
        <Medallion crest={crest} status={status} size="lg" grand/>
        <div className="ach-dialog-banner-info">
          <div className="ach-dialog-kicker">Collection achievement</div>
          <h2>{achievementName}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="ach-dialog-score">
          <strong>{percent}%</strong>
          <span>{watchedSeconds?formatWatchTime(watchedSeconds):'0m'} / {formatWatchTime(totalSeconds)}</span>
        </div>
      </div>

      <div className="ach-dialog-progress" aria-hidden="true"><span style={{width:percent+'%'}}/></div>
      <div className="ach-dialog-order-row">
        {universe.series.supportsOrderToggle&&<>
        <OrderToggle
          label={`${title} viewing order`}
          labels={universe.series.orderLabels??{story:'Chronological',release:'Release order'}}
          mode={orderMode}
          onChange={onOrderChange}
        /></>}
        {totalCount-watchedCount>1&&<button type="button" aria-pressed={bulk} className="button secondary ach-bulk" onClick={()=>setBulk(!bulk)}>
          {bulk?'Done':'Mark multiple'}
        </button>}
      </div>
    </div>

    <div className="ach-checklist">
      {entries.map((entry,index)=>{
        const unwatchedBefore=index>0&&entries.slice(0,index).some(row=>!row.watched);
        const stateClass=entry.watched?'is-watched':entry.isNext?'is-next':'is-locked';
        const isSeries=entry.entry.type==='series';
        const epTotal=entry.episodesTotal??entry.entry.episodes;
        return <div key={entry.entry.type+':'+entry.entry.id} className={`ach-check-row ${stateClass}`}>
          <span className="ach-check-num">{String(entry.orderNumber).padStart(2,'0')}</span>
          <span className="ach-check-thumb" aria-hidden="true">
            <PosterImage meta={entry.meta}/>
          </span>
          <div className="ach-check-info">
            <div className="ach-check-title">
              <button type="button" onClick={()=>{onClose();onOpenTitle(entry.meta);}}>{entry.entry.title}</button>
              {isSeries&&<span className="ach-check-kind">Series</span>}
              {entry.isNext&&!entry.watched&&<span className="ach-pill is-unlocked">Up next</span>}
            </div>
            <div className="ach-check-meta">
              {entry.entry.year} · {isSeries?(epTotal?`${epTotal} ep`:'Series'):formatWatchTime(entry.entry.runtimeMinutes*60)} · IMDb {entry.entry.imdbRating}
              {!entry.watched&&isSeries&&entry.episodesWatched&&epTotal?` · ${entry.episodesWatched}/${epTotal} watched`:''}
              {entry.watched&&entry.watchedAt?` · Watched ${formatShortDate(entry.watchedAt)}`:''}
            </div>
          </div>

          <div className="ach-check-actions">
            {bulk&&!entry.watched&&unwatchedBefore&&<button
              type="button"
              className="ach-catchup-btn"
              onClick={()=>{onCatchUp(title,entries,index);setBulk(false);}}
            >
              Mark 1–{entry.orderNumber}
            </button>}
            <button type="button" className="ach-open-btn" onClick={()=>{onClose();onOpenTitle(entry.meta);}}>
              Open
            </button>
            <button
              type="button"
              className="ach-toggle-btn"
              aria-pressed={entry.watched}
              aria-label={`Mark ${entry.entry.title} as ${entry.watched?'unwatched':'watched'}`}
              title={entry.watched?'Mark unwatched':'Mark watched'}
              onClick={()=>onToggleWatched(entry)}
            >
              <span className="ach-toggle-circle" aria-hidden="true">
                <Check size={14} strokeWidth={3}/>
              </span>
            </button>
          </div>
        </div>;
      })}
    </div>
  </dialog>;
}

export default function Achievements({
  history,
  titles,
  onOpen,
  onToggleWatched,
  initialCount,onExpand,
  searchQuery='',
  onSearchChange,
}:{
  history:ProgressMap;
  titles:Meta[];
  onOpen:(meta:Meta)=>void;
  onToggleWatched?:(meta:Meta)=>void|Promise<void>;
  initialCount?:number;onExpand?:(count:number)=>void;
  searchQuery?:string;
  onSearchChange?:(value:string)=>void;
}){
  const [prefs,setPrefs]=useState(loadAchievementPrefs);
  const [sort,setSort]=useState('progress');
  const [category,setCategory]=useState<CategoryFilter>('all');
  const [filter,setFilter]=useState<FilterKind>('all');
  const [activeUniverseId,setActiveUniverseId]=useState<string>();
  const [checklistTarget,setChecklistTarget]=useState<ChecklistTarget>();
  const [justUnlockedIds,setJustUnlockedIds]=useState<Set<string>>(()=>new Set());

  const updateLayout=(layout:AchievementLayout)=>{
    setPrefs(previous=>{
      const next={...previous,layout};
      saveAchievementPrefs(next);
      return next;
    });
  };
  const updateOrderMode=(seriesId:string,mode:AchievementOrderMode)=>{
    setPrefs(previous=>{
      const next={...previous,orderModes:{...previous.orderModes,[seriesId]:mode}};
      saveAchievementPrefs(next);
      return next;
    });
  };

  const summary=useMemo(()=>achievementsSummary(history,titles,prefs.orderModes),[history,titles,prefs.orderModes]);
  const query=searchQuery.trim().toLocaleLowerCase();

  const sorted=useMemo(()=>{
    const items=[...summary.items];
    if(sort==='title')return items.sort((a,b)=>a.series.title.localeCompare(b.series.title));
    if(sort==='progress')return items.sort((a,b)=>Number(b.status==='in-progress')-Number(a.status==='in-progress')||b.percent-a.percent);
    if(sort==='recent')return items.sort((a,b)=>(b.unlockedAt??0)-(a.unlockedAt??0));
    return items;
  },[summary,sort]);
  const categoryScoped=useMemo(
    ()=>category==='all'?sorted:sorted.filter(item=>item.series.category===category),
    [sorted,category],
  );

  const visible=useMemo(()=>categoryScoped.filter(item=>{
    if(activeUniverseId&&item.series.id!==activeUniverseId)return false;
    if(filter!=='all'&&item.status!==filter)return false;
    if(!query)return true;
    return item.series.title.toLocaleLowerCase().includes(query)
      ||item.series.achievementName.toLocaleLowerCase().includes(query)
      ||item.entries.some(entry=>entry.entry.title.toLocaleLowerCase().includes(query));
  }),[categoryScoped,activeUniverseId,filter,query]);

  const activeModalUniverse=useMemo(
    ()=>checklistTarget?summary.items.find(item=>item.series.id===checklistTarget.universeId):undefined,
    [summary.items,checklistTarget],
  );

  const pulseUnlocked=(unlocked:UnlockedAchievementNotice[])=>{
    if(!unlocked.length)return;
    const ids=unlocked.map(u=>u.id);
    setJustUnlockedIds(previous=>new Set([...previous,...ids]));
    setTimeout(()=>{
      setJustUnlockedIds(previous=>{
        const next=new Set(previous);
        for(const id of ids)next.delete(id);
        return next;
      });
    },1000);
  };

  const toggleEntryWatched=(item:AchievementEntryProgress)=>{
    if(item.entry.type==='series'&&onToggleWatched){
      const unlockedNow=!item.watched?newlyUnlockedAchievements(history,[item.entry.id],titles):[];
      pulseUnlocked(unlockedNow);
      void onToggleWatched(item.meta);
      return;
    }
    const key=progressKey(item.entry.type,item.entry.id);
    const nextWatched=!item.watched;
    const before={[key]:savedProgress(key)};
    const unlockedNow=nextWatched?newlyUnlockedAchievements(history,[item.entry.id],titles):[];
    const target:WatchTarget={key,titleKey:key,videoId:item.entry.id};
    if(!setWatched([target],nextWatched))return watchSaveError();
    if(unlockedNow.length){
      pulseUnlocked(unlockedNow);
      notify(formatUnlockToast(unlockedNow),()=>{if(!restoreProgress(before))watchSaveError();});
    }else{
      notify(`${item.entry.title} marked as ${nextWatched?'watched':'unwatched'}`,()=>{if(!restoreProgress(before))watchSaveError();});
    }
  };

  const catchUpEntries=(label:string,entries:AchievementEntryProgress[],throughIndex:number)=>{
    const targets:WatchTarget[]=[];
    const addingIds:string[]=[];
    for(let i=0;i<=throughIndex;i++){
      const row=entries[i];
      if(row.watched)continue;
      addingIds.push(row.entry.id);
      const titleKey=progressKey(row.entry.type,row.entry.id);
      if(row.entry.type==='series'){
        const episodes=(row.meta.videos??[]).filter(v=>v.episode!=null);
        const regular=episodes.filter(v=>v.season!==0);
        const pool=regular.length?regular:episodes;
        const released=releasedEpisodes([...pool].sort(episodeOrder),Date.now(),row.meta.metadataPartial);
        const list=released.length?released:pool;
        if(list.length){
          for(const video of list){
            const key=progressKey('series',video.id);
            if(!history[key]?.completed){
              targets.push({key,titleKey,videoId:video.id,episodeLabel:episodeLabel(row.meta,video)});
            }
          }
          continue;
        }
      }
      targets.push({key:titleKey,titleKey,videoId:row.entry.id});
    }
    if(!targets.length)return;
    const before=Object.fromEntries(targets.map(target=>[target.key,history[target.key]]));
    const unlockedNow=newlyUnlockedAchievements(history,addingIds,titles);
    if(!setWatched(targets,true))return watchSaveError();
    if(unlockedNow.length){
      pulseUnlocked(unlockedNow);
      notify(formatUnlockToast(unlockedNow),()=>{if(!restoreProgress(before))watchSaveError();});
    }else{
      notify(`Marked ${addingIds.length} ${addingIds.length===1?'title':'titles'} watched in ${label}`,()=>{if(!restoreProgress(before))watchSaveError();});
    }
  };

  const goal=useMemo(()=>nextAchievement(visible),[visible]);
  const heroBackdrop=goal?.next.meta??summary.lastWatched?.entry.meta;
  const goalName=goal?.item.series.achievementName;
  const collections=useMemo(()=>[...summary.items].sort((a,b)=>a.series.title.localeCompare(b.series.title)),[summary]);
  const universeCount=summary.items.filter(i=>i.series.category==='universe').length;
  const sagaCount=summary.items.filter(i=>i.series.category==='saga').length;
  const scopedInProgress=categoryScoped.filter(i=>i.status==='in-progress').length;
  const scopedUnlocked=categoryScoped.filter(i=>i.status==='unlocked').length;
  const scopedLocked=categoryScoped.filter(i=>i.status==='locked').length;

  const categoryButtons:{id:CategoryFilter;label:string;count:number}[]=[
    {id:'all',label:'All collections',count:summary.totalSeries},
    {id:'universe',label:'Universes',count:universeCount},
    {id:'saga',label:'Sagas',count:sagaCount},
  ];
  const filterButtons:{id:FilterKind;label:string;count:number}[]=[
    {id:'all',label:'All',count:categoryScoped.length},
    {id:'in-progress',label:'In progress',count:scopedInProgress},
    {id:'unlocked',label:'Unlocked',count:scopedUnlocked},
    {id:'locked',label:'Not started',count:scopedLocked},
  ];

  return <section className="achievements-page">
    <div className="achievements-header">
      <div className="section-intro">
        <h1>Achievements</h1>
        <span className="count-label">{summary.unlockedCount} of {summary.totalSeries} unlocked</span>
      </div>
      <select aria-label="Sort achievements" value={sort} onChange={event=>setSort(event.target.value)}>
        <option value="progress">In progress first</option>
        <option value="recent">Recently unlocked</option>
        <option value="title">Title A–Z</option>
        <option value="original">Collection order</option>
      </select>
    </div>
    {!query&&<section className="ach-hero" aria-label="Achievements overview">
      {heroBackdrop&&<div className="ach-hero-art" aria-hidden="true">
        <ArtImage sources={[...backdropSources(heroBackdrop,'medium'),...posterSources(heroBackdrop)]} loading="eager"/>
      </div>}
      <div className="ach-hero-lead">
        {goal?<><span><Trophy size={16} aria-hidden="true"/>{goal.active?'Next achievement':'Start a collection'}</span>
          <h2>{goal.item.series.title}</h2>
          <p>{goal.remaining} {goal.remaining===1?'title':'titles'} left to unlock <strong>{goalName}</strong></p>
          <div className="ach-goal-actions">
            <button type="button" className="button primary" onClick={()=>onOpen(goal.next.meta)}>
              <Play size={16} fill="currentColor"/><span>{goal.next.entry.title}</span>
            </button>
            <button type="button" className="button secondary" onClick={()=>setChecklistTarget({universeId:goal.item.series.id})}>
              <ListVideo size={17}/>Checklist
            </button>
          </div></>:<>
          <span><Trophy size={16}/>Collection progress</span>
          <h2>{summary.unlockedCount===summary.totalSeries?'All achievements unlocked':summary.unlockedCount+' collections completed'}</h2>
          <p>Finish a collection to unlock an achievement.</p>
        </>}
      </div>
      <dl className="ach-overview">
        <div><dt>Collections</dt><dd>{summary.unlockedCount} / {summary.totalSeries}</dd></div>
        <div><dt>Titles watched</dt><dd>{summary.watchedEntries} / {summary.totalEntries}</dd></div>
        <div><dt>Watch time</dt><dd>{formatWatchTime(summary.watchedSeconds)||'0m'}</dd></div>
      </dl>
    </section>}

    <div className="ach-toolbar">
      <div className="ach-segmented ach-status" role="group" aria-label="Filter by completion status">
        {filterButtons.map(btn=><button key={btn.id} type="button" aria-pressed={filter===btn.id}
          onClick={()=>{setFilter(btn.id);setActiveUniverseId(undefined);}}>
          {btn.label}<span>{btn.count}</span>
        </button>)}
      </div>
      <select aria-label="Filter by collection" value={activeUniverseId??category} onChange={event=>{
        const id=event.target.value;
        if(id==='all'||id==='universe'||id==='saga'){
          setCategory(id);
          setActiveUniverseId(undefined);
        }else{
          onSearchChange?.('');
          setCategory('all');
          setFilter('all');
          setActiveUniverseId(id);
        }
      }}>
        {categoryButtons.map(btn=><option key={btn.id} value={btn.id}>{btn.label} ({btn.count})</option>)}
        <optgroup label="Jump to collection">
          {collections.map(item=><option key={item.series.id} value={item.series.id}>{item.series.title}</option>)}
        </optgroup>
      </select>
      <div className="ach-segmented ach-layout" role="group" aria-label="Achievement layout">
        <button type="button" aria-label="Timelines" title="Timelines" aria-pressed={prefs.layout==='timelines'} onClick={()=>updateLayout('timelines')}>
          <Rows3 size={17} aria-hidden="true"/><span>Timelines</span>
        </button>
        <button type="button" aria-label="Cards" title="Cards" aria-pressed={prefs.layout==='compact'} onClick={()=>updateLayout('compact')}>
          <LayoutGrid size={17} aria-hidden="true"/><span>Cards</span>
        </button>
      </div>
    </div>

    {visible.length
      ?prefs.layout==='compact'
        ?<div className="ach-grid">
          <ProgressiveList key={category+filter+query+sort} items={visible} step={8} initial={initialCount} onExpand={onExpand} label="Show more collections">{item=><CompactUniverseCard
            key={item.series.id}
            item={item}
            justUnlockedIds={justUnlockedIds}
            onOpenTitle={onOpen}
            onInspect={()=>setChecklistTarget({universeId:item.series.id})}
          />}</ProgressiveList>
        </div>
        :<div className="ach-list">
          <ProgressiveList key={category+filter+query+sort} items={visible} step={3} initial={initialCount} onExpand={onExpand} label="Show more timelines">{item=><TimelineUniverseCard
            key={item.series.id}
            item={item}
            orderMode={prefs.orderModes[item.series.id]??'story'}
            justUnlockedIds={justUnlockedIds}
            onOrderChange={mode=>updateOrderMode(item.series.id,mode)}
            onOpenTitle={onOpen}
            onToggleWatched={toggleEntryWatched}
            onInspect={()=>setChecklistTarget({universeId:item.series.id})}
          />}</ProgressiveList>
        </div>
      :<div className="ach-empty">
        {query?<Search size={26}/>:<Trophy size={26}/>}
        <h3>{query?'No matching collections':'Nothing in this filter yet'}</h3>
        <p>{query?'Try searching another franchise, character arc, movie, or show.':'Try another collection or show all achievements.'}</p>
        <button type="button" className="button secondary" onClick={()=>{setCategory('all');setFilter('all');setActiveUniverseId(undefined);onSearchChange?.('');}}>Show all</button>
      </div>}

    <SeriesChecklistDialog
      universe={activeModalUniverse}
      orderMode={activeModalUniverse?(prefs.orderModes[activeModalUniverse.series.id]??'story'):'story'}
      onOrderChange={mode=>{if(activeModalUniverse)updateOrderMode(activeModalUniverse.series.id,mode);}}
      onClose={()=>setChecklistTarget(undefined)}
      onOpenTitle={onOpen}
      onToggleWatched={toggleEntryWatched}
      onCatchUp={catchUpEntries}
    />
  </section>;
}
