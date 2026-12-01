import {useEffect,useMemo,useRef,useState,type CSSProperties} from 'react';
import {Check,ChevronLeft,ChevronRight,Film,LayoutGrid,ListVideo,Play,Rows3,Search,Trophy,X} from 'lucide-react';
import {type Meta} from './media';
import PosterImage,{ArtImage} from './PosterImage';
import {backdropSources,posterSources} from './poster-artwork';
import {progressKey,restoreProgress,savedProgress,setWatched,type ProgressMap,type WatchTarget} from './playback-progress';
import {formatWatchTime} from './watch-time';
import {notify,setToastContainer} from './Toast';
import {
  achievementsSummary,
  loadAchievementPrefs,
  newlyUnlockedAchievements,
  saveAchievementPrefs,
  type AchievementCrest,
  type AchievementLayout,
  type AchievementMovieProgress,
  type AchievementOrderMode,
  type SeriesAchievementProgress,
} from './achievement-series';
import './achievements.css';

type FilterKind='all'|'in-progress'|'unlocked'|'locked';

function formatShortDate(timestamp?:number){
  if(!timestamp)return '';
  const date=new Date(timestamp),today=new Date();
  if(date.toDateString()===today.toDateString())return 'Today';
  const yesterday=new Date(today);yesterday.setDate(today.getDate()-1);
  if(date.toDateString()===yesterday.toDateString())return 'Yesterday';
  return date.toLocaleDateString(undefined,{month:'short',day:'numeric',...(date.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})});
}

function CrestIcon({crest}:{crest:AchievementCrest}){
  if(crest==='avengers'){
    return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <circle cx="18" cy="18" r="13.5" stroke="currentColor" strokeWidth="2" opacity="0.88"/>
      <path d="M12.5 25.5L18.5 9.5L22.5 21.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M14.5 20.5H23.5L21 18.2" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>;
  }
  if(crest==='harry-potter'){
    return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <polygon points="18,6 30,28 6,28" stroke="currentColor" strokeWidth="2.1" strokeLinejoin="round"/>
      <circle cx="18" cy="21" r="6.2" stroke="currentColor" strokeWidth="1.8"/>
      <line x1="18" y1="6" x2="18" y2="28" stroke="currentColor" strokeWidth="1.8"/>
    </svg>;
  }
  if(crest==='star-wars'){
    return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path d="M18 6L20.8 14.2L29 17L20.8 19.8L18 28L15.2 19.8L7 17L15.2 14.2L18 6Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/>
      <circle cx="18" cy="17" r="2.2" fill="currentColor"/>
    </svg>;
  }
  return <svg viewBox="0 0 36 36" fill="none" aria-hidden="true">
    <circle cx="18" cy="18" r="11.5" stroke="currentColor" strokeWidth="3.2"/>
    <circle cx="18" cy="18" r="7.5" stroke="currentColor" strokeWidth="1" strokeDasharray="2.5 2.5" opacity="0.65"/>
  </svg>;
}

function Medallion({crest,status,size,justUnlocked}:{crest:AchievementCrest;status:'locked'|'in-progress'|'unlocked';size?:'sm'|'lg';justUnlocked?:boolean}){
  const stateClass=status==='unlocked'?'is-unlocked':status==='in-progress'?'is-progress':'is-locked';
  return <span className={`ach-medallion ${stateClass}${size?' is-'+size:''}${justUnlocked?' just-unlocked':''}`} aria-hidden="true">
    <CrestIcon crest={crest}/>
  </span>;
}

function OrderToggle({mode,onChange}:{mode:AchievementOrderMode;onChange:(mode:AchievementOrderMode)=>void}){
  return <div className="ach-order-toggle" role="group" aria-label="Star Wars viewing order">
    <button type="button" aria-pressed={mode==='story'} onClick={()=>onChange('story')}>Story (I–IX)</button>
    <button type="button" aria-pressed={mode==='release'} onClick={()=>onChange('release')}>Release (1977)</button>
  </div>;
}

function FilmTile({
  item,
  prevWatched,
  nextWatched,
  nextIsUpNext,
  onOpen,
  onToggleWatched,
}:{
  item:AchievementMovieProgress;
  prevWatched?:boolean;
  nextWatched?:boolean;
  nextIsUpNext:boolean;
  onOpen:(meta:Meta)=>void;
  onToggleWatched:(item:AchievementMovieProgress)=>void;
}){
  const stateClass=item.watched?'is-watched':item.isNext?'is-next':'is-locked';
  const orderText=String(item.orderNumber).padStart(2,'0');
  const leftLine=prevWatched&&item.watched?' is-done':prevWatched&&item.isNext?' is-leading':'';
  const rightLine=item.watched&&nextWatched?' is-done':item.watched&&nextIsUpNext?' is-leading':'';
  const subtitle=item.watched
    ?(item.watchedAt?`Watched ${formatShortDate(item.watchedAt)}`:'Watched')
    :item.inProgressPercent
      ?`${item.inProgressPercent}% watched`
      :item.isNext
        ?`Up next · ${item.movie.year}`
        :`${item.movie.year} · ${formatWatchTime(item.movie.runtimeMinutes*60)}`;

  return <div className={`ach-film ${stateClass}`}>
    <div className="ach-step-track">
      {prevWatched!==undefined&&<span className={`ach-step-line is-left${leftLine}`} aria-hidden="true"/>}
      {nextWatched!==undefined&&<span className={`ach-step-line is-right${rightLine}`} aria-hidden="true"/>}
      <button
        type="button"
        className={`ach-node ${stateClass}`}
        aria-pressed={item.watched}
        aria-label={`#${item.orderNumber} ${item.movie.title}: mark as ${item.watched?'unwatched':'watched'}`}
        title={item.watched?`Watched · click to unmark`:`Mark #${item.orderNumber} watched`}
        onClick={()=>onToggleWatched(item)}
      >
        {item.watched?<Check size={12} strokeWidth={3.2} aria-hidden="true"/>:item.orderNumber}
      </button>
    </div>

    <div className="ach-film-card">
      <button type="button" className="ach-poster-btn" onClick={()=>onOpen(item.meta)} aria-label={`Open #${item.orderNumber} ${item.movie.title} (${item.movie.year})`}>
        <span className="ach-poster-art" style={{'--tint':item.movie.tint} as CSSProperties}>
          <PosterImage meta={item.meta}/>
          <span className="ach-poster-fallback" aria-hidden="true">
            <Film size={20}/>
            <strong>{item.movie.shortTitle}</strong>
          </span>
        </span>
        <span className="ach-poster-shade" aria-hidden="true"/>
        <span className="ach-order-tag">#{orderText}</span>
        {item.isNext&&!item.watched&&<span className="ach-next-badge">Next</span>}
        {item.inProgressPercent!==undefined&&<span className="ach-poster-progress" aria-hidden="true"><span style={{width:`${item.inProgressPercent}%`}}/></span>}
      </button>

      <button
        type="button"
        className={`ach-poster-check${item.watched?' is-watched':''}`}
        aria-pressed={item.watched}
        aria-label={item.watched?`Mark ${item.movie.title} as unwatched`:`Mark ${item.movie.title} as watched`}
        title={item.watched?'Mark unwatched':'Mark watched'}
        onClick={()=>onToggleWatched(item)}
      >
        <Check size={14} strokeWidth={3} aria-hidden="true"/>
      </button>

      <div className="ach-film-caption">
        <strong title={item.movie.title}>{item.movie.shortTitle}</strong>
        <small>{subtitle}</small>
      </div>
    </div>
  </div>;
}

function TimelineSagaCard({
  item,
  orderMode,
  justUnlocked,
  onOrderChange,
  onOpenMovie,
  onToggleWatched,
  onInspect,
}:{
  item:SeriesAchievementProgress;
  orderMode:AchievementOrderMode;
  justUnlocked:boolean;
  onOrderChange:(mode:AchievementOrderMode)=>void;
  onOpenMovie:(meta:Meta)=>void;
  onToggleWatched:(movie:AchievementMovieProgress)=>void;
  onInspect:()=>void;
}){
  const railRef=useRef<HTMLDivElement>(null);
  const {series,movies,watchedCount,totalCount,percent,status,unlocked,unlockedAt,nextMovie,watchedSeconds,totalSeconds,backdropMeta}=item;
  const remaining=totalCount-watchedCount;
  const scrollRail=(direction:-1|1)=>{railRef.current?.scrollBy({left:direction*480,behavior:'smooth'});};

  return <article className={`ach-card is-${status}`}>
    <div className="ach-card-wash" style={{background:series.wash}} aria-hidden="true"/>
    <div className="ach-card-backdrop" aria-hidden="true">
      <ArtImage sources={[...backdropSources(backdropMeta,'medium'),...posterSources(backdropMeta)]}/>
    </div>

    <div className="ach-card-inner">
      <div className="ach-card-head">
        <div className="ach-card-identity">
          <Medallion crest={series.crest} status={status} justUnlocked={justUnlocked}/>
          <div className="ach-card-titles">
            <div className="ach-card-title-row">
              <h2>{series.title}</h2>
              {unlocked
                ?<span className="ach-pill is-unlocked"><Check size={12} strokeWidth={3} aria-hidden="true"/>Unlocked{unlockedAt?` · ${formatShortDate(unlockedAt)}`:''}</span>
                :watchedCount>0
                  ?<span className="ach-pill is-progress">{remaining} {remaining===1?'film':'films'} to unlock</span>
                  :<span className="ach-pill is-locked">Locked</span>}
            </div>
            <div className="ach-card-meta">
              <b>{series.achievementName}</b>
              <span aria-hidden="true">·</span>
              <span>{series.era}</span>
              <span aria-hidden="true">·</span>
              <span>{watchedSeconds?formatWatchTime(watchedSeconds):'0m'} / {formatWatchTime(totalSeconds)}</span>
            </div>
          </div>
        </div>

        <div className="ach-card-actions">
          {series.supportsOrderToggle&&<OrderToggle mode={orderMode} onChange={onOrderChange}/>}
          {nextMovie
            ?<button type="button" className="button primary ach-action-primary" onClick={()=>onOpenMovie(nextMovie.meta)}>
              <Play size={15} fill="currentColor" aria-hidden="true"/>
              {watchedCount===0?'Start #1':`Watch #${nextMovie.orderNumber}`}
            </button>
            :<button type="button" className="button secondary ach-action-secondary" onClick={onInspect}>
              <Trophy size={15} aria-hidden="true"/>
              View achievement
            </button>}
          <button type="button" className="button secondary ach-action-secondary" onClick={onInspect} aria-label={`Open ${series.title} checklist`}>
            <ListVideo size={15} aria-hidden="true"/>
            Checklist
          </button>
        </div>
      </div>

      <div className="ach-meter">
        <div className="ach-meter-track" role="progressbar" aria-label={`${series.title} completion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <span style={{width:`${percent}%`}}/>
        </div>
        <span className="ach-meter-label">{watchedCount} of {totalCount} · {percent}%</span>
      </div>

      <div className="ach-rail-wrap">
        {totalCount>4&&<>
          <button type="button" className="ach-rail-arrow is-left" aria-label={`Scroll ${series.title} left`} onClick={()=>scrollRail(-1)}>
            <ChevronLeft size={18}/>
          </button>
          <button type="button" className="ach-rail-arrow is-right" aria-label={`Scroll ${series.title} right`} onClick={()=>scrollRail(1)}>
            <ChevronRight size={18}/>
          </button>
        </>}
        <div className="ach-rail" ref={railRef}>
          {movies.map((movie,index)=><FilmTile
            key={movie.movie.id}
            item={movie}
            prevWatched={index>0?movies[index-1].watched:undefined}
            nextWatched={index<movies.length-1?movies[index+1].watched:undefined}
            nextIsUpNext={index<movies.length-1&&movies[index+1].isNext}
            onOpen={onOpenMovie}
            onToggleWatched={onToggleWatched}
          />)}
        </div>
      </div>
    </div>
  </article>;
}

function CompactSagaCard({
  item,
  justUnlocked,
  onOpenMovie,
  onToggleWatched,
  onInspect,
}:{
  item:SeriesAchievementProgress;
  justUnlocked:boolean;
  onOpenMovie:(meta:Meta)=>void;
  onToggleWatched:(movie:AchievementMovieProgress)=>void;
  onInspect:()=>void;
}){
  const {series,movies,watchedCount,totalCount,percent,status,unlocked,unlockedAt,nextMovie,totalSeconds,backdropMeta}=item;
  return <article className={`ach-card is-compact is-${status}`}>
    <div className="ach-card-wash" style={{background:series.wash}} aria-hidden="true"/>
    <div className="ach-card-backdrop" aria-hidden="true">
      <ArtImage sources={[...backdropSources(backdropMeta,'small'),...posterSources(backdropMeta)]}/>
    </div>

    <div className="ach-card-inner">
      <div className="ach-compact-head">
        <Medallion crest={series.crest} status={status} size="sm" justUnlocked={justUnlocked}/>
        <div className="ach-card-titles" style={{flex:1}}>
          <div className="ach-card-title-row" style={{justifyContent:'space-between'}}>
            <h2>{series.title}</h2>
            {unlocked
              ?<span className="ach-pill is-unlocked"><Check size={12} strokeWidth={3} aria-hidden="true"/>Unlocked</span>
              :<span className="ach-pill is-progress">{watchedCount}/{totalCount}</span>}
          </div>
          <div className="ach-card-meta">
            <b>{series.achievementName}</b>
            <span aria-hidden="true">·</span>
            <span>{series.era}</span>
            <span aria-hidden="true">·</span>
            <span>{formatWatchTime(totalSeconds)}</span>
          </div>
        </div>
      </div>

      <div className="ach-compact-stepper">
        <div className="ach-stepper-bars">
          {movies.map(movie=><button
            key={movie.movie.id}
            type="button"
            className={`ach-stepper-bar${movie.watched?' is-watched':movie.isNext?' is-next':''}`}
            aria-label={`#${movie.orderNumber} ${movie.movie.title} (${movie.movie.year}) — ${movie.watched?'watched':'unwatched'}`}
            title={`#${movie.orderNumber} ${movie.movie.title} (${movie.movie.year}) — click to toggle watched`}
            onClick={()=>onToggleWatched(movie)}
          />)}
        </div>
        <div className="ach-stepper-caption">
          <span>{nextMovie?`Next in order: #${nextMovie.orderNumber} ${nextMovie.movie.shortTitle}`:`All ${totalCount} films watched`}</span>
          <b>{percent}%</b>
        </div>
      </div>

      <div className="ach-compact-footer">
        {nextMovie
          ?<button type="button" className="button primary ach-action-primary" onClick={()=>onOpenMovie(nextMovie.meta)}>
            <Play size={14} fill="currentColor" aria-hidden="true"/>
            {watchedCount===0?'Start #1':`Watch #${nextMovie.orderNumber}`}
          </button>
          :<span className="ach-compact-done">{unlockedAt?`Completed ${formatShortDate(unlockedAt)}`:'Achievement unlocked'}</span>}
        <button type="button" className="button secondary ach-action-secondary" onClick={onInspect}>
          Full order
          <ChevronRight size={15} aria-hidden="true"/>
        </button>
      </div>
    </div>
  </article>;
}

function SeriesChecklistDialog({
  item,
  orderMode,
  onOrderChange,
  onClose,
  onOpenMovie,
  onToggleWatched,
  onCatchUp,
}:{
  item?:SeriesAchievementProgress;
  orderMode:AchievementOrderMode;
  onOrderChange:(mode:AchievementOrderMode)=>void;
  onClose:()=>void;
  onOpenMovie:(meta:Meta)=>void;
  onToggleWatched:(movie:AchievementMovieProgress)=>void;
  onCatchUp:(series:SeriesAchievementProgress,throughIndex:number)=>void;
}){
  const dialogRef=useRef<HTMLDialogElement>(null);
  const open=Boolean(item);

  useEffect(()=>{
    const dialog=dialogRef.current;
    if(!dialog)return;
    if(open){
      if(!dialog.open)dialog.showModal();
      setToastContainer(dialog);
    }else{
      if(dialog.open)dialog.close();
      setToastContainer(null);
    }
    return()=>{setToastContainer(null);};
  },[open]);

  if(!item)return <dialog ref={dialogRef} className="ach-dialog" aria-hidden="true"/>;

  const {series,movies,watchedCount,totalCount,percent,status,watchedSeconds,totalSeconds,backdropMeta}=item;

  return <dialog
    ref={dialogRef}
    className="ach-dialog"
    aria-labelledby="ach-dialog-title"
    onCancel={event=>{event.preventDefault();onClose();}}
    onClick={event=>{if(event.target===event.currentTarget)onClose();}}
  >
    <div className="ach-dialog-bar">
      <div className="ach-dialog-bar-title">
        <strong id="ach-dialog-title">{series.title}</strong>
        <span>{watchedCount}/{totalCount}</span>
      </div>
      <button type="button" className="icon-button" aria-label="Close checklist" onClick={onClose}>
        <X size={18}/>
      </button>
    </div>

    <div className="ach-dialog-banner" style={{backgroundImage:series.wash}}>
      <div className="ach-dialog-banner-art" aria-hidden="true">
        <ArtImage sources={[...backdropSources(backdropMeta,'medium'),...posterSources(backdropMeta)]}/>
      </div>
      <div className="ach-dialog-banner-row">
        <Medallion crest={series.crest} status={status} size="lg"/>
        <div className="ach-dialog-banner-info">
          <div className="ach-dialog-kicker">Movie Series Achievement</div>
          <h2>{series.achievementName}</h2>
          <p>{series.subtitle}</p>
        </div>
        <div className="ach-dialog-score">
          <strong>{percent}%</strong>
          <span>{watchedSeconds?formatWatchTime(watchedSeconds):'0m'} / {formatWatchTime(totalSeconds)}</span>
        </div>
      </div>

      {series.supportsOrderToggle&&<div className="ach-dialog-order-row">
        <span>Viewing order</span>
        <OrderToggle mode={orderMode} onChange={onOrderChange}/>
      </div>}
    </div>

    <div className="ach-checklist">
      {movies.map((movie,index)=>{
        const unwatchedBefore=index>0&&movies.slice(0,index).some(entry=>!entry.watched);
        const stateClass=movie.watched?'is-watched':movie.isNext?'is-next':'is-locked';
        return <div key={movie.movie.id} className={`ach-check-row ${stateClass}`}>
          <span className="ach-check-num">{String(movie.orderNumber).padStart(2,'0')}</span>
          <span className="ach-check-thumb" aria-hidden="true">
            <PosterImage meta={movie.meta}/>
          </span>
          <div className="ach-check-info">
            <div className="ach-check-title">
              <button type="button" onClick={()=>{onClose();onOpenMovie(movie.meta);}}>{movie.movie.title}</button>
              {movie.isNext&&!movie.watched&&<span className="ach-pill is-unlocked">Up next</span>}
            </div>
            <div className="ach-check-meta">
              {movie.movie.year} · {formatWatchTime(movie.movie.runtimeMinutes*60)} · IMDb {movie.movie.imdbRating}
              {movie.watched&&movie.watchedAt?` · Watched ${formatShortDate(movie.watchedAt)}`:''}
            </div>
          </div>

          <div className="ach-check-actions">
            {!movie.watched&&unwatchedBefore&&<button
              type="button"
              className="ach-catchup-btn"
              onClick={()=>onCatchUp(item,index)}
            >
              Mark 1–{movie.orderNumber}
            </button>}
            <button type="button" className="ach-open-btn" onClick={()=>{onClose();onOpenMovie(movie.meta);}}>
              Open
            </button>
            <button
              type="button"
              className="ach-toggle-btn"
              aria-pressed={movie.watched}
              aria-label={`Mark ${movie.movie.title} as ${movie.watched?'unwatched':'watched'}`}
              onClick={()=>onToggleWatched(movie)}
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
  searchQuery='',
  onSearchChange,
}:{
  history:ProgressMap;
  titles:Meta[];
  onOpen:(meta:Meta)=>void;
  searchQuery?:string;
  onSearchChange?:(value:string)=>void;
}){
  const [prefs,setPrefs]=useState(loadAchievementPrefs);
  const [filter,setFilter]=useState<FilterKind>('all');
  const [modalSeriesId,setModalSeriesId]=useState<string>();
  const [justUnlockedId,setJustUnlockedId]=useState<string>();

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

  const visible=useMemo(()=>summary.items.filter(item=>{
    if(filter!=='all'&&item.status!==filter)return false;
    if(!query)return true;
    return item.series.title.toLocaleLowerCase().includes(query)
      ||item.series.achievementName.toLocaleLowerCase().includes(query)
      ||item.movies.some(entry=>entry.movie.title.toLocaleLowerCase().includes(query));
  }),[summary.items,filter,query]);

  const activeModalItem=useMemo(()=>modalSeriesId?summary.items.find(item=>item.series.id===modalSeriesId):undefined,[summary.items,modalSeriesId]);

  const toggleMovieWatched=(item:AchievementMovieProgress)=>{
    const key=progressKey('movie',item.movie.id);
    const nextWatched=!item.watched;
    const before={[key]:savedProgress(key)};
    const unlockedNow=nextWatched?newlyUnlockedAchievements(history,[item.movie.id]):[];
    const target:WatchTarget={key,titleKey:key,videoId:item.movie.id};
    setWatched([target],nextWatched);
    if(unlockedNow.length){
      const earned=unlockedNow[0];
      setJustUnlockedId(earned.id);
      setTimeout(()=>setJustUnlockedId(current=>current===earned.id?undefined:current),1000);
      notify(`Achievement unlocked · ${earned.achievementName} (${earned.title})`,()=>restoreProgress(before));
    }else{
      notify(`${item.movie.title} marked as ${nextWatched?'watched':'unwatched'}`,()=>restoreProgress(before));
    }
  };

  const catchUpSeries=(seriesProgress:SeriesAchievementProgress,throughIndex:number)=>{
    const targets:WatchTarget[]=[];
    const addingIds:string[]=[];
    for(let i=0;i<=throughIndex;i++){
      const entry=seriesProgress.movies[i];
      if(!entry.watched){
        const key=progressKey('movie',entry.movie.id);
        targets.push({key,titleKey:key,videoId:entry.movie.id});
        addingIds.push(entry.movie.id);
      }
    }
    if(!targets.length)return;
    const before=Object.fromEntries(targets.map(target=>[target.key,savedProgress(target.key)]));
    const unlockedNow=newlyUnlockedAchievements(history,addingIds);
    setWatched(targets,true);
    if(unlockedNow.length){
      const earned=unlockedNow[0];
      setJustUnlockedId(earned.id);
      setTimeout(()=>setJustUnlockedId(current=>current===earned.id?undefined:current),1000);
      notify(`Achievement unlocked · ${earned.achievementName} (${earned.title})`,()=>restoreProgress(before));
    }else{
      notify(`Marked ${targets.length} ${targets.length===1?'film':'films'} watched in ${seriesProgress.series.title}`,()=>restoreProgress(before));
    }
  };

  const heroBackdrop=summary.lastWatched?.movie.meta??summary.items[0]?.backdropMeta;
  const heroWash=summary.lastWatched?.series.wash??summary.items[0]?.series.wash;
  const ringRadius=21;
  const ringCircumference=2*Math.PI*ringRadius;
  const ringOffset=ringCircumference*(1-summary.overallPercent/100);

  const filterButtons:{id:FilterKind;label:string;count:number}[]=[
    {id:'all',label:'All series',count:summary.totalSeries},
    {id:'in-progress',label:'In progress',count:summary.inProgressCount},
    {id:'unlocked',label:'Unlocked',count:summary.unlockedCount},
    {id:'locked',label:'Not started',count:summary.lockedCount},
  ];

  return <section className="achievements-page">
    <div className="achievements-header">
      <div className="section-intro">
        <h1>Achievements</h1>
        <span className="count-label">{summary.unlockedCount} of {summary.totalSeries} unlocked</span>
      </div>
    </div>

    <section className="ach-hero" aria-label="Achievements overview">
      {heroWash&&<div className="ach-hero-wash" style={{background:heroWash}} aria-hidden="true"/>}
      {heroBackdrop&&<div className="ach-hero-art" aria-hidden="true">
        <ArtImage sources={[...backdropSources(heroBackdrop,'medium'),...posterSources(heroBackdrop)]} loading="eager"/>
      </div>}

      <div className="ach-hero-top">
        <div className="ach-hero-lead">
          <span>Movie series achievements</span>
          <strong>{summary.unlockedCount}<small>of {summary.totalSeries} unlocked</small></strong>
          <p>Watch every movie in a series in order to unlock its crest. Progress updates automatically from your watched history.</p>
        </div>

        <div className="ach-hero-ring">
          <div className="ach-ring-meta">
            <strong>{summary.watchedFilms} of {summary.totalFilms} films</strong>
            <span>{summary.watchedSeconds?formatWatchTime(summary.watchedSeconds):'0m'} watched</span>
          </div>
          <div className="ach-ring-wrap">
            <svg viewBox="0 0 54 54" aria-hidden="true">
              <circle className="ach-ring-track" cx="27" cy="27" r={ringRadius}/>
              <circle className="ach-ring-fill" cx="27" cy="27" r={ringRadius} strokeDasharray={ringCircumference} strokeDashoffset={ringOffset}/>
            </svg>
            <span>{summary.overallPercent}%</span>
          </div>
        </div>
      </div>

      <div className="ach-hero-stats">
        <article className="ach-stat">
          <span>Unlocked crests</span>
          <strong>{summary.unlockedCount}<small>/ {summary.totalSeries}</small></strong>
        </article>
        <article className="ach-stat">
          <span>In progress</span>
          <strong>{summary.inProgressCount}</strong>
        </article>
        <article className="ach-stat">
          <span>Series films watched</span>
          <strong>{summary.watchedFilms}<small>/ {summary.totalFilms}</small></strong>
        </article>
        <article className="ach-stat">
          <span>Saga watch time</span>
          <strong>{summary.watchedSeconds?formatWatchTime(summary.watchedSeconds):'0m'}</strong>
        </article>
      </div>
    </section>

    <div className="ach-shelf" role="list" aria-label="Achievement crests">
      {summary.items.map(item=><button
        key={item.series.id}
        type="button"
        role="listitem"
        className={`ach-trophy-chip${item.unlocked?' is-unlocked':''}`}
        onClick={()=>setModalSeriesId(item.series.id)}
      >
        <Medallion crest={item.series.crest} status={item.status} size="sm" justUnlocked={justUnlockedId===item.series.id}/>
        <span className="ach-trophy-info">
          <strong>{item.series.achievementName}</strong>
          <span>{item.series.title}</span>
          <span className="ach-trophy-meter">
            <i aria-hidden="true"><b style={{width:`${item.percent}%`}}/></i>
            <small>{item.watchedCount}/{item.totalCount}</small>
          </span>
        </span>
      </button>)}
    </div>

    <div className="ach-toolbar">
      <div className="ach-segmented" role="group" aria-label="Filter movie series achievements">
        {filterButtons.map(btn=><button
          key={btn.id}
          type="button"
          aria-pressed={filter===btn.id}
          onClick={()=>setFilter(btn.id)}
        >
          {btn.label}
          <span>{btn.count}</span>
        </button>)}
      </div>

      <div className="ach-segmented" role="group" aria-label="Achievement layout">
        <button type="button" aria-pressed={prefs.layout==='timelines'} onClick={()=>updateLayout('timelines')}>
          <Rows3 size={15} aria-hidden="true"/>
          Ordered timelines
        </button>
        <button type="button" aria-pressed={prefs.layout==='compact'} onClick={()=>updateLayout('compact')}>
          <LayoutGrid size={15} aria-hidden="true"/>
          Compact cards
        </button>
      </div>
    </div>

    {visible.length
      ?prefs.layout==='compact'
        ?<div className="ach-grid">
          {visible.map(item=><CompactSagaCard
            key={item.series.id}
            item={item}
            justUnlocked={justUnlockedId===item.series.id}
            onOpenMovie={onOpen}
            onToggleWatched={toggleMovieWatched}
            onInspect={()=>setModalSeriesId(item.series.id)}
          />)}
        </div>
        :<div className="ach-list">
          {visible.map(item=><TimelineSagaCard
            key={item.series.id}
            item={item}
            orderMode={prefs.orderModes[item.series.id]??'story'}
            justUnlocked={justUnlockedId===item.series.id}
            onOrderChange={mode=>updateOrderMode(item.series.id,mode)}
            onOpenMovie={onOpen}
            onToggleWatched={toggleMovieWatched}
            onInspect={()=>setModalSeriesId(item.series.id)}
          />)}
        </div>
      :<div className="ach-empty">
        {query?<Search size={26}/>:<Trophy size={26}/>}
        <h3>{query?'No matching movie series':'Nothing in this filter yet'}</h3>
        <p>{query?'Try searching another franchise or movie title.':'Watch movies in a series or switch back to All series.'}</p>
        <button type="button" className="button secondary" onClick={()=>{setFilter('all');onSearchChange?.('');}}>Show all series</button>
      </div>}

    <SeriesChecklistDialog
      item={activeModalItem}
      orderMode={activeModalItem?(prefs.orderModes[activeModalItem.series.id]??'story'):'story'}
      onOrderChange={mode=>{if(activeModalItem)updateOrderMode(activeModalItem.series.id,mode);}}
      onClose={()=>setModalSeriesId(undefined)}
      onOpenMovie={onOpen}
      onToggleWatched={toggleMovieWatched}
      onCatchUp={catchUpSeries}
    />
  </section>;
}
